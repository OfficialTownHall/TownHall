import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { requireUser, publicUser, audit } from "@/lib/auth";
import { stripImageMetadata } from "@/lib/strip-image-metadata";

/**
 * Complete Profile media uploads (member-profile.html checklist):
 * POST multipart `file` + `kind` = cover | gallery | video | companyLogo.
 * Cover/gallery images: JPG/PNG/GIF/WebP/AVIF, 5 MB max, validated
 * by content signature like the avatar/blog/theme uploads. About
 * video: MP4/WebM/MOV, 50 MB max, signature-checked. Stored in
 * public/uploads/profile/, served by app/uploads/profile/[file],
 * saved on the user (coverPhoto / galleryPhotos append / aboutVideo / companyLogo);
 * a replaced cover/video upload is deleted. Needs a persistent
 * volume on container hosting (back up public/uploads/ with the DB).
 */
const DIR = () => path.join(process.cwd(), "public", "uploads", "profile");
const IMAGE_MAX = 5 * 1024 * 1024;
const VIDEO_MAX = 50 * 1024 * 1024;

const RASTER: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: "jpg", mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "png", mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "gif", mime: "image/gif", test: (b) => /^GIF8[79]a$/.test(b.subarray(0, 6).toString("ascii")) },
  { ext: "webp", mime: "image/webp", test: (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
  { ext: "avif", mime: "image/avif", test: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" && /avif|avis/.test(b.subarray(8, 16).toString("ascii")) },
];
const VIDEO: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: "mp4", mime: "video/mp4", test: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" && !/avif|avis/.test(b.subarray(8, 16).toString("ascii")) },
  { ext: "mov", mime: "video/quicktime", test: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" && /qt  /.test(b.subarray(8, 12).toString("ascii")) },
  { ext: "webm", mime: "video/webm", test: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
];

// Serialize uploads per user (in-process) so concurrent cover/video/
// gallery uploads cannot orphan each other's files or lose gallery
// appends; combined with cleanup-on-failure below (2026-12-26 audit).
const uploadLocks = new Map<number, Promise<unknown>>();
function withUserLock<T>(userId: number, fn: () => Promise<T>): Promise<T> {
  const prior = uploadLocks.get(userId) ?? Promise.resolve();
  const run = prior.catch(() => {}).then(fn);
  uploadLocks.set(userId, run);
  return run.finally(() => {
    if (uploadLocks.get(userId) === run) uploadLocks.delete(userId);
  });
}

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  return withUserLock(me.id, () => uploadProfileMedia(req, me));
});

async function uploadProfileMedia(
  req: Request, me: Awaited<ReturnType<typeof requireUser>>,
) {
  assertUploadSize(req, 50*1024*1024);
  rateLimitIp(req, "profile-media", 60, 60*60_000, String(me.id));
  const form = await readFormDataCapped(req, 50*1024*1024);
  const kind = String(form?.get("kind") ?? "");
  if (!["cover", "gallery", "video", "companyLogo"].includes(kind))
    throw new ApiError(400, "Choose a cover photo, gallery photo, about video or company logo to upload");
  const file = form?.get("file");
  if (!file || typeof file === "string")
    throw new ApiError(400, "Choose a file to upload");
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  const isVideo = kind === "video";
  if (file.size > (isVideo ? VIDEO_MAX : IMAGE_MAX))
    throw new ApiError(400, isVideo ? "About video must be 50 MB or smaller" : "Image must be 5 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());
  const found = (isVideo ? VIDEO : RASTER).find((t) => t.test(buf));
  if (!found)
    throw new ApiError(400, isVideo
      ? "About video must be an MP4, WebM or MOV file"
      : "Image must be a JPG, PNG, GIF, WebP or AVIF image");

  const name = `${kind}-${me.id}-${Date.now().toString(36)}-${randomUUID()}.${found.ext}`;
  await mkdir(DIR(), { recursive: true });
  await writeFile(path.join(DIR(), name), isVideo ? buf : stripImageMetadata(buf, found.ext));
  const url = `/uploads/profile/${name}`;

  // Fresh row (not the session snapshot) so a just-replaced file is
  // the one deleted, even after an earlier upload in this session.
  const fresh = await prisma.user.findUnique({
    where: { id: me.id },
    select: { coverPhoto: true, aboutVideo: true, galleryPhotos: true, companyLogo: true },
  }).catch(() => null);
  const current = (fresh ?? me) as unknown as {
    coverPhoto: string | null; aboutVideo: string | null; galleryPhotos: unknown; companyLogo: string | null;
  };
  const data: Record<string, unknown> = {};
  let previous: string | null = null;
  if (kind === "cover") { previous = current.coverPhoto; data.coverPhoto = url; }
  if (kind === "video") { previous = current.aboutVideo; data.aboutVideo = url; }
  if (kind === "companyLogo") { previous = current.companyLogo; data.companyLogo = url; }
  if (kind === "gallery") {
    const gallery = Array.isArray(current.galleryPhotos) ? current.galleryPhotos : [];
    if (gallery.length >= 24) {
      await unlink(path.join(DIR(), name)).catch(() => {});
      throw new ApiError(400, "Your photo gallery already has 24 photos");
    }
    data.galleryPhotos = [...gallery, url];
  }
  let user;
  try {
    user = await prisma.user.update({ where: { id: me.id }, data: data as never });
  } catch (e) {
    await unlink(path.join(DIR(), name)).catch(() => {});
    throw e;
  }
  if (previous && previous !== url && new RegExp(`^/uploads/profile/(cover|video|companyLogo)-${me.id}-`).test(previous)) {
    await unlink(path.join(DIR(), path.basename(previous))).catch(() => {});
  }
  await audit(me.id, "account.profile_media_upload", `upload:${name}`,
    { kind, size: file.size, type: found.mime }, req);
  return json({ user: publicUser(user), url, kind }, 201);
}
