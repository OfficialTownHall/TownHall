import { unlink } from "fs/promises";
import path from "path";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  AboutPageValidationError,
  DEFAULT_ABOUT_CONTENT,
  DEFAULT_ABOUT_IMAGES,
  collectAboutUploads,
  getAboutContent,
  isDefaultAboutContent,
  resetAboutContent,
  saveAboutContent,
  validateAboutContent,
  type AboutContent,
} from "@/lib/about-page";

/**
 * Admin CONTENT > About Us — whole public About page customization.
 * GET    current content + shipped defaults + default image paths.
 * PATCH  { content } — the complete document, strictly validated
 *        (unknown fields, bad toggles/URLs/lengths and non-upload
 *        image references are rejected; nothing is written on
 *        error). Uploaded files no longer referenced are removed.
 * DELETE reset to the shipped page (setting row + uploads removed).
 * Role-gated with manage_settings, like Styles/Navigation/Theme.
 * Uploads: POST /api/admin/about-page/upload (one slot at a time).
 */

function payload(content: AboutContent) {
  return {
    content,
    defaults: DEFAULT_ABOUT_CONTENT,
    defaultImages: DEFAULT_ABOUT_IMAGES,
    custom: !isDefaultAboutContent(content),
  };
}

async function removeUploadFiles(urls: string[]) {
  for (const url of urls) {
    await unlink(path.join(
      process.cwd(), "public", "uploads", "about", path.basename(url),
    )).catch(() => {});
  }
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(payload(await getAboutContent()));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  let next: AboutContent;
  try {
    next = validateAboutContent(body.content);
  } catch (e) {
    if (e instanceof AboutPageValidationError)
      throw new ApiError(400, e.message);
    throw e;
  }
  const previous = await getAboutContent();
  const saved = await saveAboutContent(next);
  const kept = new Set(collectAboutUploads(saved));
  await removeUploadFiles(
    collectAboutUploads(previous).filter((u) => !kept.has(u)));
  await audit(me.id, "admin.about_page.update", "about-page",
    { custom: !isDefaultAboutContent(saved) }, req);
  return json(payload(saved));
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const previous = await getAboutContent();
  await resetAboutContent();
  await removeUploadFiles(collectAboutUploads(previous));
  await audit(me.id, "admin.about_page.reset", "about-page", {}, req);
  return json(payload(structuredClone(DEFAULT_ABOUT_CONTENT)));
});
