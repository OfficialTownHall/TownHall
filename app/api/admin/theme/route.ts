import { unlink } from "fs/promises";
import path from "path";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  BACKGROUND_AREAS,
  BACKGROUND_MODES,
  DEFAULT_THEME_BACKGROUNDS,
  GRADIENT_DIRECTIONS,
  getThemeBackgrounds,
  isDefaultThemeBackgrounds,
  isHex,
  isThemeImageUrl,
  resetThemeBackgrounds,
  sanitizeAreaBackground,
  saveThemeBackgrounds,
  type BackgroundArea,
  type ThemeBackgrounds,
} from "@/lib/theme-backgrounds";

/**
 * Admin Template > Theme — top bar / hero slider / footer backgrounds.
 * GET    current backgrounds + defaults.
 * PATCH  { topbar?, hero?, footer? } — each area object validated
 *        (mode, hex colours, gradient direction, uploaded-image URL);
 *        partial updates merge per area.
 * DELETE reset all three areas to the template images (uploaded
 *        background files are removed).
 * Role-gated with manage_settings, like Styles/Navigation/Header & Footer.
 * Image uploads: POST /api/admin/theme/upload.
 */

function payload(backgrounds: ThemeBackgrounds) {
  return {
    backgrounds,
    defaults: DEFAULT_THEME_BACKGROUNDS,
    custom: !isDefaultThemeBackgrounds(backgrounds),
    areas: BACKGROUND_AREAS,
    modes: BACKGROUND_MODES,
    directions: GRADIENT_DIRECTIONS,
  };
}

async function removeThemeFile(imageUrl: string | null) {
  if (!imageUrl || !isThemeImageUrl(imageUrl)) return;
  await unlink(
    path.join(process.cwd(), "public", "uploads", "theme", path.basename(imageUrl)),
  ).catch(() => {});
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(payload(await getThemeBackgrounds()));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const current = await getThemeBackgrounds();
  const next: ThemeBackgrounds = { ...current };
  let changed = false;
  for (const area of BACKGROUND_AREAS) {
    if (body[area] === undefined) continue;
    const raw = body[area];
    if (!raw || typeof raw !== "object") {
      throw new ApiError(400, `${area} background must be an object`);
    }
    const r = raw as Record<string, unknown>;
    if (r.mode !== undefined && !BACKGROUND_MODES.includes(r.mode as never)) {
      throw new ApiError(400, `Unknown ${area} background type: ${String(r.mode)}`);
    }
    for (const field of ["color", "gradientFrom", "gradientTo"] as const) {
      if (r[field] !== undefined && !isHex(r[field])) {
        throw new ApiError(400, `${area} ${field} must be a hex colour like #155282`);
      }
    }
    if (r.gradientDirection !== undefined &&
        !GRADIENT_DIRECTIONS.includes(r.gradientDirection as never)) {
      throw new ApiError(400, `Unknown ${area} gradient direction: ${String(r.gradientDirection)}`);
    }
    if (r.image !== undefined && r.image !== null && !isThemeImageUrl(r.image)) {
      throw new ApiError(400, `${area} image must be an uploaded theme background`);
    }
    const merged = sanitizeAreaBackground({ ...current[area], ...r });
    if (merged.mode === "image" && !merged.image) {
      throw new ApiError(400, `Upload an image for the ${area} background first`);
    }
    next[area] = merged;
    changed = true;
  }
  if (!changed) throw new ApiError(400, "Provide a topbar, hero and/or footer background");
  const saved = await saveThemeBackgrounds(next);
  // Clean up replaced/removed uploads.
  for (const area of BACKGROUND_AREAS as BackgroundArea[]) {
    if (current[area].image && current[area].image !== saved[area].image) {
      await removeThemeFile(current[area].image);
    }
  }
  await audit(me.id, "admin.theme.update", "theme", { ...saved }, req);
  return json(payload(saved));
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const current = await getThemeBackgrounds();
  await resetThemeBackgrounds();
  for (const area of BACKGROUND_AREAS) await removeThemeFile(current[area].image);
  await audit(me.id, "admin.theme.reset", "theme", {}, req);
  return json(payload(structuredClone(DEFAULT_THEME_BACKGROUNDS)));
});
