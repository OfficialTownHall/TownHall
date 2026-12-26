import { ApiError } from "@/lib/api";

// Declarative plugin runtime: a premium plugin package carries a
// plugin.json definition (record fields, admin settings, sample
// data, front-end widget copy). TownHall renders the admin
// settings/records UI and the public widget from that definition.
// No package code is ever extracted or executed; field types and
// shapes are whitelisted and size-capped here.

export type PluginField = {
  key: string; label: string; type: string; required: boolean; options: string[];
};
export type PluginSettingDef = {
  key: string; label: string; type: string; default: unknown;
};
export type PluginDefinition = {
  apiVersion: string; slug: string; name: string; vertical: string;
  purpose: string; recordLabel: string; fields: PluginField[];
  settings: PluginSettingDef[]; sampleData: Record<string, unknown>[];
  publicSubmit: boolean; cta: string;
  palette: { primary: string; accent: string };
};

const FIELD_TYPES = new Set(["text","textarea","number","money","date","select","checkbox","email","url"]);
const KEY_RE = /^[a-z][a-zA-Z0-9]{0,40}$/;
const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export function validatePluginDefinition(raw: unknown, slug: string): PluginDefinition {
  if (!raw || typeof raw !== "object") throw new ApiError(400, "plugin.json is not valid");
  const d = raw as Record<string, unknown>;
  if (str(d.slug, 80) !== slug)
    throw new ApiError(400, "plugin.json slug does not match product.json");
  const fieldsRaw = Array.isArray(d.fields) ? d.fields.slice(0, 12) : [];
  if (!fieldsRaw.length) throw new ApiError(400, "plugin.json declares no record fields");
  const fields: PluginField[] = fieldsRaw.map((f) => {
    const o = (f || {}) as Record<string, unknown>;
    const key = str(o.key, 41);
    const type = str(o.type, 20);
    if (!KEY_RE.test(key) || !FIELD_TYPES.has(type))
      throw new ApiError(400, `plugin.json has an unsupported field (${key || type})`);
    return {
      key, label: str(o.label, 80) || key, type,
      required: o.required === true,
      options: Array.isArray(o.options)
        ? o.options.map((x) => str(x, 60)).filter(Boolean).slice(0, 20) : [],
    };
  });
  if (new Set(fields.map((f) => f.key)).size !== fields.length)
    throw new ApiError(400, "plugin.json has duplicate field keys");
  const settingsRaw = Array.isArray(d.settings) ? d.settings.slice(0, 12) : [];
  const settings: PluginSettingDef[] = settingsRaw.map((s) => {
    const o = (s || {}) as Record<string, unknown>;
    const key = str(o.key, 41);
    const type = str(o.type, 20);
    if (!KEY_RE.test(key) || !FIELD_TYPES.has(type))
      throw new ApiError(400, `plugin.json has an unsupported setting (${key || type})`);
    const def: PluginSettingDef = { key, label: str(o.label, 80) || key, type, default: null };
    // Coerce the package-supplied default by declared type; an
    // invalid default becomes null rather than being stored/served
    // verbatim (2026-12-26 audit).
    try { def.default = o.default == null || o.default === "" ? null : coerce(def, o.default); }
    catch { def.default = null; }
    return def;
  });
  // Sample rows go through the same allowlist/coercion as admin and
  // public records: unknown keys are dropped, values are coerced by
  // declared type, and rows that fail validation are skipped, so a
  // package cannot smuggle arbitrary data onto the public endpoint.
  const sampleData: Record<string, unknown>[] = [];
  for (const row of (Array.isArray(d.sampleData) ? d.sampleData.slice(0, 10) : [])) {
    if (!row || typeof row !== "object") continue;
    const src = row as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    let ok = true;
    for (const field of fields) {
      const raw = src[field.key];
      if (raw === undefined || raw === null || raw === "") {
        if (field.required) { ok = false; break; }
        continue;
      }
      try { out[field.key] = coerce(field, raw); }
      catch { ok = false; break; }
    }
    if (ok) sampleData.push(out);
  }
  return {
    apiVersion: str(d.apiVersion, 10) || "1.0",
    slug,
    name: str(d.name, 120),
    vertical: str(d.vertical, 80),
    purpose: str(d.purpose, 500),
    recordLabel: str(d.recordLabel, 60) || "Record",
    fields, settings, sampleData,
    publicSubmit: d.publicSubmit === true,
    cta: str(d.cta, 80),
    palette: (() => {
      const pal = (d.palette || {}) as Record<string, unknown>;
      const hex = (v: unknown, fallback: string) =>
        typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
      return { primary: hex(pal.primary, "#2e7cc0"), accent: hex(pal.accent, "#f59e0b") };
    })(),
  };
}

function coerce(field: PluginField | PluginSettingDef, value: unknown): unknown {
  const type = field.type;
  if (type === "checkbox") return value === true || value === "true" || value === "on";
  if (type === "number" || type === "money") {
    const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[$,]/g, ""));
    if (!Number.isFinite(n)) throw new ApiError(400, `${field.label} must be a number`);
    return Math.round(n * 100) / 100;
  }
  const s = str(value, type === "textarea" ? 4000 : 500);
  if (type === "select" && "options" in field && field.options.length && !field.options.includes(s))
    throw new ApiError(400, `${field.label} must be one of: ${field.options.join(", ")}`);
  if (type === "email" && s && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s))
    throw new ApiError(400, `${field.label} must be a valid email address`);
  if (type === "url" && s && !/^https:\/\//i.test(s))
    throw new ApiError(400, `${field.label} must start with https://`);
  if (type === "date" && s && !/^\d{4}-\d{2}-\d{2}$/.test(s))
    throw new ApiError(400, `${field.label} must be a date (YYYY-MM-DD)`);
  return s;
}

export function validateRecordData(
  def: PluginDefinition, input: unknown,
): Record<string, unknown> {
  if (!input || typeof input !== "object") throw new ApiError(400, "Record data is required");
  const src = input as Record<string, unknown>;
  const allowed = new Set(def.fields.map((f) => f.key));
  for (const key of Object.keys(src))
    if (!allowed.has(key)) throw new ApiError(400, `Unknown field: ${key}`);
  const out: Record<string, unknown> = {};
  for (const field of def.fields) {
    const raw = src[field.key];
    if (raw === undefined || raw === null || raw === "") {
      if (field.required) throw new ApiError(400, `${field.label} is required`);
      continue;
    }
    out[field.key] = coerce(field, raw);
  }
  return out;
}

export function validateSettings(
  def: PluginDefinition, input: unknown,
): Record<string, unknown> {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const setting of def.settings) {
    const raw = src[setting.key];
    out[setting.key] =
      raw === undefined || raw === "" ? setting.default : coerce(setting, raw);
  }
  return out;
}

export function defaultSettings(def: PluginDefinition): Record<string, unknown> {
  return Object.fromEntries(def.settings.map((s) => [s.key, s.default]));
}
