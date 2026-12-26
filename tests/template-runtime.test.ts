import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parsePackageZip, verifyApiKey } from "../lib/marketplace-licensing";
import {
  applyTemplateToHtml, defaultTemplateSettings, templateCss,
  validateTemplateSettings,
} from "../lib/template-runtime";

const zipDir = path.join(process.env.HOME || "", "workspace/townhall-templates-45");
const pluginZip = path.join(
  process.env.HOME || "",
  "workspace/townhall-plugins-45/member-equity-ledger-1.0.0.zip");

test("all 45 template packages parse with a template.json definition", () => {
  const files = readdirSync(zipDir).filter((f) => f.endsWith(".zip"));
  assert.equal(files.length, 45);
  for (const file of files) {
    const parsed = parsePackageZip(readFileSync(path.join(zipDir, file)));
    assert.equal(parsed.manifest.kind, "template", file);
    const def = parsed.templateDefinition;
    assert.ok(def, file);
    assert.equal(def.slug, parsed.manifest.slug, file);
    for (const key of ["primary", "accent", "background", "ink", "surface"] as const) {
      assert.match(def.palette[key], /^#[0-9a-f]{6}$/, `${file} ${key}`);
    }
    assert.ok(def.layout.variant, file);
    assert.ok(def.settingFields.length > 0, file);
    // Defaults round-trip through the settings validator.
    assert.deepEqual(
      validateTemplateSettings(def, defaultTemplateSettings(def)),
      defaultTemplateSettings(def), file);
  }
});

test("one package per build variant (a/b/c) normalises layout + settings", () => {
  const a = parsePackageZip(readFileSync(
    path.join(zipDir, "cooperative-commons-3.0.0.zip"))).templateDefinition!;
  assert.equal(a.layout.variant, "glass-pill-split-left");
  assert.equal(a.layout.navigation, "glass-pill");
  assert.equal(a.layout.radius, "28px");
  assert.equal(a.palette.primary, "#6d351d");
  assert.equal(a.settings.petitionsPerPage, 4);

  const b = parsePackageZip(readFileSync(path.join(
    zipDir, "build-b/zips/neighborhood-harmony-1.0.0.zip"))).templateDefinition!;
  assert.equal(b.layout.variant, "split"); // layout was a bare string
  assert.equal(b.settings.siteName, "Neighborhood Harmony");
  assert.equal(b.settings.primaryColor, "#1d5c4d");
  assert.ok(b.nav.length >= 6);

  const c = parsePackageZip(readFileSync(path.join(
    zipDir, "build-c/zips/campus-connect-1.0.0.zip"))).templateDefinition!;
  assert.equal(c.layout.variant, "masthead"); // layout.archetype
  assert.equal(c.palette.primary, "#14335f");
  assert.equal(c.settings.tagline, "One front door for every campus decision.");
});

test("activated template applies palette/layout/typography/content to public HTML", () => {
  const def = parsePackageZip(readFileSync(
    path.join(zipDir, "cooperative-commons-3.0.0.zip"))).templateDefinition!;
  const html = "<html><head><title>TownHall</title></head><body>" +
    "<p>Your Voice, Your Vote — Shape TownHall Together.</p>" +
    '<section data-newsletter-block>news</section></body></html>';
  const settings = {
    ...defaultTemplateSettings(def),
    enableNewsletter: false,
    siteName: "Cooperative Commons",
    tagline: "The commons, governed in the open.",
  };
  const out = applyTemplateToHtml(html, def, settings);
  assert.match(out, /data-marketplace-template="cooperative-commons"/);
  assert.match(out, /data-template-layout="glass-pill-split-left"/);
  assert.match(out, /id="th-marketplace-template"/);
  assert.match(out, /--color-brand:#6d351d/); // palette primary recolours brand
  assert.match(out, /background-color:#faf4f2/); // palette background
  assert.match(out, /Georgia/); // heading typography
  assert.match(out, /border-radius:28px/); // layout radius
  assert.match(out, /\[data-newsletter-block\][^{]*\{display:none/);
  assert.match(out, /<title>Cooperative Commons<\/title>/);
  assert.match(out, /The commons, governed in the open\./);
  // Saved colour settings override the package palette.
  const b = parsePackageZip(readFileSync(path.join(
    zipDir, "build-b/zips/neighborhood-harmony-1.0.0.zip"))).templateDefinition!;
  assert.match(
    templateCss(b, { ...defaultTemplateSettings(b), primaryColor: "#123456" }),
    /--color-brand:#123456/);
});

test("settings validation rejects unknown keys and bad colours, clamps per-page", () => {
  const def = parsePackageZip(readFileSync(
    path.join(zipDir, "cooperative-commons-3.0.0.zip"))).templateDefinition!;
  assert.throws(
    () => validateTemplateSettings(def, { nope: 1 }), /Unknown setting/);
  assert.equal(
    validateTemplateSettings(def, { petitionsPerPage: 999 }).petitionsPerPage, 50);
  const b = parsePackageZip(readFileSync(path.join(
    zipDir, "build-b/zips/neighborhood-harmony-1.0.0.zip"))).templateDefinition!;
  assert.throws(
    () => validateTemplateSettings(b, { primaryColor: "red; } body{display:none" }),
    /must be a colour/);
});

test("plugin package has no template definition and vice versa", () => {
  const plugin = parsePackageZip(readFileSync(pluginZip));
  assert.equal(plugin.manifest.kind, "plugin");
  assert.ok(plugin.pluginDefinition);
  assert.equal(plugin.templateDefinition, null);
});

const liveConfig = {
  baseUrl: "https://marketplace.example.test",
  mode: "live" as const,
  timeoutMs: 2000,
};

test("central verification: wrong kind, wrong slug and unreachable never verify", async () => {
  const fetchEcho = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

  // Marketplace echoes a different kind than requested.
  let r = await verifyApiKey({
    apiKey: "TH-PLG-1234567890abcdef", slug: "cooperative-commons",
    kind: "template", version: "1.0.0", config: liveConfig,
    fetchImpl: fetchEcho({ valid: true, productSlug: "cooperative-commons", kind: "plugin" }),
  });
  assert.equal(r.outcome, "kind_mismatch");

  // Marketplace echoes a different slug (key for another product).
  r = await verifyApiKey({
    apiKey: "TH-TPL-1234567890abcdef", slug: "cooperative-commons",
    kind: "template", version: "1.0.0", config: liveConfig,
    fetchImpl: fetchEcho({ valid: true, productSlug: "other-template", kind: "template" }),
  });
  assert.equal(r.outcome, "kind_mismatch");

  // Rejected key.
  r = await verifyApiKey({
    apiKey: "TH-TPL-1234567890abcdef", slug: "cooperative-commons",
    kind: "template", version: "1.0.0", config: liveConfig,
    fetchImpl: fetchEcho({ valid: false, error: "API key is for a different product" }),
  });
  assert.equal(r.outcome, "invalid");

  // Unreachable Marketplace: never a fake activation.
  r = await verifyApiKey({
    apiKey: "TH-TPL-1234567890abcdef", slug: "cooperative-commons",
    kind: "template", version: "1.0.0", config: liveConfig,
    fetchImpl: (async () => { throw new Error("ECONNREFUSED"); }) as typeof fetch,
  });
  assert.equal(r.outcome, "unreachable");

  // 5xx from the Marketplace is also unreachable, not invalid.
  r = await verifyApiKey({
    apiKey: "TH-TPL-1234567890abcdef", slug: "cooperative-commons",
    kind: "template", version: "1.0.0", config: liveConfig,
    fetchImpl: fetchEcho({ error: "boom" }, 503),
  });
  assert.equal(r.outcome, "unreachable");

  // Correct key for this exact slug + kind verifies, and the request
  // carries slug + kind so the Marketplace can enforce the match.
  let sent: Record<string, unknown> = {};
  r = await verifyApiKey({
    apiKey: "TH-TPL-1234567890abcdef", slug: "cooperative-commons",
    kind: "template", version: "1.0.0", config: liveConfig,
    fetchImpl: (async (_url: string, init: { body: string }) => {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({
        valid: true, productSlug: "cooperative-commons", kind: "template",
      }), { status: 200 });
    }) as typeof fetch,
  });
  assert.equal(r.outcome, "verified");
  assert.equal(sent.productSlug, "cooperative-commons");
  assert.equal(sent.kind, "template");
});
