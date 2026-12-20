import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { getThemeBackgrounds, BACKGROUND_AREAS } from "@/lib/theme-backgrounds";
import {
  PAGE_BACKGROUND_FILES,
  PAGE_BACKGROUND_PAGES,
  collectPageBackgroundUploads,
  getPageBackgrounds,
  isDefaultPageBackgrounds,
  savePageBackgrounds,
  themePageBackgroundDefaults,
  THEME_BACKGROUND_LABELS,
} from "@/lib/page-backgrounds";

/**
 * Per-page faded background upload (Admin Template > Theme >
 * Per-Page Faded Backgrounds), stored with the theme backgrounds:
 * public/uploads/theme/page-bg-… with a unique generated filename,
 * served by app/uploads/theme/[file]/route.ts. POST multipart
 * `file` + `page` (a public template file, e.g. about-us.html),
 * JPG/PNG/GIF/WebP/AVIF, 5 MB max, content-signature validated.
 * The image is persisted for that page and its toggle switches on;
 * the replaced file is removed unless another page/area uses it.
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
  assertUploadSize(req, MAX_BYTES);
  rateLimitIp(req, "page-background-upload", 60, 60 * 60_000, String(me.id));
  const form = await readFormDataCapped(req, MAX_BYTES);
  const page = String(form?.get("page") ?? "");
  if (!PAGE_BACKGROUND_FILES.has(page))
    throw new ApiError(400, `Unknown page: ${page || "(missing)"}`);
  const file = form?.get("file");
  if (!file || typeof file === "string")
    throw new ApiError(400, "Choose a background image file to upload");
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES)
    throw new ApiError(400, "Page background image must be 5 MB or smaller");
  const buf = Buffer.from(await file.arrayBuffer());
  const raster = RASTER.find((t) => t.test(buf));
  if (!raster)
    throw new ApiError(400,
      "Page background must be a JPG, PNG, GIF, WebP or AVIF image");

  const slug = page.replace(/\.html$/, "").replace(/[^a-z0-9-]/g, "-");
  const name = `page-bg-${slug}-${Date.now().toString(36)}-${randomUUID()}.${raster.ext}`;
  await mkdir(THEME_DIR(), { recursive: true });
  await writeFile(path.join(THEME_DIR(), name), buf);
  const url = `/uploads/theme/${name}`;

  const backgrounds = await getPageBackgrounds();
  const previous = backgrounds[page]?.image ?? null;
  backgrounds[page] = { enabled: true, image: url };
  let saved;
  try {
    saved = await savePageBackgrounds(backgrounds);
  } catch (e) {
    await unlink(path.join(THEME_DIR(), name)).catch(() => {});
    throw e;
  }
  if (previous && previous !== url &&
      !collectPageBackgroundUploads(saved).includes(previous)) {
    const theme = await getThemeBackgrounds().catch(() => null);
    const usedByTheme = theme && BACKGROUND_AREAS.some(
      (area) => theme[area].image === previous);
    if (!usedByTheme)
      await unlink(path.join(THEME_DIR(), path.basename(previous)))
        .catch(() => {});
  }
  await audit(me.id, "admin.page_backgrounds.upload", `upload:${name}`,
    { page, size: file.size, type: raster.mime }, req);
  const { getVerticalTheme } = await import("@/lib/vertical-theme");
  const verticalTheme = await getVerticalTheme().catch(() => "default" as const);
  return json({
    backgrounds: saved,
    pages: PAGE_BACKGROUND_PAGES,
    custom: !isDefaultPageBackgrounds(saved),
    verticalTheme,
    themeLabel: THEME_BACKGROUND_LABELS[verticalTheme] ?? "Cooperative / Default",
    themeDefaults: themePageBackgroundDefaults(verticalTheme),
    page, url,
  }, 201);
});
