import { prisma } from "./prisma";
import { withBasePath } from "@/lib/base-path";

/**
 * Admin Template > Logo / Styles: site logos + colour scheme + font.
 *
 * Persisted as one JSON row in the existing SiteSetting table
 * (key "style_settings") — no schema change / migration needed.
 * The generic /api/admin/settings endpoint refuses style_* keys so this
 * can only be changed through the validated /api/admin/styles routes.
 *
 * Application: app/[...slug]/route.ts injects, server-side on every
 * public template page (never admin — the panel is permanent blue),
 * a <style id="th-styles"> overriding the
 * Tailwind theme variables (--color-brand, --color-accent, … — compiled
 * utilities reference the variables, so they recolour) plus overrides for
 * the templates' hard-coded brand hex utilities (bg-[#155282] etc.) and
 * the few hard-coded rules in the public stylesheet. A custom primary
 * logo URL replaces the header/admin logo <img> sources in the same
 * pass; the footer logo <img> sources use the separate footer logo URL
 * when one is set and fall back to the primary logo otherwise.
 * The default logos are the promotional townhall.software logos
 * (/images/app-logo.svg + /images/app-logo-footer.svg, byte-identical
 * to the promo site's assets) in BOTH vertical themes — theme
 * switching never swaps the logo. A Logo upload overrides the
 * public header/footer only; the admin panel logo is permanently
 * the promo logo (dedicated /images/admin-logo.svg, byte-identical
 * to townhall.software's assets/app-logo.svg) (the template route never applies styles/civil
 * branding to admin pages, and admin-wiring.js never rewrites the
 * sidebar logo).
 * When settings are the defaults, nothing is injected and pages are
 * byte-identical to the original templates.
 */

export const STYLE_SETTING_KEY = "style_settings";
export const DEFAULT_LOGO_URL = "/images/app-logo.svg";
export const DEFAULT_FOOTER_LOGO_URL = "/images/app-logo-footer.svg";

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
  { id: "civil-government", name: "Civil & Local Government", primary: "#1b5e43", accent: "#b9975b" },
  { id: "non-profit", name: "Non-Profit", primary: "#665c99", accent: "#8fbc6b" },
  { id: "credit-unions", name: "Credit Unions", primary: "#114a73", accent: "#b57e10" },
  { id: "homeowners-associations", name: "Home Owners Associations", primary: "#5c7a3f", accent: "#c96f3b" },
  { id: "healthcare", name: "Healthcare", primary: "#0f7a94", accent: "#e4572e" },
  { id: "education", name: "Education", primary: "#2f4da1", accent: "#f2b705" },
  { id: "technology", name: "Technology", primary: "#5b5bd6", accent: "#22b8cf" },
  { id: "trade-associations", name: "Trade Associations", primary: "#8a3b2e", accent: "#d6b25e" },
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

/** Non-default vertical theme ids (lib/vertical-theme.ts); each has
 *  a same-named default-scheme preset above. Kept as a literal list
 *  here so this module stays importable without the theme registry. */
export const VERTICAL_THEME_IDS = [
  "civil-government", "non-profit", "credit-unions",
  "homeowners-associations", "healthcare", "education", "technology",
  "trade-associations",
] as const;

export type StyleSettings = {
  preset: string; // preset id, or "custom"
  primary: string; // #rrggbb
  accent: string; // #rrggbb
  logoUrl: string; // primary: /uploads/logo/<file> upload, else DEFAULT_LOGO_URL (promo)
  footerLogoUrl: string; // footer: /uploads/logo/<file> upload, else DEFAULT_FOOTER_LOGO_URL (promo)
  font: string; // SITE_FONTS id; "poppins" = template default
  // True once an admin explicitly picks a preset/custom colours.
  // Distinguishes "TownHall Blue chosen on purpose" from "never
  // touched": an explicit choice is injected even when its values
  // equal the defaults, so it also overrides the Civil theme's own
  // palette; untouched defaults inject nothing and each vertical
  // theme keeps its authored palette. Reset clears it, and so does
  // switching the vertical theme: each theme applies its own
  // default colour scheme (themeDefaultScheme below), replacing
  // any scheme saved under Styles. Logo and font are not colours
  // and survive a theme switch untouched.
  coloursExplicit: boolean;
};

export const DEFAULT_STYLES: StyleSettings = {
  preset: "townhall-blue",
  primary: "#2e7cc0",
  accent: "#f59e0b",
  logoUrl: DEFAULT_LOGO_URL,
  footerLogoUrl: DEFAULT_FOOTER_LOGO_URL,
  font: DEFAULT_FONT_ID,
  coloursExplicit: false,
};

/** Colours differ from the TownHall Blue defaults. */
export function coloursChanged(s: StyleSettings): boolean {
  return s.primary !== DEFAULT_STYLES.primary || s.accent !== DEFAULT_STYLES.accent;
}
/** The colour scheme must be injected into public pages. */
export function coloursApply(s: StyleSettings): boolean {
  return coloursChanged(s) || s.coloursExplicit;
}

/**
 * Each vertical theme's own default colour scheme, shown with
 * swatches + hex on its Admin > Template > Theme selector card:
 *   Current / Default        TownHall Blue             #2e7cc0 / #f59e0b
 *   Civil & Local Government Civil & Local Government  #1b5e43 / #b9975b
 *   Non-Profit               Non-Profit                #665c99 / #8fbc6b
 *   Credit Unions            Credit Unions             #114a73 / #b57e10
 *   Home Owners Associations Home Owners Associations  #5c7a3f / #c96f3b
 *   Healthcare               Healthcare                #0f7a94 / #e4572e
 *   Education                Education                 #2f4da1 / #f2b705
 *   Technology               Technology                #5b5bd6 / #22b8cf
 *   Trade Associations       Trade Associations        #8a3b2e / #d6b25e
 * No two themes share a colour scheme. These are exactly the
 * palettes the themes are authored with (each theme's scope in the
 * compiled stylesheet sets --color-brand / --color-accent to its
 * primary / accent), so the selector card, the public site and
 * Admin > Styles always name the same colours. A vertical theme's
 * scheme preset id is the theme id itself.
 */
export function themeDefaultScheme(
  verticalTheme: string | null | undefined,
): StylePreset {
  const preset =
    STYLE_PRESETS.find((p) => p.id === verticalTheme) ??
    STYLE_PRESETS.find((p) => p.id === DEFAULT_STYLES.preset)!;
  return { ...preset, name: preset.name.replace(/ \(default\)$/, "") };
}

/**
 * Colour reset applied server-side when the vertical theme is
 * switched (PATCH /api/admin/settings): the new theme's default
 * scheme takes over, replacing any preset/custom colours saved
 * under Styles. Stored colours return to the untouched defaults
 * with coloursExplicit cleared, so neither theme gets an injected
 * override and each keeps its authored palette exactly (Civil's
 * derived shades in the stylesheet differ slightly from a palette
 * derived from #1b5e43, so storing the Civil hexes as explicit
 * would shift them). effectiveColours then reports the active
 * theme's default scheme, which is what Admin > Styles shows.
 * Logo URLs and the site font are preserved.
 */
export function coloursResetForThemeSwitch(s: StyleSettings): StyleSettings {
  return {
    ...s,
    preset: DEFAULT_STYLES.preset,
    primary: DEFAULT_STYLES.primary,
    accent: DEFAULT_STYLES.accent,
    coloursExplicit: false,
  };
}

/**
 * Colours the public template actually shows for a vertical theme:
 * an explicitly saved scheme (or changed colours) wins until the
 * next theme switch resets it; untouched defaults follow the
 * theme — TownHall Blue for Default, and each vertical theme's own
 * palette (themeDefaultScheme). Admin > Styles reflects this so
 * its preset highlight and colour inputs match the front site
 * after a theme switch.
 */
export function effectiveColours(
  s: StyleSettings,
  verticalTheme: string | null | undefined,
): { preset: string; primary: string; accent: string; explicit: boolean } {
  if (coloursApply(s)) {
    return { preset: s.preset, primary: s.primary, accent: s.accent, explicit: true };
  }
  const scheme = themeDefaultScheme(verticalTheme);
  return {
    preset: scheme.id, primary: scheme.primary,
    accent: scheme.accent, explicit: false,
  };
}

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim());
}
export function normalizeHex(v: string): string {
  return v.trim().toLowerCase();
}
/** A Logo-page-uploaded logo (as opposed to the promo default). */
export function isCustomLogoUrl(v: unknown): v is string {
  return isUploadedLogoUrl(v);
}

export function isDefaultStyles(s: StyleSettings): boolean {
  return (
    !s.coloursExplicit &&
    s.primary === DEFAULT_STYLES.primary &&
    s.accent === DEFAULT_STYLES.accent &&
    !isCustomLogoUrl(s.logoUrl) &&
    !isCustomLogoUrl(s.footerLogoUrl) &&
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
  // Uploaded logos win on the public site. Anything else — null,
  // missing (older saved settings), or a pre-promo default path
  // (logo-header.jpg, uploaded/logo.svg, civil/logo3.svg, …) —
  // resolves to the promo logo, so existing databases get the promo
  // default even before migration 18 rewrites the stored row.
  if (isUploadedLogoUrl(r.logoUrl)) out.logoUrl = r.logoUrl;
  if (isUploadedLogoUrl(r.footerLogoUrl)) out.footerLogoUrl = r.footerLogoUrl;
  out.font = siteFontById(r.font).id;
  out.coloursExplicit = r.coloursExplicit === true;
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
  paleBg: string; // replaces #e9f2f8 panel backgrounds
  paleBorder: string; // replaces #b9d4ea panel borders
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
      pale: "#dbe9f3", paleBg: "#e9f2f8", paleBorder: "#b9d4ea",
      mid: "#35648c", bright: "#1d8bd1", buttonHover: "#206fa5",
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
    paleBg: tint(p, 0.92),
    paleBorder: tint(p, 0.62),
    mid: shade(p, 0.18),
    bright: tint(p, 0.12),
    buttonHover: shade(p, 0.22),
  };
}

/**
 * CSS injected into public template pages when a colour scheme is in
 * force (non-default colours, or an explicit TownHall Blue choice).
 * Unlayered author CSS beats Tailwind's layered theme/utilities, but
 * the Civil theme's palette in the compiled stylesheet is scoped
 * html[data-vertical-theme="civil-government"] (specificity 0,1,1,
 * with !important hard-coded-hex rules), which would beat a plain
 * :root injection (0,1,0) and silently keep the site civic green
 * whatever scheme was picked. Every rule here is therefore prefixed
 * :root:root (0,2,0+) and declarations carry !important, so an
 * explicitly chosen scheme wins over the active theme's default
 * scheme (until the next theme switch resets it). Admin pages
 * never receive this CSS (route excludes them; the sidebar also pins
 * its own blue), so the panel stays permanent original blue.
 * Attribute selectors target the templates' hard-coded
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
    `:root:root{--color-brand:${c.brand} !important;--color-brand-dark:${c.brandDark} !important;` +
      `--color-brand-darker:${c.brandDarker} !important;--color-brand-light:${c.brandLight} !important;` +
      `--color-navy:${c.navy} !important;--color-accent:${c.accent} !important;--color-button-hover:${c.buttonHover} !important}`,
  ];
  // Hard-coded brand hex utilities used across the templates.
  const hexMap: [string, string][] = [
    ["#155282", c.brandDark],
    ["#2e7cc0", c.brand],
    ["#6798c5", c.brandLight],
    ["#80b0dc", c.brandLight],
    ["#7fb3d9", c.brandLight],
    ["#7fa8cf", c.brandLight],
    ["#7aa5d2", c.brandLight],
    ["#35648c", c.mid],
    ["#4a86c8", c.mid],
    ["#1d8bd1", c.bright],
    ["#dbe9f3", c.pale],
    ["#e9f2f8", c.paleBg],
    ["#b9d4ea", c.paleBorder],
  ];
  for (const [hex, value] of hexMap) {
    rules.push(
      `:root:root ${tok(`bg-[${hex}]`)}{background-color:${value} !important}`,
      `:root:root ${tok(`text-[${hex}]`)}{color:${value} !important}`,
      `:root:root ${tok(`placeholder:text-[${hex}]`)}::placeholder{color:${value} !important}`,
      `:root:root ${tok(`border-[${hex}]`)},:root:root ${tok(`border-b-[${hex}]`)}{border-color:${value} !important}`,
      `:root:root ${tok(`accent-[${hex}]`)}{accent-color:${value} !important}`,
      `:root:root ${tok(`hover:bg-[${hex}]`)}:hover{background-color:${value} !important}`,
      `:root:root ${tok(`md:border-[${hex}]`)}{border-color:${value} !important}`,
      `:root:root ${tok(`to-[${hex}]`)}{--tw-gradient-to:${value} !important}`,
      `:root:root .peer:checked ~ ${tok(`peer-checked:bg-[${hex}]`)},` +
        `:root:root .peer:checked ~ * ${tok(`peer-checked:bg-[${hex}]`)}` +
        `{background-color:${value} !important}`,
    );
  }
  // Hard-coded rules in the public stylesheet (public/css/input.css).
  rules.push(
    `:root:root .topbar-bg,:root:root .footer-bg,:root:root .hex-bg,:root:root .subpage-header-bg{background-color:${c.navy} !important}`,
    `:root:root .dashed-link{color:${c.brand} !important}:root:root .dashed-link:hover{color:${c.brandDark} !important}`,
    `:root:root .wizard-step.active{color:${c.brand} !important;border-left-color:${c.brand} !important}`,
    `:root:root .star-rating .star.lit{color:${c.accent} !important}`,
    `:root:root .star-btn:focus-visible{outline-color:${c.brandDark} !important}`,
    `:root:root .hero-thumb:hover .thumb-frame,:root:root .hero-thumb[aria-current="true"] .thumb-frame{border-color:${c.brand} !important}`,
    // Each vertical theme hard-codes its accent header/footer
    // borders and dark nav hovers; an explicit scheme recolours
    // those too, in every vertical theme.
    ...VERTICAL_THEME_IDS.flatMap((theme) => [
      `:root:root[data-vertical-theme="${theme}"] .site-header,:root:root[data-vertical-theme="${theme}"] .site-footer{border-color:${c.accent} !important}`,
      `:root:root[data-vertical-theme="${theme}"] .nav-link:hover,:root:root[data-vertical-theme="${theme}"] #subnav .subnav-link:hover{color:${c.brandDark} !important}`,
      `:root:root[data-vertical-theme="${theme}"] #subnav .subnav-link[aria-current="true"]{color:${c.brandDark} !important;border-color:${c.accent} !important}`,
    ]),
  );
  return rules.join("\n");
}

/** Primary (public header/login) logo <img> sources in the templates.
 *  Admin templates are never passed through here (route excludes them),
 *  so the admin logo stays permanently on the promo logo. */
const LOGO_SRC_RE =
  /src="(?:\.\.\/)?images\/(?:app-logo\.svg|uploaded\/logo\.svg|logo-header\.jpg|civil\/logo3\.svg)"/g;
/** Footer logo <img> sources in the templates. */
const FOOTER_LOGO_SRC_RE =
  /src="(?:\.\.\/)?images\/(?:app-logo-footer\.svg|uploaded\/Header-Footer\/logo-footer\.svg|logo-footer\.jpg|civil\/logo-footer\.svg)"/g;

/** Apply styles to a template page's HTML (no-op for default styles). */
export function applyStylesToHtml(html: string, s: StyleSettings): string {
  let out = html;
  // Only a Logo-page upload overrides the authored promo logo; the promo
  // default is already in the templates, in both themes.
  if (isCustomLogoUrl(s.logoUrl)) {
    out = out.replace(LOGO_SRC_RE, () => `src="${withBasePath(s.logoUrl)}"`);
  }
  // Footer: its own uploaded logo when set, otherwise an uploaded
  // primary logo (pre-footer-logo behaviour), otherwise the authored
  // promo footer logo stays.
  const footerLogoUrl = isCustomLogoUrl(s.footerLogoUrl)
    ? s.footerLogoUrl
    : isCustomLogoUrl(s.logoUrl)
      ? s.logoUrl
      : null;
  if (footerLogoUrl) {
    out = out.replace(FOOTER_LOGO_SRC_RE, () => `src="${withBasePath(footerLogoUrl)}"`);
  }
  if (coloursApply(s) || s.font !== DEFAULT_FONT_ID) {
    const css = coloursApply(s) ? styleCss(s) : fontCss(s);
    const fontLink = s.font === DEFAULT_FONT_ID
      ? ""
      : `<link id="th-font-css" rel="stylesheet" href="${fontCssUrl(siteFontById(s.font))}">`;
    const style = `${fontLink}<style id="th-styles">\n${css}\n</style>`;
    out = /<\/head>/i.test(out)
      ? out.replace(/<\/head>/i, () => `${style}</head>`)
      : style + out;
  }
  return out;
}
