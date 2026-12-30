import { createHash } from "crypto";
import { inflateRawSync } from "zlib";
import path from "path";
import { ApiError } from "./api";
import { readTextCapped } from "./fetch-body";
import { validatePluginDefinition, type PluginDefinition } from "./plugin-runtime";
import {
  validateTemplateDefinition, extractTemplatePage,
  sanitizeTemplateCss, normalizeAssetPath, TEMPLATE_PAGE_KEYS,
  type TemplateDefinition, type TemplatePages,
} from "./template-runtime";

/**
 * Premium Marketplace template/plugin licensing (Brian 2026-12-25).
 *
 * Traditional licensing only: the buyer purchases on the central
 * Marketplace (marketplace.townhall.software), copies the API key
 * shown there, downloads the package ZIP alone, uploads that ZIP
 * here in the TownHall admin (never in the Marketplace), pastes the
 * API key, and clicks Activate. There is no download/print/upload
 * API key flow and no API-KEY.txt inside the package.
 *
 * Security shape:
 * - Uploaded ZIPs are validated (size, entry count, zip-slip paths,
 *   symlinks, encryption, compression, manifest) and stored outside
 *   the public web root. Package JS/code is never extracted or
 *   executed; a template's pages/CSS/images are extracted and
 *   sanitized server-side (extractTemplatePages) so activation
 *   can serve its information architecture. Activation records
 *   the verified licence state for the installed product.
 * - The plaintext API key is never stored or logged. Only its
 *   SHA-256 hash and last four characters are kept, so the admin UI
 *   can show which API key is bound without revealing it.
 * - Activation verifies the API key with the central Marketplace
 *   (MARKETPLACE_API_URL, default https://marketplace.townhall.software)
 *   sending the product slug + kind, so a template API key cannot
 *   activate a plugin (and vice versa). If the Marketplace is
 *   unreachable the product is NOT activated — no fake success.
 * - Demo verification is opt-in only (MARKETPLACE_LICENSE_MODE=demo)
 *   and is labelled as demo in the admin UI and on the product row.
 */

export const MARKETPLACE_DEFAULT_URL = "https://marketplace.townhall.software";
export const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 64 * 1024;
// Template IA extraction caps: a page/CSS over its cap is skipped
// (that page keeps the palette pass), an image over its cap or
// past the total budget is left out (its <img> loses the src
// rather than falling back to a default site image). Typical
// packages: ~10 KB pages, ~11 KB CSS, ~450 KB of images total,
// so the stored manifest stays around a megabyte of JSON.
const MAX_TEMPLATE_PAGE_BYTES = 256 * 1024;
const MAX_TEMPLATE_CSS_BYTES = 256 * 1024;
const MAX_TEMPLATE_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TEMPLATE_IMAGES_TOTAL_BYTES = 4 * 1024 * 1024;
const TEMPLATE_IMAGE_MIME: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".gif": "image/gif", ".webp": "image/webp",
};

export type ProductKind = "template" | "plugin";

export type ProductManifest = {
  slug: string;
  kind: ProductKind;
  version: string;
  name: string;
  description: string | null;
  author: string | null;
  // Template & Plugin API (apiVersion 1.0): entrypoint/hooks are
  // declared and validated for forward compatibility. Package code is
  // never extracted or executed by this licensing layer today, so
  // these are recorded declarations, not runnable callbacks.
  apiVersion: string | null;
  entrypoint: string | null;
  hooks: { onActivate: string | null; onDeactivate: string | null };
};

export type ParsedPackage = {
  manifest: ProductManifest;
  pluginDefinition: PluginDefinition | null;
  templateDefinition: TemplateDefinition | null;
  /** Template packages: the six package pages (sanitized), the
   *  package stylesheet and the referenced package images as
   *  data URIs, so activation applies the template's actual
   *  information architecture and images — not just its palette.
   *  Null for plugins and for templates without package pages. */
  templatePages: TemplatePages | null;
  entryCount: number;
  uncompressedBytes: number;
  sha256: string;
};

export function normalizeKind(v: unknown): ProductKind | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (s === "template" || s === "templates") return "template";
  if (s === "plugin" || s === "plugins") return "plugin";
  return null;
}

export function kindLabel(kind: ProductKind): string {
  return kind === "template" ? "template" : "plugin";
}

/** Validate a manifest object (product.json contents). Throws ApiError(400). */
export function validateManifest(raw: unknown): ProductManifest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ApiError(400, "product.json must contain a JSON object");
  }
  const m = raw as Record<string, unknown>;
  const slug = typeof m.slug === "string" ? m.slug.trim().toLowerCase() : "";
  if (!/^[a-z0-9][a-z0-9-]{1,80}$/.test(slug)) {
    throw new ApiError(400,
      "product.json slug must be 2-81 characters of lowercase letters, numbers and hyphens");
  }
  const kind = normalizeKind(m.kind);
  if (!kind) {
    throw new ApiError(400, 'product.json kind must be "template" or "plugin"');
  }
  const version = typeof m.version === "string" ? m.version.trim() : "";
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version) || version.length > 40) {
    throw new ApiError(400, "product.json version must look like 1.0.0");
  }
  const clean = (v: unknown, max: number): string | null => {
    if (typeof v !== "string") return null;
    const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
    return s || null;
  };
  const apiVersion = clean(m.apiVersion, 16);
  if (apiVersion && !/^\d+\.\d+$/.test(apiVersion)) {
    throw new ApiError(400, 'product.json apiVersion must look like "1.0"');
  }
  const safeRelative = (v: unknown, field: string): string | null => {
    if (v == null) return null;
    if (typeof v !== "string" || !v.trim()) {
      throw new ApiError(400, `product.json ${field} must be a relative path string or null`);
    }
    const p = v.trim();
    if (p.length > 256 || p.startsWith("/") || /^[a-zA-Z]:/.test(p) ||
        p.includes("\\") ||
        p.split("/").some((seg) => seg === ".." || seg === "")) {
      throw new ApiError(400, `product.json ${field} must be a safe relative path inside the package`);
    }
    return p;
  };
  const hooksRaw = (m.hooks && typeof m.hooks === "object" && !Array.isArray(m.hooks))
    ? m.hooks as Record<string, unknown> : {};
  return {
    slug,
    kind,
    version,
    name: clean(m.name, 120) || clean(m.title, 120) || slug,
    description: clean(m.description, 500),
    author: clean(m.author, 120),
    apiVersion,
    entrypoint: safeRelative(m.entrypoint, "entrypoint"),
    hooks: {
      onActivate: safeRelative(hooksRaw.onActivate, "hooks.onActivate"),
      onDeactivate: safeRelative(hooksRaw.onDeactivate, "hooks.onDeactivate"),
    },
  };
}

type ZipEntry = {
  name: string;
  crc: number;
  flags: number;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  externalAttrs: number;
  localOffset: number;
  isDirectory: boolean;
};

function assertSafeEntryPath(name: string): void {
  if (!name || name.length > 512 || /[\u0000-\u001f\u007f\\]/.test(name)) {
    throw new ApiError(400, `Unsafe file path in package ZIP: ${name.slice(0, 80)}`);
  }
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) {
    throw new ApiError(400, `Unsafe absolute path in package ZIP: ${name.slice(0, 80)}`);
  }
  const segments = name.split("/");
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg === ".." || seg === ".") {
      throw new ApiError(400, `Unsafe path in package ZIP (zip-slip): ${name.slice(0, 80)}`);
    }
    if (seg === "" && i !== segments.length - 1) {
      throw new ApiError(400, `Unsafe path in package ZIP: ${name.slice(0, 80)}`);
    }
  }
}

function parseCentralDirectory(buf: Buffer): ZipEntry[] {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) {
    throw new ApiError(400, "That file is not a ZIP package");
  }
  // End of central directory record: search the trailing comment window.
  const windowStart = Math.max(0, buf.length - (22 + 65535));
  let eocd = -1;
  for (let i = buf.length - 22; i >= windowStart; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ApiError(400, "That file is not a valid ZIP package");
  const entryCount = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (entryCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new ApiError(400, "ZIP64 packages are not accepted; re-zip the package normally");
  }
  if (entryCount === 0) throw new ApiError(400, "The package ZIP is empty");
  if (entryCount > MAX_ENTRIES) {
    throw new ApiError(400, `Package ZIP has too many files (max ${MAX_ENTRIES})`);
  }
  if (cdOffset + cdSize > buf.length) {
    throw new ApiError(400, "That file is not a valid ZIP package");
  }
  const entries: ZipEntry[] = [];
  let at = cdOffset;
  for (let n = 0; n < entryCount; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) {
      throw new ApiError(400, "That file is not a valid ZIP package");
    }
    const flags = buf.readUInt16LE(at + 8);
    const method = buf.readUInt16LE(at + 10);
    const compressedSize = buf.readUInt32LE(at + 20);
    const uncompressedSize = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const externalAttrs = buf.readUInt32LE(at + 38);
    const localOffset = buf.readUInt32LE(at + 42);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff ||
        localOffset === 0xffffffff) {
      throw new ApiError(400, "ZIP64 packages are not accepted; re-zip the package normally");
    }
    const nameStart = at + 46;
    if (nameStart + nameLen > buf.length) {
      throw new ApiError(400, "That file is not a valid ZIP package");
    }
    const name = buf.subarray(nameStart, nameStart + nameLen).toString("utf8");
    entries.push({
      name, crc: buf.readUInt32LE(at + 16), flags, method,
      compressedSize, uncompressedSize,
      externalAttrs, localOffset, isDirectory: name.endsWith("/"),
    });
    at = nameStart + nameLen + extraLen + commentLen;
  }
  return entries;
}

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

/** The local header must agree with the central directory
 *  (2026-12-30 audit): a package whose local filename/method
 *  differs from the central entry could show one file to the
 *  validator and another to a later unzipper. Sizes/CRC in the
 *  local header may be zero when a data descriptor is used
 *  (flag bit 3), so those are only compared when present. */
function assertLocalHeaderMatches(buf: Buffer, entry: ZipEntry): number {
  const at = entry.localOffset;
  if (at + 30 > buf.length || buf.readUInt32LE(at) !== 0x04034b50) {
    throw new ApiError(400, "That file is not a valid ZIP package");
  }
  const localFlags = buf.readUInt16LE(at + 6);
  const localMethod = buf.readUInt16LE(at + 8);
  const localCrc = buf.readUInt32LE(at + 14);
  const localCompressed = buf.readUInt32LE(at + 18);
  const localUncompressed = buf.readUInt32LE(at + 22);
  const nameLen = buf.readUInt16LE(at + 26);
  const extraLen = buf.readUInt16LE(at + 28);
  const localName = buf.subarray(at + 30, at + 30 + nameLen).toString("utf8");
  const hasDescriptor = (entry.flags & 0x8) !== 0;
  if (localName !== entry.name || localMethod !== entry.method ||
      localFlags !== entry.flags ||
      (!hasDescriptor && (localCrc !== entry.crc ||
        localCompressed !== entry.compressedSize ||
        localUncompressed !== entry.uncompressedSize))) {
    throw new ApiError(400,
      `Package ZIP entry headers disagree for ${entry.name.slice(0, 80)}; re-zip the package normally`);
  }
  const dataStart = at + 30 + nameLen + extraLen;
  if (dataStart + entry.compressedSize > buf.length) {
    throw new ApiError(400, "That file is not a valid ZIP package");
  }
  return dataStart;
}

function extractEntry(buf: Buffer, entry: ZipEntry, maxBytes: number): Buffer {
  const dataStart = assertLocalHeaderMatches(buf, entry);
  const dataEnd = dataStart + entry.compressedSize;
  const data = buf.subarray(dataStart, dataEnd);
  let out: Buffer;
  if (entry.method === 0) {
    out = Buffer.from(data);
  } else if (entry.method === 8) {
    try {
      out = inflateRawSync(data, { maxOutputLength: maxBytes + 1 });
    } catch {
      throw new ApiError(400, `Could not read ${entry.name} from the package ZIP`);
    }
  } else {
    throw new ApiError(400, `Unsupported compression in package ZIP (${entry.name})`);
  }
  if (out.length !== entry.uncompressedSize || out.length > maxBytes ||
      crc32(out) !== entry.crc) {
    throw new ApiError(400, `Could not read ${entry.name} from the package ZIP`);
  }
  return out;
}

/**
 * Extract a template package's information architecture: the six
 * pages beside product.json (index/townhall/blog/meetings/
 * forums/projects.html), assets/style.css, and the images those
 * pages/CSS reference (assets/hero.jpg …) as data URIs. Page
 * HTML is sanitized server-side (lib/template-runtime.ts):
 * package JS is never extracted or run. Returns null when the
 * package ships no usable pages (older packages keep the
 * palette-only behaviour).
 */
function extractTemplatePages(
  buf: Buffer,
  entries: ZipEntry[],
  prefix: string,
): TemplatePages | null {
  const byName = new Map<string, ZipEntry>();
  for (const entry of entries) {
    if (!entry.isDirectory) byName.set(entry.name, entry);
  }
  const readText = (entry: ZipEntry | undefined, cap: number) =>
    entry && entry.uncompressedSize <= cap
      ? extractEntry(buf, entry, cap).toString("utf8") : null;

  const rawPages = new Map<string, string>();
  for (const key of TEMPLATE_PAGE_KEYS) {
    const raw = readText(
      byName.get(`${prefix}${key}.html`), MAX_TEMPLATE_PAGE_BYTES);
    if (raw) rawPages.set(key, raw);
  }
  if (!rawPages.size) return null;
  const cssEntry = byName.get(`${prefix}assets/style.css`) ??
    byName.get(`${prefix}style.css`);
  const rawCss = readText(cssEntry, MAX_TEMPLATE_CSS_BYTES) ?? "";
  const cssDir = cssEntry && cssEntry.name.includes("assets/")
    ? "assets/" : "";

  // Referenced images only: <img src> in the pages (relative to
  // the package root) and url() in the CSS (relative to the
  // stylesheet). Each is stored once as a data URI keyed by its
  // package-relative path.
  const referenced = new Set<string>();
  for (const raw of rawPages.values()) {
    for (const m of raw.matchAll(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const rel = normalizeAssetPath(m[1] ?? m[2] ?? "");
      if (rel) referenced.add(rel);
    }
  }
  for (const m of rawCss.matchAll(
      /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\)/gi)) {
    const target = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    const rel = normalizeAssetPath(target) ??
      normalizeAssetPath(cssDir + target);
    if (rel) referenced.add(rel);
    const inCssDir = normalizeAssetPath(cssDir + target);
    if (inCssDir) referenced.add(inCssDir);
  }
  const assets: Record<string, string> = {};
  let imageBytes = 0;
  for (const rel of referenced) {
    const ext = path.posix.extname(rel).toLowerCase();
    const mime = TEMPLATE_IMAGE_MIME[ext];
    const entry = byName.get(prefix + rel);
    if (!mime || !entry ||
        entry.uncompressedSize > MAX_TEMPLATE_IMAGE_BYTES ||
        imageBytes + entry.uncompressedSize >
          MAX_TEMPLATE_IMAGES_TOTAL_BYTES) continue;
    const data = extractEntry(buf, entry, MAX_TEMPLATE_IMAGE_BYTES);
    imageBytes += data.length;
    assets[rel] = `data:${mime};base64,${data.toString("base64")}`;
  }

  const pages: TemplatePages["pages"] = {};
  for (const key of TEMPLATE_PAGE_KEYS) {
    const raw = rawPages.get(key);
    if (!raw) continue;
    const page = extractTemplatePage(raw, assets);
    if (page.html) pages[key] = page;
  }
  if (!Object.keys(pages).length) return null;
  const css = sanitizeTemplateCss(rawCss, (target) => {
    const rel = normalizeAssetPath(cssDir + target) ??
      normalizeAssetPath(target);
    return rel ? assets[rel] ?? null : null;
  });
  return { pages, css, assets };
}

/**
 * Validate an uploaded premium package ZIP and read its product.json
 * manifest. Nothing is extracted to disk here; the caller stores the
 * original ZIP in private storage. Throws ApiError(400/413).
 */
export function parsePackageZip(buf: Buffer): ParsedPackage {
  if (buf.length === 0) throw new ApiError(400, "The uploaded package ZIP is empty");
  if (buf.length > MAX_PACKAGE_BYTES) {
    throw new ApiError(413, "Package ZIP must be 50 MB or smaller");
  }
  const entries = parseCentralDirectory(buf);
  // Duplicate entry names: which copy a later unzipper keeps is
  // implementation-defined, so the validated manifest/pages might
  // not be the ones installed. Reject outright.
  const seenNames = new Set<string>();
  for (const entry of entries) {
    if (seenNames.has(entry.name)) {
      throw new ApiError(400,
        `Package ZIP contains a duplicate file entry: ${entry.name.slice(0, 80)}`);
    }
    seenNames.add(entry.name);
    assertLocalHeaderMatches(buf, entry);
  }
  let uncompressedBytes = 0;
  const manifests: ZipEntry[] = [];
  const pluginDefs: ZipEntry[] = [];
  const templateDefs: ZipEntry[] = [];
  for (const entry of entries) {
    assertSafeEntryPath(entry.name);
    if (entry.flags & 0x1) {
      throw new ApiError(400, "Password-protected ZIP packages are not accepted");
    }
    if (entry.method !== 0 && entry.method !== 8) {
      throw new ApiError(400, `Unsupported compression in package ZIP (${entry.name})`);
    }
    // Unix file type in the high external attributes: reject symlinks
    // and other special files so a package can never point outside
    // its own folder if it is ever unpacked.
    const unixMode = entry.externalAttrs >>> 16;
    const fileType = unixMode & 0o170000;
    if (fileType !== 0 && fileType !== 0o100000 && fileType !== 0o040000) {
      throw new ApiError(400, `Package ZIP contains a link or special file: ${entry.name}`);
    }
    const base = entry.name.split("/").filter(Boolean).pop()?.toLowerCase() || "";
    if (base === "api-key.txt") {
      throw new ApiError(400,
        "The package ZIP must not contain API-KEY.txt. Copy your API key from the " +
        "Marketplace and paste it into the API key field here instead.");
    }
    uncompressedBytes += entry.uncompressedSize;
    if (uncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
      throw new ApiError(400, "Package ZIP expands to more than 200 MB and was rejected");
    }
    const parts = entry.name.split("/").filter(Boolean);
    if (!entry.isDirectory && base === "product.json" && parts.length <= 2) {
      manifests.push(entry);
    }
    if (!entry.isDirectory && base === "plugin.json" && parts.length <= 2) {
      pluginDefs.push(entry);
    }
    if (!entry.isDirectory && base === "template.json" && parts.length <= 2) {
      templateDefs.push(entry);
    }
  }
  if (manifests.length === 0) {
    throw new ApiError(400,
      "Package ZIP has no product.json manifest (expected at the top level, " +
      "or inside the package's single top folder)");
  }
  if (manifests.length > 1) {
    throw new ApiError(400, "Package ZIP contains more than one product.json manifest");
  }
  const manifestEntry = manifests[0];
  if (manifestEntry.uncompressedSize > MAX_MANIFEST_BYTES) {
    throw new ApiError(400, "product.json is too large");
  }
  let manifestJson: unknown;
  try {
    manifestJson = JSON.parse(
      extractEntry(buf, manifestEntry, MAX_MANIFEST_BYTES).toString("utf8"));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, "product.json is not valid JSON");
  }
  const manifest = validateManifest(manifestJson);
  let pluginDefinition: PluginDefinition | null = null;
  if (pluginDefs.length > 1) {
    throw new ApiError(400, "Package ZIP contains more than one plugin.json definition");
  }
  if (pluginDefs.length === 1) {
    if (manifest.kind !== "plugin") {
      throw new ApiError(400, "Only plugin packages may contain plugin.json");
    }
    if (pluginDefs[0].uncompressedSize > MAX_MANIFEST_BYTES) {
      throw new ApiError(400, "plugin.json is too large");
    }
    let defJson: unknown;
    try {
      defJson = JSON.parse(
        extractEntry(buf, pluginDefs[0], MAX_MANIFEST_BYTES).toString("utf8"));
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(400, "plugin.json is not valid JSON");
    }
    pluginDefinition = validatePluginDefinition(defJson, manifest.slug);
  }
  // Declarative template definition (palette/layout/typography/
  // content settings). Templates without one still install (older
  // packages), but only a package with template.json can restyle
  // the public site when activated.
  let templateDefinition: TemplateDefinition | null = null;
  if (templateDefs.length > 1) {
    throw new ApiError(400, "Package ZIP contains more than one template.json definition");
  }
  if (templateDefs.length === 1) {
    if (manifest.kind !== "template") {
      throw new ApiError(400, "Only template packages may contain template.json");
    }
    if (templateDefs[0].uncompressedSize > MAX_MANIFEST_BYTES) {
      throw new ApiError(400, "template.json is too large");
    }
    let defJson: unknown;
    try {
      defJson = JSON.parse(
        extractEntry(buf, templateDefs[0], MAX_MANIFEST_BYTES).toString("utf8"));
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(400, "template.json is not valid JSON");
    }
    templateDefinition = validateTemplateDefinition(defJson, manifest.slug);
  }
  // Template IA: extract + sanitize the package pages/CSS/images
  // beside product.json so activation serves the template's own
  // navigation/hero/section order and its correct images.
  let templatePages: TemplatePages | null = null;
  if (manifest.kind === "template") {
    const manifestParts = manifestEntry.name.split("/").filter(Boolean);
    const prefix = manifestParts.length > 1
      ? manifestParts.slice(0, -1).join("/") + "/" : "";
    templatePages = extractTemplatePages(buf, entries, prefix);
  }
  return {
    manifest,
    pluginDefinition,
    templateDefinition,
    templatePages,
    entryCount: entries.filter((e) => !e.isDirectory).length,
    uncompressedBytes,
    sha256: createHash("sha256").update(buf).digest("hex"),
  };
}

/** Normalise + validate a pasted API key. Throws ApiError(400). */
export function normalizeApiKey(v: unknown): string {
  const key = typeof v === "string" ? v.trim() : "";
  if (!key) throw new ApiError(400, "Paste your API key from the Marketplace first");
  if (key.length < 16 || key.length > 256 || /[\s\u0000-\u001f\u007f]/.test(key)) {
    throw new ApiError(400,
      "That does not look like an API key. Copy the full API key from your " +
      "Marketplace purchase and paste it here.");
  }
  return key;
}

export function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex");
}

export function apiKeyLast4(apiKey: string): string {
  return apiKey.slice(-4);
}

export type MarketplaceConfig = {
  baseUrl: string;
  mode: "live" | "demo";
  timeoutMs: number;
};

export function marketplaceConfig(
  env: Record<string, string | undefined> = process.env,
): MarketplaceConfig {
  const raw = (env.MARKETPLACE_API_URL || "").trim() || MARKETPLACE_DEFAULT_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(500, "MARKETPLACE_API_URL is not a valid URL");
  }
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) {
    throw new ApiError(500, "MARKETPLACE_API_URL must be an https:// URL");
  }
  if (url.username || url.password) {
    throw new ApiError(500, "MARKETPLACE_API_URL must not contain credentials");
  }
  const timeoutRaw = Number(env.MARKETPLACE_API_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(timeoutRaw)
    ? Math.min(30_000, Math.max(1_000, timeoutRaw)) : 8_000;
  return {
    baseUrl: url.toString().replace(/\/+$/, ""),
    mode: (env.MARKETPLACE_LICENSE_MODE || "").trim().toLowerCase() === "demo"
      ? "demo" : "live",
    timeoutMs,
  };
}

/** Private on-disk home for uploaded package ZIPs (never public/). */
export function packageStorageDir(
  env: Record<string, string | undefined> = process.env,
): string {
  const override = (env.TOWNHALL_PACKAGE_STORAGE_DIR || "").trim();
  return override
    ? path.resolve(override)
    : path.join(process.cwd(), "storage", "marketplace-packages");
}

export type VerifyOutcome = "verified" | "invalid" | "kind_mismatch" | "unreachable";
export type VerifyResult = {
  outcome: VerifyOutcome;
  source: "marketplace" | "demo";
  message: string;
};

function safeMessage(v: unknown, apiKey: string, fallback: string): string {
  let s = typeof v === "string" ? v.trim() : "";
  if (!s) return fallback;
  if (apiKey && s.includes(apiKey)) s = s.split(apiKey).join("[API key hidden]");
  return s.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 300);
}

/**
 * Verify an API key for one installed product.
 *
 * Live contract with the central Marketplace:
 *   POST {MARKETPLACE_API_URL}/api/licenses/verify
 *   { apiKey, productSlug, kind: "template"|"plugin", version, siteUrl }
 *   -> 200 { valid: true, productSlug, kind }   API key accepted
 *   -> 200 { valid: false, error } / 4xx        API key rejected
 * The slug + kind are always sent, so the Marketplace must reject a
 * template API key presented for a plugin (and vice versa); any
 * productSlug/kind echoed back is also checked here. Network errors,
 * timeouts and 5xx are "unreachable" and never activate the product.
 *
 * Demo mode (MARKETPLACE_LICENSE_MODE=demo, opt-in only) checks the
 * demo API key shape locally: TH-DEMO-TEMPLATE-<slug>-<suffix> or
 * TH-DEMO-PLUGIN-<slug>-<suffix>. It is labelled demo everywhere.
 */
export async function verifyApiKey(args: {
  apiKey: string;
  slug: string;
  kind: ProductKind;
  version: string;
  siteUrl?: string | null;
  config?: MarketplaceConfig;
  fetchImpl?: typeof fetch;
}): Promise<VerifyResult> {
  const config = args.config || marketplaceConfig();
  if (config.mode === "demo") {
    const expectedPrefix =
      `TH-DEMO-${args.kind.toUpperCase()}-${args.slug.toUpperCase()}-`;
    if (args.apiKey.toUpperCase().startsWith(expectedPrefix)) {
      return {
        outcome: "verified", source: "demo",
        message: "Demo verification passed. This is demo mode — no central " +
          "Marketplace verification happened.",
      };
    }
    const otherKind = args.kind === "template" ? "plugin" : "template";
    if (args.apiKey.toUpperCase().startsWith(`TH-DEMO-${otherKind.toUpperCase()}-`)) {
      return {
        outcome: "kind_mismatch", source: "demo",
        message: `That is a ${otherKind} API key. It cannot activate this ` +
          `${args.kind}. Paste the API key for this ${args.kind} instead.`,
      };
    }
    return {
      outcome: "invalid", source: "demo",
      message: "Demo verification failed. In demo mode the API key must be a " +
        `demo API key for this ${args.kind} (${args.slug}).`,
    };
  }

  const fetchImpl = args.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  let res: Response;
  try {
    res = await fetchImpl(`${config.baseUrl}/api/licenses/verify`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "TownHall/1.0 (Marketplace API key verification)",
      },
      body: JSON.stringify({
        apiKey: args.apiKey,
        productSlug: args.slug,
        kind: args.kind,
        version: args.version,
        ...(args.siteUrl ? { siteUrl: args.siteUrl } : {}),
      }),
      // Never follow a redirect with the API key to another origin.
      redirect: "error",
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    return {
      outcome: "unreachable", source: "marketplace",
      message: "Could not reach the Marketplace to verify your API key, so " +
        "nothing was activated. Check this server's internet connection and " +
        "try Activate again.",
    };
  }

  let data: Record<string, unknown> | null = null;
  try {
    const text = await readTextCapped(res, 64 * 1024);
    clearTimeout(timer);
    const parsed = text ? JSON.parse(text) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      data = parsed as Record<string, unknown>;
    }
  } catch { /* handled below as unreachable/invalid by status */ }

  if (res.ok && data?.valid === true) {
    const echoedSlug = typeof data.productSlug === "string"
      ? data.productSlug : typeof data.slug === "string" ? data.slug : null;
    const echoedKind = normalizeKind(data.kind);
    if ((echoedSlug && echoedSlug.toLowerCase() !== args.slug) ||
        (data.kind !== undefined && echoedKind !== args.kind)) {
      return {
        outcome: "kind_mismatch", source: "marketplace",
        message: `That API key is for a different product. It cannot activate ` +
          `this ${args.kind} (${args.slug}). Paste the API key shown for this ` +
          `${args.kind} in your Marketplace purchase.`,
      };
    }
    return {
      outcome: "verified", source: "marketplace",
      message: "API key verified with the Marketplace.",
    };
  }
  if (res.status >= 400 && res.status < 500) {
    return {
      outcome: "invalid", source: "marketplace",
      message: safeMessage(data?.error ?? data?.message, args.apiKey,
        `The Marketplace did not accept that API key for this ${args.kind}. ` +
        "Check you copied the full API key for this product and try again."),
    };
  }
  if (res.ok && data?.valid === false) {
    return {
      outcome: "invalid", source: "marketplace",
      message: safeMessage(data.error ?? data.message, args.apiKey,
        `The Marketplace did not accept that API key for this ${args.kind}.`),
    };
  }
  return {
    outcome: "unreachable", source: "marketplace",
    message: "The Marketplace could not verify your API key just now, so " +
      "nothing was activated. Please try Activate again in a few minutes.",
  };
}

/** Row shape returned to the admin UI — never the API key or its hash. */
export function publicProduct(row: Record<string, unknown>) {
  const last4 = typeof row.apiKeyLast4 === "string" ? row.apiKeyLast4 : null;
  return {
    id: row.id,
    slug: row.slug,
    kind: typeof row.kind === "string" ? row.kind.toLowerCase() : row.kind,
    name: row.name,
    version: row.version,
    description: row.description ?? null,
    author: row.author ?? null,
    status: row.status,
    packageSize: row.packageSize,
    entryCount: row.entryCount,
    hasApiKey: Boolean(row.apiKeyHash),
    apiKeyMasked: last4 ? `••••${last4}` : null,
    verificationSource: row.verificationSource ?? null,
    verifiedAt: row.verifiedAt ?? null,
    activatedAt: row.activatedAt ?? null,
    deactivatedAt: row.deactivatedAt ?? null,
    lastVerificationAt: row.lastVerificationAt ?? null,
    lastVerificationError: row.lastVerificationError ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
