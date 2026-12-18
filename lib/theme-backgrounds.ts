import { prisma } from "./prisma";
import { withBasePath } from "@/lib/base-path";

/**
 * Admin Template > Theme: backgrounds for the top bar, the hero
 * slider and the footer. Each area is one of:
 *   default  — the template image as drawn (nothing injected)
 *   image    — an uploaded background image (/uploads/theme/…)
 *   solid    — no background image, one solid colour
 *   gradient — no background image, a two-colour gradient
 *   none     — no background at all (transparent)
 *
 * Persisted as one JSON row in the existing SiteSetting table
 * (key "theme_backgrounds") — no schema change / migration needed.
 * The generic /api/admin/settings endpoint refuses theme_background*
 * keys so this can only be changed through the validated
 * /api/admin/theme route; uploads go through
 * /api/admin/theme/upload into public/uploads/theme/ (needs a
 * persistent volume on container hosting, like blog/logo uploads).
 *
 * Application: app/[...slug]/route.ts injects, server-side on every
 * public template page, a <style id="th-theme-backgrounds"> that
 * restyles the authored hooks (.topbar-bg, .hex-bg[data-slider],
 * footer.footer-bg). When every area is the default, nothing is
 * injected and pages are byte-identical to the original templates.
 * Composes with Styles colours/logo, Navigation links and the
 * Header & Footer layout (injected after them).
 */

export const THEME_BACKGROUNDS_SETTING_KEY = "theme_backgrounds";

export type BackgroundArea = "topbar" | "hero" | "footer" | "subpage";
export type BackgroundMode = "default" | "image" | "solid" | "gradient" | "none";
export type GradientDirection =
  | "to right" | "to left" | "to bottom" | "to top" | "135deg" | "45deg";

export type AreaBackground = {
  mode: BackgroundMode;
  image: string | null;
  color: string;
  gradientFrom: string;
  gradientTo: string;
  gradientDirection: GradientDirection;
};

export type ThemeBackgrounds = Record<BackgroundArea, AreaBackground>;

export const BACKGROUND_AREAS: BackgroundArea[] = ["topbar", "hero", "footer", "subpage"];
export const BACKGROUND_MODES: BackgroundMode[] = [
  "default", "image", "solid", "gradient", "none",
];
export const GRADIENT_DIRECTIONS: GradientDirection[] = [
  "to right", "to left", "to bottom", "to top", "135deg", "45deg",
];

const DEFAULT_AREA: AreaBackground = {
  mode: "default",
  image: null,
  color: "#0d1b2e",
  gradientFrom: "#155282",
  gradientTo: "#0d1b2e",
  gradientDirection: "to right",
};

export const DEFAULT_THEME_BACKGROUNDS: ThemeBackgrounds = {
  topbar: { ...DEFAULT_AREA },
  hero: { ...DEFAULT_AREA },
  footer: { ...DEFAULT_AREA },
  subpage: { ...DEFAULT_AREA },
};

export function isHex(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
}

/** Uploaded background URLs only — never arbitrary/external URLs. */
export function isThemeImageUrl(v: unknown): v is string {
  return typeof v === "string" &&
    /^\/uploads\/theme\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes("..");
}

export function sanitizeAreaBackground(raw: unknown): AreaBackground {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    mode: BACKGROUND_MODES.includes(r.mode as BackgroundMode)
      ? (r.mode as BackgroundMode) : DEFAULT_AREA.mode,
    image: isThemeImageUrl(r.image) ? r.image : null,
    color: isHex(r.color) ? r.color.toLowerCase() : DEFAULT_AREA.color,
    gradientFrom: isHex(r.gradientFrom)
      ? r.gradientFrom.toLowerCase() : DEFAULT_AREA.gradientFrom,
    gradientTo: isHex(r.gradientTo) ? r.gradientTo.toLowerCase() : DEFAULT_AREA.gradientTo,
    gradientDirection: GRADIENT_DIRECTIONS.includes(r.gradientDirection as GradientDirection)
      ? (r.gradientDirection as GradientDirection) : DEFAULT_AREA.gradientDirection,
  };
}

/** Parse/validate an untrusted stored value; falls back to defaults. */
export function sanitizeThemeBackgrounds(raw: unknown): ThemeBackgrounds {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    topbar: sanitizeAreaBackground(r.topbar),
    hero: sanitizeAreaBackground(r.hero),
    footer: sanitizeAreaBackground(r.footer),
    subpage: sanitizeAreaBackground(r.subpage),
  };
}

export function isDefaultThemeBackgrounds(b: ThemeBackgrounds): boolean {
  return BACKGROUND_AREAS.every((area) => b[area].mode === "default");
}

export async function getThemeBackgrounds(): Promise<ThemeBackgrounds> {
  const row = await prisma.siteSetting
    .findUnique({ where: { key: THEME_BACKGROUNDS_SETTING_KEY } })
    .catch(() => null);
  if (!row) return sanitizeThemeBackgrounds(null);
  try {
    return sanitizeThemeBackgrounds(JSON.parse(row.value));
  } catch {
    return sanitizeThemeBackgrounds(null);
  }
}

export async function saveThemeBackgrounds(
  b: ThemeBackgrounds,
): Promise<ThemeBackgrounds> {
  const clean = sanitizeThemeBackgrounds(b);
  await prisma.siteSetting.upsert({
    where: { key: THEME_BACKGROUNDS_SETTING_KEY },
    create: { key: THEME_BACKGROUNDS_SETTING_KEY, value: JSON.stringify(clean) },
    update: { value: JSON.stringify(clean) },
  });
  return clean;
}

export async function resetThemeBackgrounds(): Promise<void> {
  await prisma.siteSetting
    .delete({ where: { key: THEME_BACKGROUNDS_SETTING_KEY } })
    .catch(() => {});
}

/* ---------------- background CSS ----------------
 * Authored hooks: .topbar-bg (utility top bar), .hex-bg[data-slider]
 * (hero slider), footer.footer-bg. !important so the chosen
 * background wins over the template image classes and any Styles
 * colour remapping of them.
 */
const SELECTORS: Record<BackgroundArea, string> = {
  topbar: ".topbar-bg",
  hero: ".hex-bg[data-slider]",
  footer: "footer.footer-bg",
  subpage: ".hex-bg:not([data-slider])",
};

function declarations(cfg: AreaBackground, area?: BackgroundArea, civil = false): string {
  switch (cfg.mode) {
    case "image":
      if (!cfg.image) return "";
      const veil = civil && area === "hero"
        ? "linear-gradient(135deg, rgba(12,43,31,0.92) 0%, rgba(20,83,45,0.88) 58%, rgba(51,65,85,0.9) 130%),"
        : "";
      return `background-image:${veil}url("${withBasePath(cfg.image)}") !important;` +
        "background-size:cover !important;background-position:center !important;" +
        "background-repeat:no-repeat !important;background-color:#0d1b2e !important";
    case "solid":
      return `background-image:none !important;background-color:${cfg.color} !important`;
    case "gradient":
      return `background-image:linear-gradient(${cfg.gradientDirection},` +
        `${cfg.gradientFrom},${cfg.gradientTo}) !important;` +
        `background-color:${cfg.gradientFrom} !important`;
    case "none":
      return "background-image:none !important;background-color:transparent !important";
    default:
      return "";
  }
}

export function themeBackgroundsCss(b: ThemeBackgrounds, civil = false): string {
  return BACKGROUND_AREAS.map((area) => {
    const decl = declarations(b[area], area, civil);
    return decl ? `${SELECTORS[area]}{${decl}}` : "";
  }).filter(Boolean).join("\n");
}

/** Apply the backgrounds to a public page's HTML (no-op for defaults). */
export function applyThemeBackgroundsToHtml(html: string, b: ThemeBackgrounds, civil = false): string {
  if (isDefaultThemeBackgrounds(b)) return html;
  const css = themeBackgroundsCss(b, civil);
  if (!css) return html;
  const style = `<style id="th-theme-backgrounds">\n${css}\n</style>`;
  let out = /<\/head>/i.test(html)
    ? html.replace(/<\/head>/i, `${style}</head>`)
    : style + html;
  out = out.replace(
    /<html\b([^>]*)>/i,
    `<html$1 data-th-bg-topbar="${b.topbar.mode}" data-th-bg-hero="${b.hero.mode}" data-th-bg-footer="${b.footer.mode}" data-th-bg-subpage="${b.subpage.mode}">`,
  );
  return out;
}
