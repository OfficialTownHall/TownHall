import { unlink } from "fs/promises";
import path from "path";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  DEFAULT_FONT_ID,
  DEFAULT_STYLES,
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

/**
 * Admin Styles (Admin > Settings > Styles) — colour scheme.
 * GET    current settings + presets + derived palette.
 * PATCH  { preset: "<id>" }  OR  { primary: "#rrggbb", accent: "#rrggbb" }
 *        (custom) OR { font: "<id>" } (site-wide font).
 *        Logo is managed via ./logo.
 * DELETE reset colours, font AND both logos (primary + footer).
 * Role-gated with the manage_settings permission, like site settings.
 */

function payload(s: StyleSettings) {
  const coloursChanged =
    s.primary !== DEFAULT_STYLES.primary || s.accent !== DEFAULT_STYLES.accent;
  return {
    styles: s,
    presets: STYLE_PRESETS,
    fonts: SITE_FONTS,
    palette: stylePalette(s),
    css: coloursChanged ? styleCss(s) : fontCss(s),
    fontCssUrl: s.font === DEFAULT_FONT_ID ? "" : fontCssUrl(siteFontById(s.font)),
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(payload(await getStyleSettings()));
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
    next = { ...current, preset: preset.id, primary: preset.primary, accent: preset.accent };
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
    };
  } else {
    throw new ApiError(400, "Choose a preset, a site font, or provide primary/accent colours");
  }

  const saved = await saveStyleSettings(next);
  await audit(me.id, "admin.styles.update", "styles",
    { preset: saved.preset, primary: saved.primary, accent: saved.accent, font: saved.font }, req);
  return json(payload(saved));
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const current = await getStyleSettings();
  const saved = await saveStyleSettings({ ...DEFAULT_STYLES });
  for (const url of new Set([current.logoUrl, current.footerLogoUrl])) {
    if (!url) continue;
    const file = path.basename(url);
    await unlink(path.join(process.cwd(), "public", "uploads", "logo", file)).catch(() => {});
  }
  await audit(me.id, "admin.styles.reset", "styles", {}, req);
  return json(payload(saved));
});
