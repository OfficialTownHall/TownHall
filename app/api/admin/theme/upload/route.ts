import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  BACKGROUND_AREAS,
  getThemeBackgrounds,
  saveThemeBackgrounds,
  type BackgroundArea,
} from "@/lib/theme-backgrounds";

/**
 * Theme background image upload (Admin > Template > Theme), stored
 * like blog featured images / the site logo: public/uploads/theme/
 * with a unique generated filename, served by
 * app/uploads/theme/[file]/route.ts. The URL is persisted in the
 * theme backgrounds and that area switches to the uploaded image.
 * POST multipart `file` + `area` (topbar|hero|footer),
 * JPG/PNG/GIF/WebP/AVIF, 5 MB max, content-signature validated.
 * Needs a persistent volume on container hosting; back up with the DB.
 */
const MAX_BYTES = 5 * 1024 * 1024;
const THEME_DIR = () => path.join(process.cwd(), "public", "uploads", "theme");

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
  assertUploadSize(req, 5*1024*1024);
  rateLimitIp(req, "theme-upload", 60, 60*60_000, String(me.id));
  const form = await readFormDataCapped(req, 5*1024*1024);
  const area = form?.get("area");
  if (typeof area !== "string" || !BACKGROUND_AREAS.includes(area as BackgroundArea)) {
    throw new ApiError(400, "Choose which background to upload: topbar, hero or footer");
  }
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, "Choose an image file to upload");
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES) throw new ApiError(400, "Background image must be 5 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());

  const raster = RASTER.find((t) => t.test(buf));
  if (!raster) {
    throw new ApiError(400, "Background must be a JPG, PNG, GIF, WebP or AVIF image");
  }

  const name = `${area}-${Date.now().toString(36)}-${randomUUID()}.${raster.ext}`;
  await mkdir(THEME_DIR(), { recursive: true });
  await writeFile(path.join(THEME_DIR(), name), buf);

  const current = await getThemeBackgrounds();
  const previous = current[area as BackgroundArea].image;
  const saved = await saveThemeBackgrounds({
    ...current,
    [area]: { ...current[area as BackgroundArea], mode: "image", image: `/uploads/theme/${name}` },
  });
  if (previous && previous !== saved[area as BackgroundArea].image) {
    await unlink(path.join(THEME_DIR(), path.basename(previous))).catch(() => {});
  }
  await audit(me.id, "admin.theme.upload", `upload:${name}`,
    { area, size: file.size, type: raster.mime }, req);
  return json({ backgrounds: saved, area, url: saved[area as BackgroundArea].image }, 201);
});
