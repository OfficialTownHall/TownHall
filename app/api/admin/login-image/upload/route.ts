import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  DEFAULT_LOGIN_IMAGE_URL,
  getLoginImage,
  saveLoginImage,
} from "@/lib/login-image";

/**
 * Login / Register right-side image upload
 * (Admin > Template > Theme > Login / Register), stored like theme
 * backgrounds: public/uploads/login/ with a unique generated
 * filename, served by app/uploads/login/[file]/route.ts. The URL is
 * persisted server-side in SiteSetting "login_image" and applied to
 * login/register/forgot/reset/admin-login pages.
 * POST multipart `file`, JPG/PNG/GIF/WebP/AVIF, 5 MB max,
 * content-signature validated.
 */
const MAX_BYTES = 5 * 1024 * 1024;
const LOGIN_DIR = () => path.join(process.cwd(), "public", "uploads", "login");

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
  const me = await requireAdmin(req, "manage_settings");
  assertUploadSize(req, 5 * 1024 * 1024);
  rateLimitIp(req, "login-image-upload", 60, 60 * 60_000, String(me.id));
  const form = await readFormDataCapped(req, 5 * 1024 * 1024);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, "Choose an image file to upload");
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES) throw new ApiError(400, "Login image must be 5 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());

  const raster = RASTER.find((t) => t.test(buf));
  if (!raster) {
    throw new ApiError(400, "Login image must be a JPG, PNG, GIF, WebP or AVIF image");
  }

  const name = `login-${Date.now().toString(36)}-${randomUUID()}.${raster.ext}`;
  await mkdir(LOGIN_DIR(), { recursive: true });
  await writeFile(path.join(LOGIN_DIR(), name), buf);

  const previous = await getLoginImage();
  const saved = await saveLoginImage(`/uploads/login/${name}`);
  if (previous && previous !== saved) {
    await unlink(path.join(LOGIN_DIR(), path.basename(previous))).catch(() => {});
  }
  await audit(me.id, "admin.login-image.upload", `upload:${name}`,
    { size: file.size, type: raster.mime }, req);
  return json({ image: saved, defaultImage: DEFAULT_LOGIN_IMAGE_URL, custom: true }, 201);
});
