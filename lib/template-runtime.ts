import { ApiError } from "./api";
import { DEFAULT_STYLES, styleCss, type StyleSettings } from "./styles";

/**
 * Declarative premium-template runtime (2026-12-25 audit/fix).
 *
 * A Marketplace template package carries template.json (palette,
 * layout, typography, sections, navigation, content settings)
 * alongside product.json. Upload validates and stores that
 * definition; Activate makes it the site's one active template and
 * app/[...slug]/route.ts applies it server-side to every public
 * page: palette (through the same styleCss recolouring Admin >
 * Styles uses, so hard-coded brand utilities follow too), page
 * background/ink/surface, heading/body type, layout variant +
 * radius + dark navigation, and the content settings that have a
 * public surface (site name, tagline, newsletter on/off, stats
 * on/off, petitions per page via window.__TH__.template).
 *
 * The admin panel and admin sign-in NEVER receive this pass — the
 * panel keeps its permanent original blue whatever template is
 * active (route excludes admin surfaces). Deactivate/Delete (or
 * activating another template) removes the pass, restoring the
 * Styles/vertical-theme presentation exactly. Package HTML/CSS/JS
 * is never extracted or executed; this is a whitelisted,
 * size-capped declarative definition only, like plugin.json.
 *
 * Saved setting values live in the existing PluginSetting table
 * (one values row per installed product, cascade-deleted with it),
 * so no schema change / migration is needed.
 */

export type TemplatePalette = {
  primary: string;
  accent: string;
  background: string;
  ink: string;
  surface: string;
};

export type TemplateLayout = {
  variant: string;
  hero: string | null;
  navigation: string | null;
  radius: string | null;
  description: string | null;
};

export type TemplateSettingField = {
  key: string;
  label: string;
  type: "checkbox" | "number" | "text" | "color";
  default: boolean | number | string;
};

export type TemplateDefinition = {
  slug: string;
  name: string;
  category: string;
  palette: TemplatePalette;
  layout: TemplateLayout;
  typography: { headings: string; body: string };
  sections: string[];
  nav: { label: string; href: string }[];
  settings: Record<string, boolean | number | string>;
  settingFields: TemplateSettingField[];
};

const HEX_RE = /^#[0-9a-f]{6}$/i;
const KEY_RE = /^[a-z][a-zA-Z0-9]{0,40}$/;
const str = (v: unknown, max: number) =>
  typeof v === "string"
    ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max)
    : "";
const hex = (v: unknown, fallback: string) =>
  typeof v === "string" && HEX_RE.test(v.trim())
    ? v.trim().toLowerCase()
    : fallback;

/** Font stacks only: family names, quotes, commas, hyphens. Anything
 *  that could break out of a CSS declaration is dropped. */
function fontStack(v: unknown, fallback: string): string {
  const s = str(v, 160);
  if (!s || !/^[A-Za-z0-9 ,'"-]+$/.test(s)) return fallback;
  return s;
}

function settingLabel(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function validateTemplateDefinition(
  raw: unknown,
  slug: string,
): TemplateDefinition {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ApiError(400, "template.json is not valid");
  }
  const d = raw as Record<string, unknown>;
  if (str(d.slug, 80) !== slug) {
    throw new ApiError(400, "template.json slug does not match product.json");
  }
  const pal = (d.palette && typeof d.palette === "object"
    ? d.palette : {}) as Record<string, unknown>;
  const palette: TemplatePalette = {
    primary: hex(pal.primary, DEFAULT_STYLES.primary),
    accent: hex(pal.accent, DEFAULT_STYLES.accent),
    background: hex(pal.background, "#ffffff"),
    ink: hex(pal.ink, "#0d1b2e"),
    surface: hex(pal.surface, "#ffffff"),
  };

  // Layout arrives as a string ("split") or an object whose variant
  // is named variant/archetype, depending on the package build.
  let layout: TemplateLayout;
  if (typeof d.layout === "string") {
    layout = {
      variant: str(d.layout, 60) || "standard",
      hero: null, navigation: null, radius: null, description: null,
    };
  } else {
    const l = (d.layout && typeof d.layout === "object"
      ? d.layout : {}) as Record<string, unknown>;
    const radius = str(l.radius, 16);
    layout = {
      variant: str(l.variant, 60) || str(l.archetype, 60) || "standard",
      hero: str(l.hero, 60) || null,
      navigation: str(l.navigation, 60) || null,
      radius: /^\d+(?:\.\d+)?(?:px|rem|em)$/.test(radius) ? radius : null,
      description: str(l.description, 300) || null,
    };
  }
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(layout.variant)) layout.variant = "standard";

  const type = (d.typography && typeof d.typography === "object"
    ? d.typography : {}) as Record<string, unknown>;
  const typography = {
    headings: fontStack(type.headings, "Poppins,system-ui,sans-serif"),
    body: fontStack(type.body, "'Segoe UI',system-ui,sans-serif"),
  };

  const sections = (Array.isArray(d.sections) ? d.sections : [])
    .map((s) => str(s, 60)).filter(Boolean).slice(0, 20);

  const navRaw = Array.isArray(d.nav) ? d.nav
    : Array.isArray(d.navigation) ? d.navigation : [];
  const nav = navRaw.slice(0, 12).flatMap((item) => {
    const o = (item || {}) as Record<string, unknown>;
    const label = str(o.label, 60);
    const href = str(o.href, 200);
    if (!label || !href) return [];
    // Package navigation points at TownHall pages (index.html …) or
    // an https URL; anything else is dropped, never rendered raw.
    if (!/^[a-z0-9][a-z0-9._/-]*\.html(?:[?#][^\s"'<>]*)?$/i.test(href) &&
        !/^https:\/\/[^\s"'<>]+$/i.test(href)) return [];
    return [{ label, href }];
  });

  // Content settings: scalar defaults only (bool/number/string),
  // which is also what derives the View Settings form fields.
  const settingsRaw = (d.settings && typeof d.settings === "object" &&
    !Array.isArray(d.settings) ? d.settings : {}) as Record<string, unknown>;
  const settings: TemplateDefinition["settings"] = {};
  const settingFields: TemplateSettingField[] = [];
  for (const [key, value] of Object.entries(settingsRaw).slice(0, 24)) {
    if (!KEY_RE.test(key)) continue;
    if (typeof value === "boolean") {
      settings[key] = value;
      settingFields.push({ key, label: settingLabel(key), type: "checkbox", default: value });
    } else if (typeof value === "number" && Number.isFinite(value)) {
      settings[key] = value;
      settingFields.push({ key, label: settingLabel(key), type: "number", default: value });
    } else if (typeof value === "string") {
      const clean = str(value, 200);
      const isColor = HEX_RE.test(clean);
      settings[key] = isColor ? clean.toLowerCase() : clean;
      settingFields.push({
        key, label: settingLabel(key),
        type: isColor ? "color" : "text",
        default: settings[key],
      });
    }
  }

  return {
    slug,
    name: str(d.name, 120) || slug,
    category: str(d.category, 80) || str(d.vertical, 80),
    palette, layout, typography, sections, nav, settings, settingFields,
  };
}

export function defaultTemplateSettings(
  def: TemplateDefinition,
): Record<string, boolean | number | string> {
  return { ...def.settings };
}

/** Validate saved values against the definition's declared fields. */
export function validateTemplateSettings(
  def: TemplateDefinition,
  input: unknown,
): Record<string, boolean | number | string> {
  const src = (input && typeof input === "object" && !Array.isArray(input)
    ? input : {}) as Record<string, unknown>;
  const allowed = new Set(def.settingFields.map((f) => f.key));
  for (const key of Object.keys(src)) {
    if (!allowed.has(key)) throw new ApiError(400, `Unknown setting: ${key}`);
  }
  const out: Record<string, boolean | number | string> = {};
  for (const field of def.settingFields) {
    const raw = src[field.key];
    if (raw === undefined) { out[field.key] = field.default; continue; }
    if (field.type === "checkbox") {
      out[field.key] = raw === true || raw === "true" || raw === "on";
    } else if (field.type === "number") {
      const n = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(n)) {
        throw new ApiError(400, `${field.label} must be a number`);
      }
      // Per-page counts stay sane; other numbers keep their value.
      out[field.key] = /perpage$/i.test(field.key)
        ? Math.min(50, Math.max(1, Math.round(n)))
        : Math.round(n * 100) / 100;
    } else if (field.type === "color") {
      const s = typeof raw === "string" ? raw.trim() : "";
      if (!HEX_RE.test(s)) {
        throw new ApiError(400, `${field.label} must be a colour like #14532d`);
      }
      out[field.key] = s.toLowerCase();
    } else {
      out[field.key] = str(raw, 200);
    }
  }
  return out;
}

/** Effective palette: saved primary/accent colour settings win over
 *  the package palette (builds that declare them as settings). */
export function effectiveTemplatePalette(
  def: TemplateDefinition,
  settings: Record<string, unknown>,
): TemplatePalette {
  return {
    ...def.palette,
    primary: hex(settings.primaryColor, def.palette.primary),
    accent: hex(settings.accentColor, def.palette.accent),
  };
}

function settingOn(
  settings: Record<string, unknown>,
  ...keys: string[]
): boolean | null {
  for (const key of keys) {
    if (typeof settings[key] === "boolean") return settings[key] as boolean;
  }
  return null;
}

/**
 * CSS for the active template. Palette recolouring reuses the
 * Admin > Styles derivation (styleCss) so every brand utility —
 * variable-based and hard-coded hex — follows the template, then
 * template-only rules layer background/ink/surface, typography,
 * layout radius/dark navigation and content toggles on top.
 * Injected after the Styles pass, so the active template's palette
 * is the one in force; deactivate to return to Styles colours.
 */
export function templateCss(
  def: TemplateDefinition,
  settings: Record<string, unknown>,
): string {
  const palette = effectiveTemplatePalette(def, settings);
  const asStyles: StyleSettings = {
    ...DEFAULT_STYLES,
    preset: "custom",
    primary: palette.primary,
    accent: palette.accent,
    coloursExplicit: true,
  };
  const rules: string[] = [
    styleCss(asStyles),
    `:root:root{--th-template-primary:${palette.primary};--th-template-accent:${palette.accent};` +
      `--th-template-background:${palette.background};--th-template-ink:${palette.ink};` +
      `--th-template-surface:${palette.surface}` +
      (def.layout.radius ? `;--th-template-radius:${def.layout.radius}` : "") + `}`,
    `:root:root body{background-color:${palette.background} !important;color:${palette.ink}}`,
    `:root:root body{font-family:${def.typography.body}}`,
    `:root:root h1,:root:root h2,:root:root h3,:root:root h4{font-family:${def.typography.headings}}`,
  ];
  if (def.layout.radius) {
    rules.push(
      `:root:root .rounded-lg,:root:root .rounded-xl,:root:root .rounded-2xl` +
      `{border-radius:${def.layout.radius} !important}`,
    );
  }
  if ((def.layout.navigation || "").toLowerCase() === "dark") {
    rules.push(
      `:root:root .site-header{background-color:${palette.ink} !important}`,
      `:root:root .site-header .nav-link{color:#ffffff !important}`,
    );
  }
  if (settingOn(settings, "enableNewsletter", "newsletterEnabled") === false) {
    rules.push(
      `:root:root [data-newsletter-block],:root:root .th-newsletter-section` +
      `{display:none !important}`,
    );
  }
  if (settingOn(settings, "showStats") === false) {
    rules.push(
      `:root:root [data-stats],:root:root [data-stat-band],:root:root .stats-band` +
      `{display:none !important}`,
    );
  }
  if (settingOn(settings, "showMemberSpotlights") === false) {
    rules.push(
      `:root:root [data-member-spotlights],:root:root .member-spotlights` +
      `{display:none !important}`,
    );
  }
  return rules.join("\n");
}

const DEFAULT_TAGLINE = "Your Voice, Your Vote — Shape It Together.";
const LEGACY_TAGLINE = "Your Voice, Your Vote — Shape TownHall Together.";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Apply the active template to a public page's HTML. Callers must
 * never pass admin surfaces (permanent blue panel). Content
 * settings with a public surface: siteName replaces TownHall in
 * the title, tagline replaces the shipped default tagline; the
 * rest are CSS toggles above + window.__TH__.template (route).
 */
export function applyTemplateToHtml(
  html: string,
  def: TemplateDefinition,
  settings: Record<string, unknown>,
): string {
  let out = html.replace(
    /<html\b([^>]*)>/i,
    `<html$1 data-marketplace-template="${def.slug}" ` +
      `data-template-layout="${def.layout.variant}">`,
  );
  const siteName = str(settings.siteName, 120);
  if (siteName && siteName !== "TownHall") {
    out = out.replace(/<title>([^<]*)<\/title>/i,
      (_m, inner: string) =>
        `<title>${inner.replace(/TownHall/g, () => escapeHtml(siteName))}</title>`);
  }
  const tagline = str(settings.tagline, 200);
  if (tagline && tagline !== DEFAULT_TAGLINE && tagline !== LEGACY_TAGLINE) {
    for (const shipped of [DEFAULT_TAGLINE, LEGACY_TAGLINE]) {
      out = out.split(shipped).join(escapeHtml(tagline));
      out = out.split(shipped.replace("—", "&mdash;"))
        .join(escapeHtml(tagline));
    }
  }
  const style =
    `<style id="th-marketplace-template">\n${templateCss(def, settings)}\n</style>`;
  out = /<\/head>/i.test(out)
    ? out.replace(/<\/head>/i, () => `${style}</head>`)
    : style + out;
  return out;
}

export type ActiveTemplate = {
  id: number;
  slug: string;
  name: string;
  definition: TemplateDefinition;
  settings: Record<string, boolean | number | string>;
};

/**
 * The one ACTIVE template (latest activation wins if legacy data
 * has several), with saved settings merged over package defaults.
 * Null when none is active or the package predates template.json.
 */
export async function getActiveTemplate(): Promise<ActiveTemplate | null> {
  const { prisma } = await import("./prisma");
  const db = prisma as never as {
    installedProduct: {
      findFirst: (a: unknown) => Promise<Record<string, unknown> | null>;
    };
    pluginSetting: {
      findUnique: (a: unknown) => Promise<{ values: unknown } | null>;
    };
  };
  const row = await db.installedProduct.findFirst({
    where: { kind: "TEMPLATE", status: "ACTIVE" },
    orderBy: [{ activatedAt: "desc" }, { id: "desc" }],
  }).catch(() => null);
  if (!row) return null;
  const manifest = (row.manifest || {}) as Record<string, unknown>;
  const rawDef = manifest.templateDefinition as TemplateDefinition | null;
  if (!rawDef) return null;
  let definition: TemplateDefinition;
  try {
    // Re-validate the stored definition: it was validated at upload,
    // but a hand-edited row must never inject CSS into public pages.
    definition = validateTemplateDefinition(
      {
        ...rawDef,
        settings: rawDef.settings,
        nav: rawDef.nav,
        layout: rawDef.layout,
      },
      String(row.slug),
    );
  } catch {
    return null;
  }
  const saved = await db.pluginSetting.findUnique({
    where: { installedProductId: row.id },
  }).catch(() => null);
  const savedValues = (saved?.values && typeof saved.values === "object"
    ? saved.values : {}) as Record<string, unknown>;
  let settings: Record<string, boolean | number | string>;
  try {
    settings = validateTemplateSettings(definition, {
      ...defaultTemplateSettings(definition),
      ...Object.fromEntries(
        Object.entries(savedValues).filter(([k]) =>
          definition.settingFields.some((f) => f.key === k)),
      ),
    });
  } catch {
    settings = defaultTemplateSettings(definition);
  }
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    definition,
    settings,
  };
}
