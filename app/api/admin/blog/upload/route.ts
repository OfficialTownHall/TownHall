import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

/**
 * Featured-image upload for blog posts (admin only).
 * POST multipart/form-data with a single `file` field.
 * Validates type (by content signature, not just the declared MIME type)
 * and size (5 MB max), stores under public/uploads/blog/ with a unique
 * filename, and returns { url } to save on the BlogPost.
 */
const MAX_BYTES = 5 * 1024 * 1024;

const TYPES: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: "jpg", mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: "png",
    mime: "image/png",
    test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  { ext: "gif", mime: "image/gif", test: (b) => b.subarray(0, 6).toString("ascii").match(/^GIF8[79]a$/) !== null },
  {
    ext: "webp",
    mime: "image/webp",
    test: (b) =>
      b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
  },
  {
    ext: "avif",
    mime: "image/avif",
    test: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" && /avif|avis/.test(b.subarray(8, 16).toString("ascii")),
  },
];

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "publish_blog_posts");
  assertUploadSize(req, 5*1024*1024);
  rateLimitIp(req, "blog-upload", 60, 60*60_000, String(me.id));
  const form = await readFormDataCapped(req, 5*1024*1024);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, "Choose an image file to upload");
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES) throw new ApiError(400, "Featured image must be 5 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());
  const type = TYPES.find((t) => t.test(buf));
  if (!type) {
    throw new ApiError(400, "Featured image must be a JPG, PNG, GIF, WebP or AVIF image");
  }
  const name = `${Date.now().toString(36)}-${randomUUID()}.${type.ext}`;
  const dir = path.join(process.cwd(), "public", "uploads", "blog");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), buf);
  const url = `/uploads/blog/${name}`;
  await audit(me.id, "admin.blog.upload_image", `upload:${name}`, { size: file.size, type: type.mime }, req);
  return json({ url, size: file.size, type: type.mime }, 201);
});
