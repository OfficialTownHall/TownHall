import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import {
  hashApiKey, marketplaceConfig, normalizeApiKey, parsePackageZip,
  publicProduct, validateManifest, verifyApiKey,
} from "../lib/marketplace-licensing";

// --- minimal stored-ZIP builder for package fixtures ---
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeZip(entries: { name: string; data?: string; externalAttrs?: number }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const data = Buffer.from(e.data ?? "");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(e.externalAttrs ?? 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
const manifest = (kind: string, slug = "civic-pro") => JSON.stringify({
  slug, kind, version: "1.2.0", name: "Civic Pro", description: "Premium", author: "TownHall",
});

test("parses a valid template package with top-level product.json", () => {
  const parsed = parsePackageZip(makeZip([
    { name: "product.json", data: manifest("template") },
    { name: "css/site.css", data: "body{}" },
  ]));
  assert.equal(parsed.manifest.kind, "template");
  assert.equal(parsed.manifest.slug, "civic-pro");
  assert.equal(parsed.manifest.version, "1.2.0");
  assert.equal(parsed.entryCount, 2);
  assert.match(parsed.sha256, /^[0-9a-f]{64}$/);
});

test("parses a plugin package nested in a single top folder", () => {
  const parsed = parsePackageZip(makeZip([
    { name: "donations-pro/product.json", data: manifest("plugin", "donations-pro") },
    { name: "donations-pro/index.js", data: "export {}" },
  ]));
  assert.equal(parsed.manifest.kind, "plugin");
});

test("rejects zip-slip, absolute paths, symlinks and API-KEY.txt", () => {
  assert.throws(() => parsePackageZip(makeZip([
    { name: "product.json", data: manifest("template") },
    { name: "../evil.txt", data: "x" },
  ])), /zip-slip/);
  assert.throws(() => parsePackageZip(makeZip([
    { name: "/etc/passwd", data: "x" },
    { name: "product.json", data: manifest("template") },
  ])), /absolute path/);
  assert.throws(() => parsePackageZip(makeZip([
    { name: "product.json", data: manifest("template") },
    { name: "link", data: "/etc", externalAttrs: (0o120777 << 16) >>> 0 },
  ])), /link or special file/);
  assert.throws(() => parsePackageZip(makeZip([
    { name: "product.json", data: manifest("template") },
    { name: "API-KEY.txt", data: "secret" },
  ])), /must not contain API-KEY\.txt/);
});

test("rejects missing/invalid manifest and non-zip files", () => {
  assert.throws(() => parsePackageZip(makeZip([
    { name: "readme.txt", data: "hi" },
  ])), /no product\.json/);
  assert.throws(() => parsePackageZip(Buffer.from("not a zip at all........")), /not a ZIP/);
  assert.throws(() => validateManifest({ slug: "Bad Slug!", kind: "template", version: "1.0.0" }), /slug/);
  assert.throws(() => validateManifest({ slug: "ok-slug", kind: "theme", version: "1.0.0" }), /kind/);
  assert.throws(() => validateManifest({ slug: "ok-slug", kind: "plugin", version: "v1" }), /version/);
});

test("API key normalisation + hash-only storage shape", () => {
  assert.equal(normalizeApiKey("  TH-1234567890abcdef  "), "TH-1234567890abcdef");
  assert.throws(() => normalizeApiKey(""), /Paste your API key/);
  assert.throws(() => normalizeApiKey("short"), /does not look like an API key/);
  assert.throws(() => normalizeApiKey("has spaces in the api key value"), /does not look/);
  const hash = hashApiKey("TH-1234567890abcdef");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.ok(!hash.includes("1234567890"));
  const pub = publicProduct({
    id: 1, slug: "civic-pro", kind: "TEMPLATE", name: "Civic Pro", version: "1.2.0",
    status: "ACTIVE", packageSize: 10, entryCount: 2,
    apiKeyHash: hash, apiKeyLast4: "cdef", packageFile: "secret-path.zip",
    createdAt: "2026-12-25", updatedAt: "2026-12-25",
  }) as Record<string, unknown>;
  assert.equal(pub.hasApiKey, true);
  assert.equal(pub.apiKeyMasked, "••••cdef");
  assert.ok(!("apiKeyHash" in pub), "hash must never reach the admin UI");
  assert.ok(!("packageFile" in pub), "private package path must never reach the UI");
});

test("marketplace config defaults + demo opt-in + https enforcement", () => {
  const live = marketplaceConfig({});
  assert.equal(live.baseUrl, "https://marketplace.townhall.software");
  assert.equal(live.mode, "live");
  assert.equal(marketplaceConfig({ MARKETPLACE_LICENSE_MODE: "demo" }).mode, "demo");
  assert.throws(() => marketplaceConfig({ MARKETPLACE_API_URL: "http://example.com" }), /https/);
  assert.equal(
    marketplaceConfig({ MARKETPLACE_API_URL: "http://127.0.0.1:4000/" }).baseUrl,
    "http://127.0.0.1:4000");
});

test("demo verification: template API key cannot activate a plugin", async () => {
  const config = marketplaceConfig({ MARKETPLACE_LICENSE_MODE: "demo" });
  const ok = await verifyApiKey({
    apiKey: "TH-DEMO-TEMPLATE-CIVIC-PRO-1234", slug: "civic-pro",
    kind: "template", version: "1.2.0", config,
  });
  assert.equal(ok.outcome, "verified");
  assert.equal(ok.source, "demo");
  const cross = await verifyApiKey({
    apiKey: "TH-DEMO-TEMPLATE-CIVIC-PRO-1234", slug: "donations-pro",
    kind: "plugin", version: "1.0.0", config,
  });
  assert.equal(cross.outcome, "kind_mismatch");
  assert.match(cross.message, /template API key/);
  const bad = await verifyApiKey({
    apiKey: "TH-DEMO-PLUGIN-OTHER-9999", slug: "donations-pro",
    kind: "plugin", version: "1.0.0", config,
  });
  assert.equal(bad.outcome, "invalid");
});

test("live verification sends slug+kind and honours Marketplace answer", async () => {
  const config = marketplaceConfig({});
  let sent: Record<string, unknown> = {};
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({
      valid: true, productSlug: "civic-pro", kind: "template",
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const ok = await verifyApiKey({
    apiKey: "TH-LIVE-API-KEY-123456", slug: "civic-pro", kind: "template",
    version: "1.2.0", siteUrl: "https://example.org", config, fetchImpl,
  });
  assert.equal(ok.outcome, "verified");
  assert.equal(sent.productSlug, "civic-pro");
  assert.equal(sent.kind, "template");
  assert.equal(sent.apiKey, "TH-LIVE-API-KEY-123456");

  // Marketplace echoes a different kind: reject locally (cross-kind).
  const mismatch = await verifyApiKey({
    apiKey: "TH-LIVE-API-KEY-123456", slug: "donations-pro", kind: "plugin",
    version: "1.0.0", config,
    fetchImpl: (async () => new Response(JSON.stringify({
      valid: true, productSlug: "civic-pro", kind: "template",
    }), { status: 200 })) as unknown as typeof fetch,
  });
  assert.equal(mismatch.outcome, "kind_mismatch");

  const invalid = await verifyApiKey({
    apiKey: "TH-LIVE-API-KEY-123456", slug: "civic-pro", kind: "template",
    version: "1.2.0", config,
    fetchImpl: (async () => new Response(JSON.stringify({
      valid: false, error: "API key not found for this template",
    }), { status: 403 })) as unknown as typeof fetch,
  });
  assert.equal(invalid.outcome, "invalid");
});

test("unreachable Marketplace never verifies (network, 5xx, garbage)", async () => {
  const config = marketplaceConfig({});
  const base = {
    apiKey: "TH-LIVE-API-KEY-123456", slug: "civic-pro",
    kind: "template" as const, version: "1.2.0", config,
  };
  const network = await verifyApiKey({
    ...base,
    fetchImpl: (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch,
  });
  assert.equal(network.outcome, "unreachable");
  assert.match(network.message, /nothing was activated/);
  const fivexx = await verifyApiKey({
    ...base,
    fetchImpl: (async () => new Response("oops", { status: 503 })) as unknown as typeof fetch,
  });
  assert.equal(fivexx.outcome, "unreachable");
  const garbage = await verifyApiKey({
    ...base,
    fetchImpl: (async () => new Response("<html>hi</html>", { status: 200 })) as unknown as typeof fetch,
  });
  assert.equal(garbage.outcome, "unreachable");
});

test("admin pages, sidebar sections and wiring use API key wording", () => {
  const root = process.cwd();
  for (const page of ["templates.html", "plugins.html"]) {
    const html = readFileSync(path.join(root, "templates/admin", page), "utf8");
    assert.match(html, /API key/);
    assert.match(html, /id="mp-upload-form"/);
    assert.match(html, /id="mp-list"/);
    assert.match(html, /https:\/\/marketplace\.townhall\.software" target="_blank"/);
    assert.doesNotMatch(html, /Download API key|Print API key|Upload API key/i);
  }
  const index = readFileSync(path.join(root, "templates/admin/index.html"), "utf8");
  for (const label of ["All Templates", "Upload Template", "Purchase Templates",
    "All Plugins", "Upload Plugin", "Purchase Plugins"]) {
    assert.ok(index.includes(`<span>${label}</span>`), `sidebar missing ${label}`);
  }
  const wiring = readFileSync(path.join(root, "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /loadMarketplaceProducts/);
  assert.match(wiring, /Paste your API key from the Marketplace/);
  assert.match(wiring, /"templates\.html": loadTemplates/);
  assert.match(wiring, /"plugins\.html": loadPlugins/);
  // Schema + migration 25 exist and store hash only.
  const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
  assert.match(schema, /model InstalledProduct/);
  assert.match(schema, /apiKeyHash\s+String\?\s+@unique/);
  assert.ok(existsSync(path.join(root,
    "prisma/migrations/25_marketplace_licensing/migration.sql")));
});

test("Template & Plugin API manifest fields (apiVersion/entrypoint/hooks)", () => {
  const parsed = validateManifest({
    slug: "mission-impact", kind: "template", version: "1.0.0",
    name: "Sample Template", apiVersion: "1.0",
    entrypoint: "index.html",
    hooks: { onActivate: null, onDeactivate: "hooks/off.js" },
  });
  assert.equal(parsed.apiVersion, "1.0");
  assert.equal(parsed.entrypoint, "index.html");
  assert.equal(parsed.hooks.onDeactivate, "hooks/off.js");
  assert.throws(() => validateManifest({
    slug: "ok-slug", kind: "plugin", version: "1.0.0", apiVersion: "v1",
  }), /apiVersion/);
  assert.throws(() => validateManifest({
    slug: "ok-slug", kind: "plugin", version: "1.0.0", entrypoint: "../evil.js",
  }), /entrypoint/);
  assert.throws(() => validateManifest({
    slug: "ok-slug", kind: "plugin", version: "1.0.0",
    hooks: { onActivate: "/etc/passwd" },
  }), /hooks\.onActivate/);
});

test("rejects duplicate entries, header mismatch, bad CRC, backslash manifest paths", () => {
  // Duplicate names: which copy wins is unzipper-defined.
  assert.throws(() => parsePackageZip(makeZip([
    { name: "product.json", data: manifest("template") },
    { name: "css/site.css", data: "body{}" },
    { name: "css/site.css", data: "body{color:red}" },
  ])), /duplicate file entry/);
  // Local filename differing from the central directory.
  const mismatch = makeZip([
    { name: "product.json", data: manifest("template") },
  ]);
  mismatch[30] = "x".charCodeAt(0); // first local filename byte
  assert.throws(() => parsePackageZip(mismatch), /headers disagree/);
  // Corrupted stored data: CRC no longer matches the directory.
  const corrupt = makeZip([
    { name: "product.json", data: manifest("template") },
  ]);
  corrupt[30 + "product.json".length + 2] ^= 0xff;
  assert.throws(() => parsePackageZip(corrupt), /Could not read product\.json/);
  // Manifest entrypoint/hooks: backslash traversal is rejected.
  assert.throws(() => validateManifest({
    slug: "ok-slug", kind: "plugin", version: "1.0.0",
    entrypoint: "..\\..\\evil.js",
  }), /safe relative path/);
  assert.throws(() => validateManifest({
    slug: "ok-slug", kind: "plugin", version: "1.0.0",
    hooks: { onActivate: "hooks\\activate.js" },
  }), /safe relative path/);
  // A normal package still parses.
  assert.equal(parsePackageZip(makeZip([
    { name: "product.json", data: manifest("template") },
    { name: "css/site.css", data: "body{}" },
  ])).entryCount, 2);
});
