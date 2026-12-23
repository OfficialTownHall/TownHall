import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { requireUser, publicUser, audit } from "@/lib/auth";
import { stripImageMetadata } from "@/lib/strip-image-metadata";

/**
 * Profile photo upload (account-settings.html Change Photo modal).
 * POST multipart `file`, JPG/PNG/GIF/WebP/AVIF, 5 MB max, validated
 * by content signature like the admin blog/theme uploads. Stored in
 * public/uploads/avatar/ with a unique generated filename, served by
 * app/uploads/avatar/[file]/route.ts, and saved on User.avatar; the
 * replaced upload is deleted. Needs a persistent volume on
 * container hosting (back up public/uploads/ with the database).
 */
const MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_DIR = () => path.join(process.cwd(), "public", "uploads", "avatar");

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

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  assertUploadSize(req, 5*1024*1024);
  rateLimitIp(req, "avatar", 60, 60*60_000, String(me.id));
  const form = await readFormDataCapped(req, 5*1024*1024);
  const file = form?.get("file");
  if (!file || typeof file === "string")
    throw new ApiError(400, "Choose an image file to upload");
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES)
    throw new ApiError(400, "Profile photo must be 5 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());
  const raster = RASTER.find((t) => t.test(buf));
  if (!raster)
    throw new ApiError(400, "Profile photo must be a JPG, PNG, GIF, WebP or AVIF image");

  const name = `avatar-${me.id}-${Date.now().toString(36)}-${randomUUID()}.${raster.ext}`;
  await mkdir(AVATAR_DIR(), { recursive: true });
  await writeFile(path.join(AVATAR_DIR(), name), stripImageMetadata(buf, raster.ext));
  const url = `/uploads/avatar/${name}`;

  const previous = me.avatar;
  const user = await prisma.user.update({
    where: { id: me.id }, data: { avatar: url },
  });
  // Delete the replaced upload (only files this endpoint created).
  if (previous && previous !== url && new RegExp(`^/uploads/avatar/avatar-${me.id}-`).test(previous)) {
    await unlink(path.join(AVATAR_DIR(), path.basename(previous))).catch(() => {});
  }
  await audit(me.id, "account.avatar_upload", `upload:${name}`,
    { size: file.size, type: raster.mime }, req);
  return json({ user: publicUser(user), avatar: url }, 201);
});
