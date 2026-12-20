import { unlink } from "fs/promises";
import path from "path";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { getThemeBackgrounds, BACKGROUND_AREAS } from "@/lib/theme-backgrounds";
import {
  PAGE_BACKGROUND_PAGES,
  PageBackgroundValidationError,
  collectPageBackgroundUploads,
  defaultPageBackgrounds,
  getPageBackgrounds,
  isDefaultPageBackgrounds,
  resetPageBackgrounds,
  savePageBackgrounds,
  validatePageBackgroundUpdate,
  themePageBackgroundDefaults,
  THEME_BACKGROUND_LABELS,
  type PageBackgrounds,
} from "@/lib/page-backgrounds";

/**
 * Admin Template > Theme > Per-Page Faded Backgrounds.
 * GET    every public page with its toggle + uploaded image.
 * PATCH  { pages: { "about-us.html": { enabled, image }, … } } —
 *        validated merge (known pages only, boolean toggle, uploaded
 *        image URLs only, enabling requires an image). Setting image
 *        to null resets that page (file removed unless still used).
 * DELETE reset all pages (setting row + uploads removed).
 * Role-gated with manage_settings, like Theme. Uploads:
 * POST /api/admin/page-backgrounds/upload (one page at a time,
 * switches that page's toggle on).
 */

async function payload(backgrounds: PageBackgrounds) {
  const { getVerticalTheme } = await import("@/lib/vertical-theme");
  const verticalTheme = await getVerticalTheme().catch(() => "default" as const);
  return {
    backgrounds,
    pages: PAGE_BACKGROUND_PAGES,
    custom: !isDefaultPageBackgrounds(backgrounds),
    /* Per-page preview defaults: the active theme's own
       background image for each page (depending on theme). */
    verticalTheme,
    themeLabel: THEME_BACKGROUND_LABELS[verticalTheme] ?? "Cooperative / Default",
    themeDefaults: themePageBackgroundDefaults(verticalTheme),
  };
}

async function removeUnusedFiles(previous: PageBackgrounds, next: PageBackgrounds) {
  const kept = new Set(collectPageBackgroundUploads(next));
  // A file could also be referenced by a site-wide theme area.
  const theme = await getThemeBackgrounds().catch(() => null);
  if (theme) for (const area of BACKGROUND_AREAS)
    if (theme[area].image) kept.add(theme[area].image);
  for (const url of collectPageBackgroundUploads(previous)) {
    if (kept.has(url)) continue;
    await unlink(path.join(
      process.cwd(), "public", "uploads", "theme", path.basename(url),
    )).catch(() => {});
  }
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(await payload(await getPageBackgrounds()));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const current = await getPageBackgrounds();
  let next: PageBackgrounds;
  try {
    next = validatePageBackgroundUpdate(body.pages, current);
  } catch (e) {
    if (e instanceof PageBackgroundValidationError)
      throw new ApiError(400, e.message);
    throw e;
  }
  const saved = await savePageBackgrounds(next);
  await removeUnusedFiles(current, saved);
  await audit(me.id, "admin.page_backgrounds.update", "page-backgrounds",
    { pages: Object.keys(body.pages as object) }, req);
  return json(await payload(saved));
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const current = await getPageBackgrounds();
  await resetPageBackgrounds();
  await removeUnusedFiles(current, defaultPageBackgrounds());
  await audit(me.id, "admin.page_backgrounds.reset", "page-backgrounds",
    {}, req);
  return json(await payload(defaultPageBackgrounds()));
});
