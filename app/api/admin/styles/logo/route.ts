import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { DEFAULT_STYLES, getStyleSettings, saveStyleSettings, styleCss, stylePalette, STYLE_PRESETS } from "@/lib/styles";

/**
 * Site logo uploads (Admin > Settings > Styles), stored like blog featured
 * images: public/uploads/logo/ with a unique generated filename, served by
 * app/uploads/logo/[file]/route.ts. The URLs are persisted in the style
 * settings: the primary logo applies to the header/admin logos (and the
 * footer when no footer logo is set); the footer logo applies to the
 * footer logo only.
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

/**
 * SVG logos are allowed but rejected if they carry anything executable or
 * external: scripts, event handlers, javascript:/data: links, foreign
 * objects, or external references. (Logos render via <img>, which never
 * runs SVG script, but the file is same-origin if opened directly.)
 */
function checkSvg(buf: Buffer): boolean {
  const text = buf.toString("utf8");
  if (!/<svg[\s>]/i.test(text.slice(0, 4096))) return false;
  if (/<\s*(script|style|foreignObject|iframe|object|embed|form|a[\s>])/i.test(text)) return false;
  if (/\son\w+\s*=/i.test(text)) return false;
  if (/(javascript|vbscript|data)\s*:/i.test(text)) return false;
  if (/(?:href|src|xlink:href)\s*=\s*(?:["']\s*)?(?:https?:)?\/\//i.test(text)) return false;
  if (/@import|url\s*\(/i.test(text)) return false;
  if (/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(text)) return false;
  return true;
}

async function removeLogoFile(logoUrl: string | null) {
  if (!logoUrl) return;
  await unlink(path.join(LOGO_DIR(), path.basename(logoUrl))).catch(() => {});
}

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  assertUploadSize(req, 5*1024*1024);
  rateLimitIp(req, "logo-upload", 60, 60*60_000, String(me.id));
  const form = await req.formData().catch(() => null);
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
  return json({ styles: saved, presets: STYLE_PRESETS, palette: stylePalette(saved), css: saved.primary === DEFAULT_STYLES.primary && saved.accent === DEFAULT_STYLES.accent ? "" : styleCss(saved), target, url: saved[field] }, 201);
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
  return json({ styles: saved, presets: STYLE_PRESETS, palette: stylePalette(saved), css: saved.primary === DEFAULT_STYLES.primary && saved.accent === DEFAULT_STYLES.accent ? "" : styleCss(saved), target });
});
