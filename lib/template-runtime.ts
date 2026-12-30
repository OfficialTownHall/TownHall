import { ApiError } from "./api";
import { DEFAULT_STYLES, styleCss, type StyleSettings } from "./styles";
import type { SessionHeaderUser } from "./session-header";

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
 *
 * Information architecture (2026-12-27, Brian: activating a
 * template "still kept the same template as before just changed
 * the styles"): a template package also ships six pages
 * (index/townhall/blog/meetings/forums/projects.html) with their
 * own navigation, hero and section order, plus assets/style.css
 * and its own images. Upload extracts those pages, the stylesheet
 * and the referenced images (lib/marketplace-licensing.ts),
 * sanitizes the HTML server-side (package JS is NEVER extracted
 * or run — script/iframe/object/embed/link/meta/base, on*
 * handlers and javascript: URLs are stripped, form actions are
 * removed) and stores them in the product manifest. When the
 * template is active, the six matching public pages
 * (index/townhall/blog/board-meetings/forum/
 * inverted-project-management-system) serve the template's own
 * document — its IA and its images (data URIs from the package
 * assets, never the default site images) — with the template CSS
 * scoped under .th-template-root. Every other public page keeps
 * the palette pass above; admin surfaces never get either pass.
 * Packages uploaded before this change have no stored pages and
 * keep the palette-only behaviour until re-uploaded.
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

/* ------------------------------------------------------------------ */
/* Template information architecture: package pages + scoped CSS      */
/* ------------------------------------------------------------------ */

export type TemplatePageKey =
  "index" | "townhall" | "blog" | "meetings" | "forums" | "projects";

export const TEMPLATE_PAGE_KEYS: TemplatePageKey[] = [
  "index", "townhall", "blog", "meetings", "forums", "projects",
];

export type TemplatePage = {
  title: string;
  description: string;
  bodyClass: string;
  /** Sanitized body inner HTML; package image srcs stay relative
   *  (assets/hero.jpg) and are swapped for the package data URIs
   *  at render time, so each image is stored once in `assets`. */
  html: string;
};

export type TemplatePages = {
  pages: Partial<Record<TemplatePageKey, TemplatePage>>;
  /** Package stylesheet with referenced images already inlined as
   *  data URIs; scoped under .th-template-root at render time. */
  css: string;
  /** Package-relative image path -> data URI (the template's own
   *  hero/community/detail images, not the default site images). */
  assets: Record<string, string>;
};

/** Public TownHall file -> template package page. Root serves
 *  index.html, so "/" maps to the template index page. */
const TEMPLATE_FILE_PAGE_KEYS: Record<string, TemplatePageKey> = {
  "index.html": "index",
  "townhall.html": "townhall",
  "blog.html": "blog",
  "board-meetings.html": "meetings",
  "forum.html": "forums",
  "inverted-project-management-system.html": "projects",
};

export function templatePageKeyForFile(
  fileName: string,
): TemplatePageKey | null {
  return TEMPLATE_FILE_PAGE_KEYS[fileName.toLowerCase()] ?? null;
}

/** Package page links -> the TownHall routes that serve them. */
const TEMPLATE_LINK_REWRITE: Record<string, string> = {
  "meetings.html": "board-meetings.html",
  "forums.html": "forum.html",
  "projects.html": "inverted-project-management-system.html",
};

const DATA_IMAGE_RE =
  /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;

function decodeAttrEntities(v: string): string {
  return v
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h: string) =>
      String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)))
    .replace(/&#(\d+);/g, (_m, d: string) =>
      String.fromCodePoint(Math.min(parseInt(d, 10), 0x10ffff)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function escapeAttrValue(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Normalize a package-relative asset path, or null when unsafe. */
export function normalizeAssetPath(raw: string): string | null {
  const p = decodeAttrEntities(raw).trim().replace(/^\.\//, "")
    .split(/[?#]/)[0];
  if (!p || p.length > 256 || p.startsWith("/") || p.includes("\\") ||
      /^[a-z][a-z0-9+.-]*:/i.test(p) ||
      p.split("/").some((seg) => seg === ".." || seg === "")) return null;
  return p;
}

function sanitizeTemplateHref(raw: string): string | null {
  const href = decodeAttrEntities(raw)
    .replace(/[\u0000-\u0020\u007f]/g, "");
  if (!href) return null;
  if (href.startsWith("#") || href.startsWith("?")) return href;
  if (/^(?:https?|mailto|tel):/i.test(href)) return href;
  // Relative page link: rewrite package page names to TownHall
  // routes, keep the query/fragment suffix.
  const m = /^(?:\.\/)?([a-z0-9][a-z0-9._/-]*\.html)([?#].*)?$/i.exec(href);
  if (!m || m[1].split("/").includes("..")) return null;
  const base = m[1].split("/").pop()!.toLowerCase();
  return (TEMPLATE_LINK_REWRITE[base] ?? base) + (m[2] ?? "");
}

function sanitizeTemplateSrc(
  raw: string,
  assets: Record<string, string> | undefined,
): string | null {
  const src = decodeAttrEntities(raw).trim();
  if (DATA_IMAGE_RE.test(src)) return src;
  if (/^https:\/\//i.test(src) && !/[\s"'<>]/.test(src)) return src;
  const rel = normalizeAssetPath(src);
  // A package image: keep the relative path in stored HTML; the
  // renderer swaps in the package data URI. Unknown relative
  // images are dropped rather than pointing at site images.
  if (rel && assets && assets[rel]) return rel;
  return null;
}

/**
 * Decode CSS identifier escapes OUTSIDE quoted strings
 * (2026-12-30 audit): `u\72l(https://…)`, `image\-set("https://…")`
 * and `@\66ont-face` are the url()/image-set()/@font-face tokens to
 * a browser, but slip past the literal regexes below. Decoding the
 * escapes that form identifier characters makes those checks see
 * the real token. Escapes of punctuation (`.w-1\/2`, `Segoe\ UI`)
 * and everything inside quoted strings (`content:"\201C"`) are
 * preserved verbatim, so legitimate templates render unchanged.
 */
export function decodeCssEscapesUnquoted(css: string): string {
  let out = "";
  let quote = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      out += c;
      if (c === "\\" && i + 1 < css.length) out += css[++i];
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") { quote = c; out += c; continue; }
    if (c !== "\\" || i + 1 >= css.length) { out += c; continue; }
    const rest = css.slice(i + 1);
    const hex = /^[0-9a-fA-F]{1,6}/.exec(rest);
    if (hex) {
      const cp = parseInt(hex[0], 16);
      let consumed = 1 + hex[0].length;
      // One whitespace terminator after a hex escape is part of it.
      if (css[i + consumed] === "\r" && css[i + consumed + 1] === "\n") consumed += 2;
      else if (/[ \t\n\f\r]/.test(css[i + consumed] ?? "")) consumed += 1;
      const decoded = cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp) : "\uFFFD";
      if (/[A-Za-z0-9_-]/.test(decoded) || cp >= 0x80) {
        out += decoded;
        i += consumed - 1;
      } else {
        // Punctuation escape (e.g. url\28 is one identifier, not a
        // function token): keep it exactly as authored.
        out += css.slice(i, i + consumed);
        i += consumed - 1;
      }
      continue;
    }
    const next = rest[0];
    if (/[A-Za-z0-9_-]/.test(next) || next.charCodeAt(0) >= 0x80) {
      out += next;
      i += 1;
    } else {
      out += c + next;
      i += 1;
    }
  }
  return out;
}

function sanitizeStyleAttr(raw: string): string | null {
  const kept: string[] = [];
  for (const decl of decodeCssEscapesUnquoted(decodeAttrEntities(raw)).split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const value = decl.slice(i + 1).trim();
    if (!/^[a-z][a-z-]*$/.test(prop) || !value) continue;
    if (prop === "position" || prop === "behavior" ||
        /url\s*\(|(?:image-set|cross-fade|element|paint)\s*\(|expression\s*\(|javascript:|[<>{}]|@import/i.test(value)) {
      continue;
    }
    kept.push(`${prop}:${value}`);
  }
  return kept.length ? kept.join(";") : null;
}

const TEMPLATE_ALLOWED_TAGS = new Set([
  "a", "article", "aside", "b", "blockquote", "br", "button",
  "caption", "details", "dialog", "div", "em", "figcaption",
  "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "hr", "i", "img", "input", "label", "li", "main",
  "nav", "ol", "option", "p", "section", "select", "small",
  "span", "strong", "summary", "table", "tbody", "td", "textarea",
  "tfoot", "th", "thead", "time", "tr", "ul",
]);

/** Removed together with everything inside them. Package JS/CSS
 *  and anything that can load or execute foreign content goes. */
const TEMPLATE_DROP_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "link", "meta",
  "base", "title", "head", "noscript", "template", "svg", "math",
  "frame", "frameset", "applet", "canvas", "map", "track",
]);
const TEMPLATE_VOID_TAGS = new Set(["br", "hr", "img", "input"]);

const TEMPLATE_GLOBAL_ATTRS = new Set([
  "class", "id", "title", "lang", "dir", "role", "style", "tabindex",
]);
const TEMPLATE_TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href"]),
  img: new Set(["src", "alt", "width", "height", "loading"]),
  input: new Set(["type", "name", "value", "placeholder", "checked",
    "disabled", "required", "readonly", "maxlength", "min", "max",
    "step", "autocomplete"]),
  button: new Set(["type", "name", "value", "disabled"]),
  select: new Set(["name", "disabled", "required", "multiple"]),
  option: new Set(["value", "selected", "disabled", "label"]),
  textarea: new Set(["name", "rows", "cols", "placeholder",
    "required", "disabled", "readonly", "maxlength"]),
  label: new Set(["for"]),
  td: new Set(["colspan", "rowspan"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  ol: new Set(["start"]),
  li: new Set(["value"]),
  details: new Set(["open"]),
  dialog: new Set(["open"]),
  time: new Set(["datetime"]),
  // form: no action/method — the renderer's own script intercepts
  // submits (demo forms); nothing posts anywhere from a template.
  form: new Set<string>(),
};

function sanitizeTemplateAttrs(
  tag: string,
  rawAttrs: string,
  assets: Record<string, string> | undefined,
): string {
  const allowed = TEMPLATE_TAG_ATTRS[tag];
  const out: string[] = [];
  const seen = new Set<string>();
  const attrRe =
    /([a-zA-Z_:][a-zA-Z0-9_:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const name = m[1].toLowerCase();
    if (seen.has(name) || name.startsWith("on")) continue;
    const isDataOrAria = /^(?:data|aria)-[a-z0-9-]+$/.test(name);
    if (!isDataOrAria && !TEMPLATE_GLOBAL_ATTRS.has(name) &&
        !(allowed && allowed.has(name))) continue;
    seen.add(name);
    let value = decodeAttrEntities(m[2] ?? m[3] ?? m[4] ?? "");
    if (name === "href") {
      const href = sanitizeTemplateHref(value);
      if (!href) continue;
      value = href;
    } else if (name === "src") {
      const src = sanitizeTemplateSrc(value, assets);
      if (!src) continue;
      value = src;
    } else if (name === "style") {
      const style = sanitizeStyleAttr(value);
      if (!style) continue;
      value = style;
    } else if (name === "autocomplete" &&
        /(?:current-password|new-password|one-time-code)/i.test(value)) {
      // Template forms are demo forms on the site's own domain;
      // never let one solicit browser-autofilled credentials.
      continue;
    } else if (name === "type" && tag === "input" &&
        !/^(?:text|email|search|number|tel|url|date|time|checkbox|radio|hidden|submit|button)$/i
          .test(value)) {
      // No password inputs either (see above): the six template
      // pages have no legitimate credential field.
      value = "text";
    } else if (name === "type" && tag === "button" &&
        !/^(?:button|submit|reset)$/i.test(value)) {
      value = "button";
    }
    out.push(value === "" && m[2] === undefined && m[3] === undefined &&
        m[4] === undefined
      ? name
      : `${name}="${escapeAttrValue(value)}"`);
  }
  return out.length ? " " + out.join(" ") : "";
}

/**
 * Sanitize one template package page body. Allowlist tags/attrs;
 * script/iframe/object/embed/link/meta/base and friends are
 * removed with their contents, on* handlers and javascript:/
 * data:text URLs are stripped, form actions are removed, and
 * package page links are rewritten to TownHall routes
 * (meetings.html -> board-meetings.html, forums.html ->
 * forum.html, projects.html ->
 * inverted-project-management-system.html).
 */
export function sanitizeTemplateHtml(
  html: string,
  assets?: Record<string, string>,
): string {
  const tagRe = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let out = "";
  let last = 0;
  let dropTag: string | null = null;
  let dropDepth = 0;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    if (!dropTag) out += html.slice(last, m.index);
    last = tagRe.lastIndex;
    if (m[2] === undefined) continue; // comment / doctype / PI
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    if (dropTag) {
      if (tag === dropTag) {
        if (closing) { if (--dropDepth === 0) dropTag = null; }
        else if (m[4] !== "/") dropDepth++;
      }
      continue;
    }
    if (TEMPLATE_DROP_TAGS.has(tag)) {
      if (!closing && m[4] !== "/" &&
          !["link", "meta", "base", "embed", "track"].includes(tag)) {
        dropTag = tag;
        dropDepth = 1;
      }
      continue;
    }
    if (!TEMPLATE_ALLOWED_TAGS.has(tag)) continue; // unwrap
    if (closing) {
      if (!TEMPLATE_VOID_TAGS.has(tag)) out += `</${tag}>`;
      continue;
    }
    out += `<${tag}${sanitizeTemplateAttrs(tag, m[3] ?? "", assets)}>`;
    if (m[4] === "/" && !TEMPLATE_VOID_TAGS.has(tag)) out += `</${tag}>`;
  }
  if (!dropTag) out += html.slice(last);
  return out.trim();
}

/** Extract title/description/body class + sanitized body from a
 *  full package page document. */
export function extractTemplatePage(
  rawHtml: string,
  assets?: Record<string, string>,
): TemplatePage {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(rawHtml);
  const title = titleMatch
    ? decodeAttrEntities(titleMatch[1].replace(/<[^>]*>/g, ""))
        .replace(/\s+/g, " ").trim().slice(0, 200)
    : "";
  const descMatch =
    /<meta[^>]+name\s*=\s*["']description["'][^>]*>/i.exec(rawHtml);
  const descContent = descMatch
    ? /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(descMatch[0])
    : null;
  const description = descContent
    ? decodeAttrEntities(descContent[1] ?? descContent[2] ?? "")
        .replace(/\s+/g, " ").trim().slice(0, 300)
    : "";
  const bodyMatch = /<body\b([^>]*)>([\s\S]*?)(?:<\/body\s*>|$)/i
    .exec(rawHtml);
  const bodyAttrs = bodyMatch?.[1] ?? "";
  const classMatch = /class\s*=\s*(?:"([^"]*)"|'([^']*)')/i
    .exec(bodyAttrs);
  const bodyClass = (classMatch?.[1] ?? classMatch?.[2] ?? "")
    .split(/\s+/).filter((c) => /^[a-zA-Z0-9_-]+$/.test(c))
    .slice(0, 12).join(" ");
  const body = bodyMatch ? bodyMatch[2] : rawHtml;
  return {
    title, description, bodyClass,
    html: sanitizeTemplateHtml(body, assets),
  };
}

/**
 * image-set()/cross-fade() can load a remote image from a bare
 * string (background:image-set("https://…")) without any url()
 * for the url() pass below to drop, and element()/paint() can
 * reference page content. Keep such a function only when every
 * quoted target inside it is an inlined data:image; otherwise
 * replace the whole function with `none`.
 */
function stripRemoteCssImageFunctions(css: string): string {
  const fnRe = /(?:-webkit-)?(?:image-set|cross-fade|element|paint)\s*\(/gi;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(css)) !== null) {
    let depth = 1;
    let quote = "";
    let i = fnRe.lastIndex;
    for (; i < css.length && depth > 0; i++) {
      const c = css[i];
      if (quote) { if (c === quote && css[i - 1] !== "\\") quote = ""; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
    }
    const inner = css.slice(fnRe.lastIndex, depth === 0 ? i - 1 : i);
    const quoted = [...inner.matchAll(/"([^"]*)"|'([^']*)'/g)]
      .map((q) => q[1] ?? q[2] ?? "");
    const dataOnly = quoted.length > 0 &&
      quoted.every((q) => DATA_IMAGE_RE.test(q.trim())) &&
      !/(?:https?|\/\/)/i.test(inner.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, ""));
    out += css.slice(last, m.index) +
      (dataOnly ? css.slice(m.index, i) : "none");
    last = i;
    fnRe.lastIndex = i;
  }
  return out + css.slice(last);
}

const DATA_FONT_RE =
  /^data:(?:font\/(?:woff2?|ttf|otf|sfnt)|application\/(?:x-font-[a-z0-9-]+|font-[a-z0-9-]+|vnd\.ms-fontobject));base64,[A-Za-z0-9+/=]+$/i;

/** Every src in an @font-face block must be an embedded data:font
 *  or a local() system font (2026-12-30 audit: one data src must
 *  not wave a second remote src through). */
function fontFaceSrcOk(block: string): boolean {
  let sawSrc = false;
  for (const decl of splitTopLevel(block, ";")) {
    const i = decl.indexOf(":");
    if (i < 0 || decl.slice(0, i).trim().toLowerCase() !== "src") continue;
    sawSrc = true;
    for (const item of splitTopLevel(decl.slice(i + 1), ",")) {
      const m = /^\s*(?:url\(\s*"([^"]+)"\s*\)|local\(\s*(?:"[^"]*"|'[^']*'|[A-Za-z0-9 _-]+)\s*\))(?:\s+(?:format|tech)\([^)]*\))*\s*$/i
        .exec(item);
      if (!m || (m[1] !== undefined && !DATA_FONT_RE.test(m[1]))) return false;
    }
  }
  return sawSrc;
}

function stripNonDataFontFaces(css: string): string {
  return css.replace(/@font-face\b[^{]*\{([^{}]*)\}/gi,
    (whole, block: string) => fontFaceSrcOk(block) ? whole : "");
}

/**
 * Strip anything executable/loadable from package CSS and inline
 * referenced package images as data URIs. `resolveAsset` maps a
 * CSS url() target to a data URI (or null to drop it to `none`).
 * External URLs are dropped: template CSS loads nothing remote.
 */
export function sanitizeTemplateCss(
  css: string,
  resolveAsset?: (target: string) => string | null,
): string {
  // The scoped CSS is embedded in a <style> element, whose raw-text
  // content ends at the first "</style" — even inside a CSS string
  // (content:"</style><script>…"). Escape the "<" of any style
  // end-tag (or comment opener) so package CSS can never break
  // out of the style element into markup/script. In a CSS string
  // "\/" still renders as "/", so legitimate content is unchanged.
  let out = css.replace(/<(?=[a-zA-Z/!])/g, "<\\");
  out = out.replace(/\/\*[\s\S]*?\*\//g, "");
  // Identifier escapes must not disguise url()/image-set()/
  // @import/@font-face from the checks below (u\72l(…)). Quoted
  // strings keep their escapes (content:"\201C" still renders).
  out = decodeCssEscapesUnquoted(out);
  out = out.replace(/@import\b[^;{]*(?:;|$)/gi, "");
  out = out.replace(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\)/gi,
    (_whole, dq: string, sq: string, bare: string) => {
      const target = (dq ?? sq ?? bare ?? "").trim();
      if (DATA_IMAGE_RE.test(target) || DATA_FONT_RE.test(target))
        return `url("${target}")`;
      if (target.startsWith("#")) return `url("${target}")`;
      const dataUri = resolveAsset ? resolveAsset(target) : null;
      return dataUri && DATA_IMAGE_RE.test(dataUri)
        ? `url("${dataUri}")` : "none";
    },
  );
  out = out.replace(
    /(?<![a-z-])(?:expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding\s*:)[^;}]*/gi,
    "",
  );
  out = stripRemoteCssImageFunctions(out);
  out = stripNonDataFontFaces(out);
  return out.trim();
}

function splitTopLevel(s: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = ""; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === sep && depth === 0) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(s.slice(start));
  return parts;
}

const TEMPLATE_ROOT = ".th-template-root";

function scopeSelector(selector: string): string {
  const s = selector.trim();
  if (!s) return s;
  // A leading sibling combinator would scope to
  // `.th-template-root ~ .x` — elements OUTSIDE the template
  // (2026-12-30 audit). Drop such selectors; templates style
  // their own subtree, never the host page around it.
  if (/^[+~]/.test(s)) return "";
  if (s === "*") return `${TEMPLATE_ROOT},${TEMPLATE_ROOT} *`;
  const starPseudo = /^\*(::[a-z-]+)$/i.exec(s);
  if (starPseudo) {
    return `${TEMPLATE_ROOT}${starPseudo[1]},` +
      `${TEMPLATE_ROOT} *${starPseudo[1]}`;
  }
  // html/body/:root compounds become the template root itself
  // (the root div carries the package body classes, so
  // body.arch-glass-pill -> .th-template-root.arch-glass-pill and
  // :root{--p:…} defines the variables on the root).
  const lead =
    /^(?:html|body|:root)((?:[.#][a-zA-Z0-9_-]+|\[[^\]]+\]|::?[a-zA-Z-]+(?:\([^)]*\))?)*)([\s\S]*)$/
      .exec(s);
  if (lead) {
    const rest = lead[2];
    // body ~ .x / :root + .x map to `.th-template-root ~ .x`,
    // escaping the template subtree into the host page. Drop.
    if (/^\s*[+~]/.test(rest)) return "";
    const restTrimmed = rest.replace(/^\s*[>+~]\s*/, "").trim();
    if (restTrimmed && /^(?:html|body|:root)\b/.test(restTrimmed)) {
      return scopeSelector(restTrimmed); // html body .x -> root .x
    }
    return TEMPLATE_ROOT + lead[1] + rest;
  }
  return `${TEMPLATE_ROOT} ${s}`;
}

function scopeCssBlock(
  css: string,
  keyframes: Map<string, string>,
): string {
  const rules: string[] = [];
  let i = 0;
  while (i < css.length) {
    // Prelude: up to the next top-level { or ;
    let depth = 0;
    let quote = "";
    let j = i;
    for (; j < css.length; j++) {
      const c = css[j];
      if (quote) { if (c === quote) quote = ""; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      else if (depth === 0 && (c === "{" || c === ";")) break;
    }
    const prelude = css.slice(i, j).trim();
    if (j >= css.length) break;
    if (css[j] === ";") { i = j + 1; continue; } // @import/@charset…
    // Block: matching close brace.
    let braceDepth = 0;
    quote = "";
    let k = j;
    for (; k < css.length; k++) {
      const c = css[k];
      if (quote) { if (c === quote) quote = ""; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === "{") braceDepth++;
      else if (c === "}" && --braceDepth === 0) break;
    }
    const block = css.slice(j + 1, k);
    i = k + 1;
    if (!prelude) continue;
    const at = /^@([a-z-]+)\b/i.exec(prelude);
    if (at) {
      const name = at[1].toLowerCase();
      if (["media", "supports", "container", "layer"].includes(name)) {
        const inner = scopeCssBlock(block, keyframes);
        if (inner) rules.push(`${prelude}{${inner}}`);
      } else if (name.endsWith("keyframes")) {
        const kfName = prelude.slice(at[0].length).trim();
        const renamed = keyframes.get(kfName) ?? kfName;
        rules.push(`@${name} ${renamed}{${block.trim()}}`);
      } else if (name === "font-face" && fontFaceSrcOk(block)) {
        rules.push(`${prelude}{${block.trim()}}`);
      }
      continue; // every other at-rule is dropped
    }
    const selectors = splitTopLevel(prelude, ",")
      .map(scopeSelector).filter(Boolean).join(",");
    if (!selectors) continue;
    let declarations = block.trim();
    for (const [from, to] of keyframes) {
      declarations = declarations.replace(
        new RegExp(`\\b${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"),
        to,
      );
    }
    if (declarations) rules.push(`${selectors}{${declarations}}`);
  }
  return rules.join("\n");
}

/**
 * Scope package CSS under .th-template-root: every selector is
 * prefixed (including inside @media/@supports), html/body/:root
 * become the root, @keyframes are renamed so they cannot collide
 * with site animations, and @import/external loads are dropped.
 */
export function scopeTemplateCss(css: string): string {
  const clean = sanitizeTemplateCss(css);
  const keyframes = new Map<string, string>();
  for (const m of clean.matchAll(/@(?:-[a-z]+-)?keyframes\s+([a-zA-Z0-9_-]+)/gi)) {
    if (!keyframes.has(m[1])) keyframes.set(m[1], `th-tpl-${m[1]}`);
  }
  return scopeCssBlock(clean, keyframes);
}

const MAX_TEMPLATE_PAGE_CHARS = 512 * 1024;
const MAX_TEMPLATE_CSS_CHARS = 2 * 1024 * 1024;
const MAX_TEMPLATE_ASSETS_CHARS = 8 * 1024 * 1024;

/**
 * Validate template pages read back from the stored manifest:
 * re-sanitize every page and the CSS (a hand-edited row must
 * never inject script into public pages), enforce size caps.
 * Null when nothing usable is stored — the caller then falls
 * back to the palette-only pass.
 */
export function validateTemplatePages(raw: unknown): TemplatePages | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const assets: Record<string, string> = {};
  let assetChars = 0;
  if (r.assets && typeof r.assets === "object" && !Array.isArray(r.assets)) {
    for (const [key, value] of Object.entries(
      r.assets as Record<string, unknown>).slice(0, 32)) {
      const rel = normalizeAssetPath(key);
      if (!rel || typeof value !== "string" ||
          !DATA_IMAGE_RE.test(value)) continue;
      assetChars += value.length;
      if (assetChars > MAX_TEMPLATE_ASSETS_CHARS) break;
      assets[rel] = value;
    }
  }
  const pages: TemplatePages["pages"] = {};
  if (r.pages && typeof r.pages === "object" && !Array.isArray(r.pages)) {
    for (const key of TEMPLATE_PAGE_KEYS) {
      const p = (r.pages as Record<string, unknown>)[key];
      if (!p || typeof p !== "object" || Array.isArray(p)) continue;
      const page = p as Record<string, unknown>;
      if (typeof page.html !== "string" ||
          page.html.length > MAX_TEMPLATE_PAGE_CHARS) continue;
      pages[key] = {
        title: str(page.title, 200),
        description: str(page.description, 300),
        bodyClass: (typeof page.bodyClass === "string"
          ? page.bodyClass : "")
          .split(/\s+/).filter((c) => /^[a-zA-Z0-9_-]+$/.test(c))
          .slice(0, 12).join(" "),
        html: sanitizeTemplateHtml(page.html, assets),
      };
    }
  }
  if (!Object.keys(pages).length) return null;
  const css = typeof r.css === "string" &&
      r.css.length <= MAX_TEMPLATE_CSS_CHARS
    ? sanitizeTemplateCss(r.css) : "";
  return { pages, css, assets };
}

const DEFAULT_TAGLINE = "Your Voice, Your Vote — Shape It Together.";
const LEGACY_TAGLINE = "Your Voice, Your Vote — Shape TownHall Together.";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Session-aware account items inside the template's own
 *  navigation (package navs ship without them; Brian 2026-12-27):
 *  signed out gets Join Now / Login and no My Profile or user
 *  dropdown; signed in gets My Profile plus the user photo
 *  dropdown and no Join Now / Login. Relative hrefs: mapped
 *  pages are all root-level, so they stay correct under a base
 *  path too. `user` undefined keeps the signed-out items
 *  (callers that do not know the session). */
function injectTemplateAuthLinks(
  bodyHtml: string,
  user?: SessionHeaderUser | null,
): string {
  let links: string;
  if (user) {
    const firstName = user.name.trim().split(/\s+/)[0] || "Member";
    const avatar = user.avatarSrc &&
        /^(?:\/|https:\/\/|data:image\/|images\/)[^\s"'<>]+$/
          .test(user.avatarSrc)
      ? user.avatarSrc : "images/avatar-default.svg";
    links =
      `<li class="th-template-auth"><a href="member-profile.html">My Profile</a></li>` +
      `<li class="th-template-auth th-template-user-menu">` +
      `<button type="button" class="th-template-user-btn" ` +
      `aria-haspopup="true" aria-expanded="false" ` +
      `aria-label="Account menu for ${escapeAttrValue(user.name)}">` +
      `<img src="${escapeAttrValue(avatar)}" alt="" ` +
      `class="th-template-user-photo">` +
      `User ${escapeHtml(firstName)} <span aria-hidden="true">\u25bc</span></button>` +
      `<div class="th-template-user-dropdown" hidden>` +
      `<a href="member-profile.html">My Profile</a>` +
      `<a href="my-tickets.html">My Tickets</a>` +
      `<a href="notifications.html">Notifications</a>` +
      `<a href="vote-history.html">Vote History</a>` +
      `<a href="account-settings.html">Account Settings</a>` +
      `<a href="login.html" data-th-logout>Log Out</a>` +
      `</div></li>`;
  } else {
    links =
      `<li class="th-template-auth"><a href="register.html">Join Now</a></li>` +
      `<li class="th-template-auth"><a href="login.html">Login</a></li>`;
  }
  const navAt = bodyHtml.search(/<nav\b/i);
  if (navAt >= 0) {
    const ulClose = bodyHtml.indexOf("</ul>", navAt);
    if (ulClose >= 0) {
      return bodyHtml.slice(0, ulClose) + links +
        bodyHtml.slice(ulClose);
    }
    const navClose = bodyHtml.indexOf("</nav>", navAt);
    if (navClose >= 0) {
      return bodyHtml.slice(0, navClose) +
        `<ul>${links}</ul>` + bodyHtml.slice(navClose);
    }
  }
  return `<div class="th-template-authbar"><ul>${links}</ul></div>` +
    bodyHtml;
}

/**
 * Our own small interaction script for template pages (package
 * JS is never run): burger nav toggle, tabs, accordions, demo
 * forms (intercepted, nothing posts), and list filters.
 */
const TEMPLATE_IA_SCRIPT = `<script id="th-template-ia-script">(function(){
var root=document.querySelector(".th-template-root");if(!root)return;
var burger=root.querySelector(".burger"),nav=root.querySelector("nav.main")||root.querySelector("nav");
if(burger&&nav){burger.addEventListener("click",function(){
var open=nav.classList.toggle("open");
burger.setAttribute("aria-expanded",open?"true":"false");});}
root.querySelectorAll(".tabs").forEach(function(tabs){
var btns=tabs.querySelectorAll("button[data-pane]");
btns.forEach(function(btn){btn.addEventListener("click",function(){
btns.forEach(function(x){x.setAttribute("aria-selected","false");});
btn.setAttribute("aria-selected","true");
root.querySelectorAll(".tabpane").forEach(function(p){
p.hidden=p.id!==btn.getAttribute("data-pane");});});});});
root.querySelectorAll(".acc-item>button").forEach(function(btn){
btn.addEventListener("click",function(){
var body=btn.nextElementSibling;if(!body)return;
var open=body.hidden;body.hidden=!open;
btn.setAttribute("aria-expanded",open?"true":"false");});});
root.querySelectorAll("form").forEach(function(form){
form.addEventListener("submit",function(e){e.preventDefault();
var msg=form.getAttribute("data-demo");if(!msg)return;
var el=form.querySelector(".msg");
if(!el){el=document.createElement("p");el.className="msg";
form.appendChild(el);}
el.textContent=msg;form.reset();});});
root.querySelectorAll("[data-filter-for]").forEach(function(inp){
inp.addEventListener("input",function(){
var q=inp.value.toLowerCase();
root.querySelectorAll(inp.getAttribute("data-filter-for"))
.forEach(function(el){
el.style.display=el.textContent.toLowerCase().indexOf(q)>=0?"":"none";});});});
var userBtn=root.querySelector(".th-template-user-btn");
var userMenu=root.querySelector(".th-template-user-dropdown");
if(userBtn&&userMenu){
userBtn.addEventListener("click",function(e){e.stopPropagation();
var open=userMenu.hidden;userMenu.hidden=!open;
userBtn.setAttribute("aria-expanded",open?"true":"false");});
document.addEventListener("click",function(e){
if(!userMenu.hidden&&!e.target.closest(".th-template-user-menu")){
userMenu.hidden=true;userBtn.setAttribute("aria-expanded","false");}});}
var logout=root.querySelector("[data-th-logout]");
if(logout){logout.addEventListener("click",function(e){
e.preventDefault();
fetch("api/auth/logout",{method:"POST"}).catch(function(){})
.then(function(){window.location.href="login.html";});});}
root.querySelectorAll("[data-cat-filter]").forEach(function(sel){
sel.addEventListener("change",function(){
root.querySelectorAll(sel.getAttribute("data-cat-filter"))
.forEach(function(el){
el.style.display=!sel.value||el.getAttribute("data-cat")===sel.value?"":"none";});});});
})();</script>`;

/**
 * Render the template's own page document: its navigation, hero
 * and section order (information architecture), its images as
 * package data URIs, and its stylesheet scoped under
 * .th-template-root. The original TownHall page is not in the
 * output at all.
 */
function renderTemplatePage(
  def: TemplateDefinition,
  settings: Record<string, unknown>,
  pageKey: TemplatePageKey,
  templatePages: TemplatePages,
  user?: SessionHeaderUser | null,
): string {
  const page = templatePages.pages[pageKey]!;
  // Swap stored relative package image paths for the package
  // data URIs — the template's correct images, never the
  // existing TownHall site images.
  let body = page.html.replace(
    /(<img\b[^>]*\bsrc=")([^"]+)(")/gi,
    (whole, pre: string, src: string, post: string) => {
      const rel = normalizeAssetPath(src);
      const dataUri = rel ? templatePages.assets[rel] : undefined;
      return dataUri ? pre + dataUri + post : whole;
    },
  );
  body = injectTemplateAuthLinks(body, user);
  const siteName = str(settings.siteName, 120);
  let title = page.title
    .replace(/\s*[—–-]\s*(?:index|townhall|blog|meetings|forums|projects)\.html/i, "")
    .replace(/\s*\|\s*TownHall Template\s*$/i, "")
    .trim() || def.name;
  if (siteName && siteName !== "TownHall" && def.name &&
      title.includes(def.name)) {
    title = title.split(def.name).join(siteName);
  }
  const bodyClass = page.bodyClass ? ` ${escapeAttrValue(page.bodyClass)}` : "";
  const css = [
    "html,body{margin:0;padding:0}",
    `${TEMPLATE_ROOT}{min-height:100vh}`,
    // Package reveal-on-scroll starts hidden and is revealed by
    // package JS, which never runs here — never leave IA content
    // invisible.
    `${TEMPLATE_ROOT} [data-reveal]{opacity:1 !important;transform:none !important}`,
    // Session user dropdown in the template nav (signed in only).
    ...(user ? [
    `${TEMPLATE_ROOT} .th-template-user-menu{position:relative}`,
    `${TEMPLATE_ROOT} .th-template-user-btn{display:inline-flex;align-items:center;gap:8px;background:transparent;border:0;color:inherit;font:inherit;font-weight:600;cursor:pointer;padding:8px 13px}`,
    `${TEMPLATE_ROOT} .th-template-user-photo{width:36px;height:36px;border-radius:50%;object-fit:cover;display:inline-block}`,
    `${TEMPLATE_ROOT} .th-template-user-dropdown{position:absolute;right:0;top:calc(100% + 8px);z-index:80;min-width:200px;background:#fff;color:#0d1b2e;border-radius:12px;box-shadow:0 18px 44px rgba(0,0,0,.25);padding:8px 0}`,
    `${TEMPLATE_ROOT} .th-template-user-dropdown[hidden]{display:none}`,
    `${TEMPLATE_ROOT} .th-template-user-dropdown a{display:block;padding:9px 16px;color:#0d1b2e;text-decoration:none;font-weight:500}`,
    `${TEMPLATE_ROOT} .th-template-user-dropdown a:hover{background:#eef4fa}`,
    ] : []),
    scopeTemplateCss(templatePages.css),
  ].join("\n");
  return "<!DOCTYPE html>\n" +
    `<html lang="en" data-marketplace-template="${escapeAttrValue(def.slug)}" ` +
    `data-template-layout="${escapeAttrValue(def.layout.variant)}" ` +
    `data-template-page="${pageKey}">\n<head>\n` +
    `<meta charset="utf-8">\n` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
    `<title>${escapeHtml(title)}</title>\n` +
    (page.description
      ? `<meta name="description" content="${escapeAttrValue(page.description)}">\n`
      : "") +
    `<link rel="icon" href="images/favicon.svg" type="image/svg+xml">\n` +
    `<style id="th-marketplace-template">\n${css}\n</style>\n</head>\n` +
    `<body class="th-template-page${bodyClass}">\n` +
    `<div class="th-template-root${bodyClass}" ` +
    `data-marketplace-template="${escapeAttrValue(def.slug)}">\n` +
    `${body}\n</div>\n${TEMPLATE_IA_SCRIPT}\n</body>\n</html>`;
}

/**
 * Apply the active template to a public page's HTML. Callers must
 * never pass admin surfaces (permanent blue panel). When
 * `pageKey` maps to a stored template page, the template's own
 * document (IA + images + scoped CSS) is returned; otherwise
 * the palette/layout/typography pass restyles the TownHall page.
 * Content settings with a public surface: siteName replaces
 * TownHall in the title, tagline replaces the shipped default
 * tagline; the rest are CSS toggles above +
 * window.__TH__.template (route).
 */
export function applyTemplateToHtml(
  html: string,
  def: TemplateDefinition,
  settings: Record<string, unknown>,
  pageKey?: TemplatePageKey | null,
  templatePages?: TemplatePages | null,
  user?: SessionHeaderUser | null,
): string {
  if (pageKey && templatePages?.pages[pageKey]) {
    return renderTemplatePage(def, settings, pageKey, templatePages, user);
  }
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
  /** Stored package pages/CSS/images for the IA pass, or null
   *  for packages uploaded before page extraction existed
   *  (palette-only until re-uploaded). */
  pages: TemplatePages | null;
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
    // Re-sanitized on read like the definition above.
    pages: validateTemplatePages(manifest.templatePages),
  };
}
