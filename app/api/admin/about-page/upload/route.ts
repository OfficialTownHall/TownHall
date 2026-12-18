import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { checkSvg } from "@/lib/svg-check";
import { requireAdmin, audit } from "@/lib/auth";
import {
  ABOUT_UPLOAD_SLOTS,
  DEFAULT_ABOUT_CONTENT,
  DEFAULT_ABOUT_IMAGES,
  collectAboutUploads,
  getAboutContent,
  isDefaultAboutContent,
  saveAboutContent,
  setAboutSlot,
} from "@/lib/about-page";

/**
 * About page image/video upload (Admin CONTENT > About Us), stored
 * like theme/login uploads: public/uploads/about/ with a unique
 * generated filename, served by app/uploads/about/[file]/route.ts.
 * POST multipart `file` + `slot`:
 *   share | cooperative | features | voting | transparency |
 *   meetings | redundancy | logo-0..logo-4  (image, 5 MB max,
 *   JPG/PNG/GIF/WebP/AVIF/SVG, content-signature validated, SVGs
 *   screened like logo uploads)
 *   video  (MP4/WebM/MOV, 50 MB max, signature validated; also
 *   switches the intro video source to the uploaded file)
 * The slot URL is persisted in the about_page setting immediately;
 * the replaced file is removed unless another slot still uses it.
 * Resetting a slot to its default image is a PATCH with that slot
 * set to null (the admin page's per-image Reset button).
 */
const IMAGE_MAX = 5 * 1024 * 1024;
const VIDEO_MAX = 50 * 1024 * 1024;
const ABOUT_DIR = () => path.join(process.cwd(), "public", "uploads", "about");

const RASTER: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: "jpg", mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: "png", mime: "image/png",
    test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  { ext: "gif", mime: "image/gif", test: (b) => /^GIF8[79]a$/.test(b.subarray(0, 6).toString("ascii")) },
  {
    ext: "webp", mime: "image/webp",
    test: (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
  },
  {
    ext: "avif", mime: "image/avif",
    test: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" && /avif|avis/.test(b.subarray(8, 16).toString("ascii")),
  },
];
const VIDEO: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: "mp4", mime: "video/mp4", test: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" && !/avif|avis/.test(b.subarray(8, 16).toString("ascii")) },
  { ext: "mov", mime: "video/quicktime", test: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" && /qt  /.test(b.subarray(8, 12).toString("ascii")) },
  { ext: "webm", mime: "video/webm", test: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
];


export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  assertUploadSize(req, VIDEO_MAX);
  rateLimitIp(req, "about-page-upload", 60, 60 * 60_000, String(me.id));
  const form = await readFormDataCapped(req, VIDEO_MAX);
  const slot = String(form?.get("slot") ?? "");
  if (!ABOUT_UPLOAD_SLOTS.includes(slot))
    throw new ApiError(400, `Unknown About upload slot: ${slot || "(missing)"}`);
  const isVideo = slot === "video";
  const file = form?.get("file");
  if (!file || typeof file === "string")
    throw new ApiError(400, isVideo ? "Choose a video file to upload" : "Choose an image file to upload");
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > (isVideo ? VIDEO_MAX : IMAGE_MAX))
    throw new ApiError(400, isVideo ? "About video must be 50 MB or smaller" : "About image must be 5 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());

  let ext: string, mime: string;
  if (isVideo) {
    const found = VIDEO.find((t) => t.test(buf));
    if (!found) throw new ApiError(400, "About video must be an MP4, WebM or MOV file");
    ext = found.ext; mime = found.mime;
  } else {
    const raster = RASTER.find((t) => t.test(buf));
    if (raster) { ext = raster.ext; mime = raster.mime; }
    else if (checkSvg(buf)) { ext = "svg"; mime = "image/svg+xml"; }
    else throw new ApiError(400,
      "About image must be a JPG, PNG, GIF, WebP, AVIF or SVG image (SVGs with scripts or external links are rejected)");
  }

  const name = `about-${slot}-${Date.now().toString(36)}-${randomUUID()}.${ext}`;
  await mkdir(ABOUT_DIR(), { recursive: true });
  await writeFile(path.join(ABOUT_DIR(), name), buf);
  const url = `/uploads/about/${name}`;

  const content = await getAboutContent();
  const previous = setAboutSlot(content, slot, url);
  let saved;
  try {
    saved = await saveAboutContent(content);
  } catch (e) {
    await unlink(path.join(ABOUT_DIR(), name)).catch(() => {});
    throw e;
  }
  if (previous && previous !== url &&
      !collectAboutUploads(saved).includes(previous)) {
    await unlink(path.join(ABOUT_DIR(), path.basename(previous)))
      .catch(() => {});
  }
  await audit(me.id, "admin.about_page.upload", `upload:${name}`,
    { slot, size: file.size, type: mime }, req);
  return json({
    content: saved,
    defaults: DEFAULT_ABOUT_CONTENT,
    defaultImages: DEFAULT_ABOUT_IMAGES,
    custom: !isDefaultAboutContent(saved),
    slot, url,
  }, 201);
});
