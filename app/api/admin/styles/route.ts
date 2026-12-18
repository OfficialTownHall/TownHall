import { unlink } from "fs/promises";
import path from "path";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  DEFAULT_FONT_ID,
  DEFAULT_STYLES,
  coloursApply,
  effectiveColours,
  SITE_FONTS,
  STYLE_PRESETS,
  fontCss,
  fontCssUrl,
  siteFontById,
  getStyleSettings,
  isHexColor,
  normalizeHex,
  saveStyleSettings,
  styleCss,
  stylePalette,
  type StyleSettings,
} from "@/lib/styles";
import { getVerticalTheme } from "@/lib/vertical-theme";

/**
 * Admin Styles (Admin > Template > Styles) — colour scheme + font.
 * Logos live on Admin > Template > Logo (./logo).
 * GET    current settings + presets + derived palette.
 * PATCH  { preset: "<id>" }  OR  { primary: "#rrggbb", accent: "#rrggbb" }
 *        (custom) OR { font: "<id>" } (site-wide font).
 *        Logo is managed via ./logo.
 * DELETE reset colours, font AND both logos (primary + footer).
 * Role-gated with the manage_settings permission, like site settings.
 */

async function payload(s: StyleSettings) {
  const verticalTheme = await getVerticalTheme().catch(() => "default" as const);
  return {
    styles: s,
    verticalTheme,
    effective: effectiveColours(s, verticalTheme),
    presets: STYLE_PRESETS,
    fonts: SITE_FONTS,
    palette: stylePalette(s),
    css: coloursApply(s) ? styleCss(s) : fontCss(s),
    fontCssUrl: s.font === DEFAULT_FONT_ID ? "" : fontCssUrl(siteFontById(s.font)),
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(await payload(await getStyleSettings()));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const current = await getStyleSettings();
  let next: StyleSettings;

  if (body.font !== undefined) {
    const font = SITE_FONTS.find((f) => f.id === body.font);
    if (!font) throw new ApiError(400, "Unknown site font");
    next = { ...current, font: font.id };
  } else if (typeof body.preset === "string" && body.preset !== "custom") {
    const preset = STYLE_PRESETS.find((p) => p.id === body.preset);
    if (!preset) throw new ApiError(400, "Unknown colour scheme preset");
    // Explicit choice (even TownHall Blue) so it overrides the
    // active theme's default scheme too, until the next theme
    // switch resets colours to that theme's default; see
    // coloursExplicit / coloursResetForThemeSwitch in lib/styles.ts.
    next = { ...current, preset: preset.id, primary: preset.primary, accent: preset.accent, coloursExplicit: true };
  } else if (body.primary !== undefined || body.accent !== undefined) {
    const primary = body.primary !== undefined ? body.primary : current.primary;
    const accent = body.accent !== undefined ? body.accent : current.accent;
    if (!isHexColor(primary))
      throw new ApiError(400, "Primary colour must be a hex colour like #2e7cc0");
    if (!isHexColor(accent))
      throw new ApiError(400, "Accent colour must be a hex colour like #f59e0b");
    next = {
      ...current,
      preset: "custom",
      primary: normalizeHex(primary),
      accent: normalizeHex(accent),
      coloursExplicit: true,
    };
  } else {
    throw new ApiError(400, "Choose a preset, a site font, or provide primary/accent colours");
  }

  const saved = await saveStyleSettings(next);
  await audit(me.id, "admin.styles.update", "styles",
    { preset: saved.preset, primary: saved.primary, accent: saved.accent, font: saved.font }, req);
  return json(await payload(saved));
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const current = await getStyleSettings();
  const saved = await saveStyleSettings({ ...DEFAULT_STYLES });
  for (const url of new Set([current.logoUrl, current.footerLogoUrl])) {
    // Only uploaded files are deleted — never the promo defaults.
    if (!url || !url.startsWith("/uploads/logo/")) continue;
    const file = path.basename(url);
    await unlink(path.join(process.cwd(), "public", "uploads", "logo", file)).catch(() => {});
  }
  await audit(me.id, "admin.styles.reset", "styles", {}, req);
  return json(await payload(saved));
});
