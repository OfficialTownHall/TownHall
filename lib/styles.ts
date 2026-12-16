import { prisma } from "./prisma";
import { withBasePath } from "@/lib/base-path";

/**
 * Admin Styles (Admin > Settings > Styles): site logos + colour scheme.
 *
 * Persisted as one JSON row in the existing SiteSetting table
 * (key "style_settings") — no schema change / migration needed.
 * The generic /api/admin/settings endpoint refuses style_* keys so this
 * can only be changed through the validated /api/admin/styles routes.
 *
 * Application: app/[...slug]/route.ts injects, server-side on every
 * template page (public + admin), a <style id="th-styles"> overriding the
 * Tailwind theme variables (--color-brand, --color-accent, … — compiled
 * utilities reference the variables, so they recolour) plus overrides for
 * the templates' hard-coded brand hex utilities (bg-[#155282] etc.) and
 * the few hard-coded rules in the public stylesheet. A custom primary
 * logo URL replaces the header/admin logo <img> sources in the same
 * pass; the footer logo <img> sources use the separate footer logo URL
 * when one is set and fall back to the primary logo otherwise.
 * When settings are the defaults, nothing is injected and pages are
 * byte-identical to the original templates.
 */

export const STYLE_SETTING_KEY = "style_settings";
export const DEFAULT_LOGO_URL = "/images/uploaded/logo.svg";
export const DEFAULT_FOOTER_LOGO_URL =
  "/images/uploaded/Header-Footer/logo-footer.svg";

export type StylePreset = {
  id: string;
  name: string;
  primary: string;
  accent: string;
};

export const STYLE_PRESETS: StylePreset[] = [
  { id: "townhall-blue", name: "TownHall Blue (default)", primary: "#2e7cc0", accent: "#f59e0b" },
  { id: "emerald", name: "Emerald", primary: "#0f766e", accent: "#f59e0b" },
  { id: "royal-purple", name: "Royal Purple", primary: "#6d28d9", accent: "#f59e0b" },
  { id: "crimson", name: "Crimson", primary: "#b91c1c", accent: "#f59e0b" },
  { id: "forest", name: "Forest", primary: "#15803d", accent: "#eab308" },
  { id: "slate-orange", name: "Slate & Orange", primary: "#334155", accent: "#f97316" },
];

export type SiteFont = {
  id: string;
  name: string;
  family: string;
  weights: string;
  generic: "sans-serif" | "serif";
};

/** Site-wide font choices. Poppins is the template default already
 *  loaded by every page; another choice loads that family from Google
 *  Fonts and points --font-sans at it. */
export const SITE_FONTS: SiteFont[] = [
  { id: "poppins", name: "Poppins (default)", family: "Poppins", weights: "400;500;600;700;800", generic: "sans-serif" },
  { id: "inter", name: "Inter", family: "Inter", weights: "400;500;600;700;800", generic: "sans-serif" },
  { id: "roboto", name: "Roboto", family: "Roboto", weights: "400;500;700;900", generic: "sans-serif" },
  { id: "open-sans", name: "Open Sans", family: "Open Sans", weights: "400;600;700;800", generic: "sans-serif" },
  { id: "lato", name: "Lato", family: "Lato", weights: "400;700;900", generic: "sans-serif" },
  { id: "montserrat", name: "Montserrat", family: "Montserrat", weights: "400;500;600;700;800", generic: "sans-serif" },
  { id: "raleway", name: "Raleway", family: "Raleway", weights: "400;500;600;700;800", generic: "sans-serif" },
  { id: "nunito", name: "Nunito", family: "Nunito", weights: "400;600;700;800", generic: "sans-serif" },
  { id: "work-sans", name: "Work Sans", family: "Work Sans", weights: "400;500;600;700;800", generic: "sans-serif" },
  { id: "dm-sans", name: "DM Sans", family: "DM Sans", weights: "400;500;700", generic: "sans-serif" },
  { id: "source-sans", name: "Source Sans 3", family: "Source Sans 3", weights: "400;600;700;800", generic: "sans-serif" },
  { id: "playfair-display", name: "Playfair Display", family: "Playfair Display", weights: "400;500;600;700;800", generic: "serif" },
  { id: "merriweather", name: "Merriweather", family: "Merriweather", weights: "400;700;900", generic: "serif" },
  { id: "lora", name: "Lora", family: "Lora", weights: "400;500;600;700", generic: "serif" },
];
export const DEFAULT_FONT_ID = "poppins";
export function siteFontById(id: unknown): SiteFont {
  return SITE_FONTS.find((f) => f.id === id) || SITE_FONTS[0];
}
export function fontStack(f: SiteFont): string {
  return `"${f.family}", ` + (f.generic === "serif"
    ? `Georgia, "Times New Roman", serif`
    : `"Segoe UI", system-ui, -apple-system, Arial, sans-serif`);
}
export function fontCssUrl(f: SiteFont): string {
  return "https://fonts.googleapis.com/css2?family=" +
    f.family.replace(/ /g, "+") + ":wght@" + f.weights + "&display=swap";
}

export type StyleSettings = {
  preset: string; // preset id, or "custom"
  primary: string; // #rrggbb
  accent: string; // #rrggbb
  logoUrl: string | null; // primary: /uploads/logo/<file> or null = default
  footerLogoUrl: string | null; // footer-only; null = primary/default logo
  font: string; // SITE_FONTS id; "poppins" = template default
};

export const DEFAULT_STYLES: StyleSettings = {
  preset: "townhall-blue",
  primary: "#2e7cc0",
  accent: "#f59e0b",
  logoUrl: null,
  footerLogoUrl: null,
  font: DEFAULT_FONT_ID,
};

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim());
}
export function normalizeHex(v: string): string {
  return v.trim().toLowerCase();
}
export function isDefaultStyles(s: StyleSettings): boolean {
  return (
    s.primary === DEFAULT_STYLES.primary &&
    s.accent === DEFAULT_STYLES.accent &&
    !s.logoUrl &&
    !s.footerLogoUrl &&
    s.font === DEFAULT_FONT_ID
  );
}

function isUploadedLogoUrl(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^\/uploads\/logo\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) &&
    !v.includes("..")
  );
}

/** Parse/validate an untrusted stored value; falls back to defaults. */
export function sanitizeStyles(raw: unknown): StyleSettings {
  const out: StyleSettings = { ...DEFAULT_STYLES };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  if (isHexColor(r.primary)) out.primary = normalizeHex(r.primary);
  if (isHexColor(r.accent)) out.accent = normalizeHex(r.accent);
  const preset = typeof r.preset === "string" ? r.preset : "";
  const match = STYLE_PRESETS.find((p) => p.id === preset);
  if (match && match.primary === out.primary && match.accent === out.accent) {
    out.preset = match.id;
  } else {
    const byColors = STYLE_PRESETS.find(
      (p) => p.primary === out.primary && p.accent === out.accent,
    );
    out.preset = byColors ? byColors.id : "custom";
  }
  // Older saved settings have no footerLogoUrl — it stays null (footer
  // falls back to the primary logo), so they keep working unchanged.
  if (isUploadedLogoUrl(r.logoUrl)) out.logoUrl = r.logoUrl;
  if (isUploadedLogoUrl(r.footerLogoUrl)) out.footerLogoUrl = r.footerLogoUrl;
  out.font = siteFontById(r.font).id;
  return out;
}

export async function getStyleSettings(): Promise<StyleSettings> {
  const row = await prisma.siteSetting
    .findUnique({ where: { key: STYLE_SETTING_KEY } })
    .catch(() => null);
  if (!row) return { ...DEFAULT_STYLES };
  try {
    return sanitizeStyles(JSON.parse(row.value));
  } catch {
    return { ...DEFAULT_STYLES };
  }
}

export async function saveStyleSettings(s: StyleSettings): Promise<StyleSettings> {
  const clean = sanitizeStyles(s);
  await prisma.siteSetting.upsert({
    where: { key: STYLE_SETTING_KEY },
    create: { key: STYLE_SETTING_KEY, value: JSON.stringify(clean) },
    update: { value: JSON.stringify(clean) },
  });
  return clean;
}

/* ---------------- palette derivation ---------------- */

type Rgb = { r: number; g: number; b: number };
function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex({ r, g, b }: Rgb): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}
/** Mix toward black (amount 0..1). */
function shade(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex({ r: r * (1 - amount), g: g * (1 - amount), b: b * (1 - amount) });
}
/** Mix toward white (amount 0..1). */
function tint(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex({
    r: r + (255 - r) * amount,
    g: g + (255 - g) * amount,
    b: b + (255 - b) * amount,
  });
}

export type StylePalette = {
  brand: string;
  brandDark: string;
  brandDarker: string;
  brandLight: string;
  navy: string;
  accent: string;
  pale: string; // replaces #dbe9f3 tints (hover/border)
  mid: string; // replaces #35648c / #4a86c8
  bright: string; // replaces #1d8bd1
  buttonHover: string;
};

/**
 * Derive the full palette from primary+accent. Ratios reproduce the
 * original design's relationships (brand #2e7cc0 → dark #155282 ≈
 * shade .38, navy #0d1b2e ≈ shade .78, light #6798c5 ≈ tint .35).
 * The default preset returns the exact original hexes.
 */
export function stylePalette(s: StyleSettings): StylePalette {
  if (s.primary === DEFAULT_STYLES.primary && s.accent === DEFAULT_STYLES.accent) {
    return {
      brand: "#2e7cc0", brandDark: "#155282", brandDarker: "#0e3a5c",
      brandLight: "#6798c5", navy: "#0d1b2e", accent: "#f59e0b",
      pale: "#dbe9f3", mid: "#35648c", bright: "#1d8bd1", buttonHover: "#206fa5",
    };
  }
  const p = s.primary;
  return {
    brand: p,
    brandDark: shade(p, 0.38),
    brandDarker: shade(p, 0.55),
    brandLight: tint(p, 0.35),
    navy: shade(p, 0.78),
    accent: s.accent,
    pale: tint(p, 0.86),
    mid: shade(p, 0.18),
    bright: tint(p, 0.12),
    buttonHover: shade(p, 0.22),
  };
}

/**
 * CSS injected into every template page when colours differ from the
 * default. Unlayered author CSS beats Tailwind's layered theme/utilities,
 * so plain :root variables + attribute selectors are enough (no
 * !important). Attribute selectors target the templates' hard-coded
 * arbitrary-value brand utilities by their exact class token.
 */
export function fontCss(s: StyleSettings): string {
  if (s.font === DEFAULT_FONT_ID) return "";
  const stack = fontStack(siteFontById(s.font));
  return `:root{--font-sans:${stack}}body{font-family:var(--font-sans)}`;
}

export function styleCss(s: StyleSettings): string {
  const c = stylePalette(s);
  const tok = (t: string) => `[class~="${t}"]`;
  const rules: string[] = [
    ...(fontCss(s) ? [fontCss(s)] : []),
    `:root{--color-brand:${c.brand};--color-brand-dark:${c.brandDark};` +
      `--color-brand-darker:${c.brandDarker};--color-brand-light:${c.brandLight};` +
      `--color-navy:${c.navy};--color-accent:${c.accent};--color-button-hover:${c.buttonHover}}`,
  ];
  // Hard-coded brand hex utilities used across the templates.
  const hexMap: [string, string][] = [
    ["#155282", c.brandDark],
    ["#2e7cc0", c.brand],
    ["#6798c5", c.brandLight],
    ["#80b0dc", c.brandLight],
    ["#7fb3d9", c.brandLight],
    ["#7fa8cf", c.brandLight],
    ["#35648c", c.mid],
    ["#4a86c8", c.mid],
    ["#1d8bd1", c.bright],
    ["#dbe9f3", c.pale],
  ];
  for (const [hex, value] of hexMap) {
    rules.push(
      `${tok(`bg-[${hex}]`)}{background-color:${value}}`,
      `${tok(`text-[${hex}]`)}{color:${value}}`,
      `${tok(`border-[${hex}]`)},${tok(`border-b-[${hex}]`)}{border-color:${value}}`,
      `${tok(`accent-[${hex}]`)}{accent-color:${value}}`,
      `${tok(`hover:bg-[${hex}]`)}:hover{background-color:${value}}`,
      `${tok(`md:border-[${hex}]`)}{border-color:${value}}`,
      `${tok(`to-[${hex}]`)}{--tw-gradient-to:${value}}`,
      `.peer:checked ~ ${tok(`peer-checked:bg-[${hex}]`)},` +
        `.peer:checked ~ * ${tok(`peer-checked:bg-[${hex}]`)}` +
        `{background-color:${value}}`,
    );
  }
  // Hard-coded rules in the public stylesheet (public/css/input.css).
  rules.push(
    `.topbar-bg,.footer-bg,.hex-bg,.subpage-header-bg{background-color:${c.navy}}`,
    `.dashed-link{color:${c.brand}}.dashed-link:hover{color:${c.brandDark}}`,
    `.wizard-step.active{color:${c.brand};border-left-color:${c.brand}}`,
    `.star-rating .star.lit{color:${c.accent}}`,
    `.star-btn:focus-visible{outline-color:${c.brandDark}}`,
    `.hero-thumb:hover .thumb-frame,.hero-thumb[aria-current="true"] .thumb-frame{border-color:${c.brand}}`,
    // Admin toggle checked track uses --color-brand already; tip buttons
    // hard-code the light brand in admin-input.css.
    `.tip-btn{background-color:${c.brandLight}}.tip-btn:hover{background-color:${c.brand}}`,
  );
  return rules.join("\n");
}

/** Primary (header/admin) logo <img> sources in the templates. */
const LOGO_SRC_RE =
  /src="(?:\.\.\/)?images\/(?:uploaded\/logo\.svg|logo-header\.jpg)"/g;
/** Footer logo <img> sources in the templates. */
const FOOTER_LOGO_SRC_RE =
  /src="(?:\.\.\/)?images\/uploaded\/Header-Footer\/logo-footer\.svg"/g;

/** Apply styles to a template page's HTML (no-op for default styles). */
export function applyStylesToHtml(html: string, s: StyleSettings): string {
  let out = html;
  if (s.logoUrl) {
    out = out.replace(LOGO_SRC_RE, `src="${withBasePath(s.logoUrl)}"`);
  }
  // Footer: its own logo when set, otherwise the primary logo (the
  // pre-footer-logo behaviour for existing saved settings).
  const footerLogoUrl = s.footerLogoUrl || s.logoUrl;
  if (footerLogoUrl) {
    out = out.replace(FOOTER_LOGO_SRC_RE, `src="${withBasePath(footerLogoUrl)}"`);
  }
  const coloursChanged =
    s.primary !== DEFAULT_STYLES.primary || s.accent !== DEFAULT_STYLES.accent;
  if (coloursChanged || s.font !== DEFAULT_FONT_ID) {
    const css = coloursChanged ? styleCss(s) : fontCss(s);
    const fontLink = s.font === DEFAULT_FONT_ID
      ? ""
      : `<link id="th-font-css" rel="stylesheet" href="${fontCssUrl(siteFontById(s.font))}">`;
    const style = `${fontLink}<style id="th-styles">\n${css}\n</style>`;
    out = /<\/head>/i.test(out)
      ? out.replace(/<\/head>/i, `${style}</head>`)
      : style + out;
  }
  return out;
}
