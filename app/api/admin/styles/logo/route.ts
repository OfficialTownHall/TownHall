import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { checkSvg } from "@/lib/svg-check";
import { requireAdmin, audit } from "@/lib/auth";
import { DEFAULT_STYLES, effectiveColours, getStyleSettings, saveStyleSettings, styleCss, stylePalette, STYLE_PRESETS } from "@/lib/styles";
import { getVerticalTheme } from "@/lib/vertical-theme";

/**
 * Site logo uploads (Admin > Template > Logo), stored like blog featured
 * images: public/uploads/logo/ with a unique generated filename, served by
 * app/uploads/logo/[file]/route.ts. The URLs are persisted in the style
 * settings: the primary logo applies to the public header logo (and
 * the footer when no footer logo is set); the footer logo applies to
 * the footer logo only. The admin panel logo is permanently the
 * promotional townhall.software logo and is never changed here.
 * POST multipart `file` + `target` ("primary" default, or "footer";
 * `?target=` also accepted) — JPG/PNG/GIF/WebP/AVIF/SVG, 5 MB max,
 * validated by content signature (SVGs additionally screened).
 * DELETE ?target=primary|footer removes that custom logo only (primary
 * back to the default logo; footer back to the primary/default logo).
 */
const MAX_BYTES = 5 * 1024 * 1024;

type LogoTarget = "primary" | "footer";
const TARGET_FIELD: Record<LogoTarget, "logoUrl" | "footerLogoUrl"> = {
  primary: "logoUrl",
  footer: "footerLogoUrl",
};

function parseTarget(raw: unknown): LogoTarget {
  if (raw === undefined || raw === null || raw === "" || raw === "primary")
    return "primary";
  if (raw === "footer") return "footer";
  throw new ApiError(400, 'Logo target must be "primary" or "footer"');
}
const LOGO_DIR = () => path.join(process.cwd(), "public", "uploads", "logo");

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


async function removeLogoFile(logoUrl: string | null) {
  // Only uploaded files are ever deleted — never the shipped promo
  // default logos (/images/app-logo*.svg).
  if (!logoUrl || !logoUrl.startsWith("/uploads/logo/")) return;
  await unlink(path.join(LOGO_DIR(), path.basename(logoUrl))).catch(() => {});
}

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  assertUploadSize(req, 5*1024*1024);
  rateLimitIp(req, "logo-upload", 60, 60*60_000, String(me.id));
  const form = await readFormDataCapped(req, 5*1024*1024);
  const target = parseTarget(
    form?.get("target") ?? new URL(req.url).searchParams.get("target"),
  );
  const field = TARGET_FIELD[target];
  const label = target === "footer" ? "Footer logo" : "Logo";
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, `Choose a ${label.toLowerCase()} file to upload`);
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES) throw new ApiError(400, `${label} must be 5 MB or smaller`);
  const buf = Buffer.from(await file.arrayBuffer());

  const raster = RASTER.find((t) => t.test(buf));
  let ext: string, mime: string;
  if (raster) {
    ext = raster.ext; mime = raster.mime;
  } else if (checkSvg(buf)) {
    ext = "svg"; mime = "image/svg+xml";
  } else {
    throw new ApiError(400,
      `${label} must be a JPG, PNG, GIF, WebP, AVIF or SVG image (SVGs with scripts or external links are rejected)`);
  }

  const name = `${target === "footer" ? "logo-footer" : "logo"}-${Date.now().toString(36)}-${randomUUID()}.${ext}`;
  await mkdir(LOGO_DIR(), { recursive: true });
  await writeFile(path.join(LOGO_DIR(), name), buf);

  const current = await getStyleSettings();
  const saved = await saveStyleSettings({ ...current, [field]: `/uploads/logo/${name}` });
  // Delete the replaced file for this target only — unless the other
  // logo still points at it.
  const replaced = current[field];
  const other = target === "footer" ? saved.logoUrl : saved.footerLogoUrl;
  if (replaced && replaced !== saved[field] && replaced !== other)
    await removeLogoFile(replaced);
  await audit(me.id, "admin.styles.logo_upload", `upload:${name}`, { target, size: file.size, type: mime }, req);
  const verticalTheme = await getVerticalTheme().catch(() => "default" as const);
  return json({ styles: saved, verticalTheme, effective: effectiveColours(saved, verticalTheme), presets: STYLE_PRESETS, palette: stylePalette(saved), css: saved.primary === DEFAULT_STYLES.primary && saved.accent === DEFAULT_STYLES.accent ? "" : styleCss(saved), target, url: saved[field] }, 201);
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const target = parseTarget(new URL(req.url).searchParams.get("target"));
  const field = TARGET_FIELD[target];
  const current = await getStyleSettings();
  const saved = await saveStyleSettings({ ...current, [field]: null });
  const other = target === "footer" ? saved.logoUrl : saved.footerLogoUrl;
  if (current[field] && current[field] !== other)
    await removeLogoFile(current[field]);
  await audit(me.id, "admin.styles.logo_remove", "styles", { target }, req);
  const verticalTheme = await getVerticalTheme().catch(() => "default" as const);
  return json({ styles: saved, verticalTheme, effective: effectiveColours(saved, verticalTheme), presets: STYLE_PRESETS, palette: stylePalette(saved), css: saved.primary === DEFAULT_STYLES.primary && saved.accent === DEFAULT_STYLES.accent ? "" : styleCss(saved), target });
});
