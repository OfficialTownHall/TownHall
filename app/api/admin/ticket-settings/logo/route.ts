import { rateLimitIp } from "@/lib/rate-limit";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { handle, json, ApiError, assertUploadSize, readFormDataCapped } from "@/lib/api";
import { checkSvg } from "@/lib/svg-check";
import { requireAdmin, audit } from "@/lib/auth";
import {
  TICKET_PERMISSION, getTicketSettings, saveTicketSettings,
  sanitizeTicketSettings,
} from "@/lib/tickets";

/**
 * Custom ticket email logo (Admin > Support > Ticket System
 * Settings). POST multipart `file`: PNG/JPG/WebP/GIF/SVG, 2 MB max,
 * validated by content signature (SVGs screened), stored in
 * public/uploads/ticket-logo/ with a generated filename and served
 * by app/uploads/ticket-logo/[file]/route.ts. Saving switches the
 * ticket email logo to "custom". DELETE removes the custom logo
 * and switches back to the default site logo. PNG/JPG display in
 * the widest range of email clients (many block SVG).
 */
const MAX_BYTES = 2 * 1024 * 1024;
const LOGO_DIR = () => path.join(process.cwd(), "public", "uploads", "ticket-logo");

const RASTER: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: "jpg", mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "png", mime: "image/png",
    test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "gif", mime: "image/gif", test: (b) => /^GIF8[79]a$/.test(b.subarray(0, 6).toString("ascii")) },
  { ext: "webp", mime: "image/webp",
    test: (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
];

async function removeLogoFile(logoUrl: string) {
  if (!logoUrl.startsWith("/uploads/ticket-logo/")) return;
  await unlink(path.join(LOGO_DIR(), path.basename(logoUrl))).catch(() => {});
}

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  assertUploadSize(req, MAX_BYTES);
  rateLimitIp(req, "ticket-logo-upload", 60, 60 * 60_000, String(me.id));
  const form = await readFormDataCapped(req, MAX_BYTES);
  const file = form?.get("file");
  if (!file || typeof file === "string") {
    throw new ApiError(400, "Choose a logo file to upload");
  }
  if (file.size === 0) throw new ApiError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES) {
    throw new ApiError(400, "Email logo must be 2 MB or smaller");
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const raster = RASTER.find((t) => t.test(buf));
  let ext: string, mime: string;
  if (raster) {
    ext = raster.ext; mime = raster.mime;
  } else if (checkSvg(buf)) {
    ext = "svg"; mime = "image/svg+xml";
  } else {
    throw new ApiError(400,
      "Email logo must be a PNG, JPG, WebP, GIF or SVG image " +
      "(SVGs with scripts or external links are rejected)");
  }
  const name = `ticket-logo-${Date.now().toString(36)}-${randomUUID()}.${ext}`;
  await mkdir(LOGO_DIR(), { recursive: true });
  await writeFile(path.join(LOGO_DIR(), name), buf);
  const current = await getTicketSettings();
  const saved = await saveTicketSettings(sanitizeTicketSettings({
    ...current, emailLogoMode: "custom",
    emailLogoUrl: `/uploads/ticket-logo/${name}`,
  }, current));
  if (current.emailLogoUrl && current.emailLogoUrl !== saved.emailLogoUrl) {
    await removeLogoFile(current.emailLogoUrl);
  }
  await audit(me.id, "admin.ticket_settings.logo_upload", `upload:${name}`,
    { size: file.size, type: mime }, req);
  return json({
    emailLogoMode: saved.emailLogoMode, emailLogoUrl: saved.emailLogoUrl,
  }, 201);
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "ticket-logo-remove", 60, 60 * 60_000, String(me.id));
  const current = await getTicketSettings();
  const saved = await saveTicketSettings(sanitizeTicketSettings({
    ...current, emailLogoMode: "default", emailLogoUrl: "",
  }, current));
  if (current.emailLogoUrl) await removeLogoFile(current.emailLogoUrl);
  await audit(me.id, "admin.ticket_settings.logo_remove", "ticket-settings", {}, req);
  return json({
    emailLogoMode: saved.emailLogoMode, emailLogoUrl: saved.emailLogoUrl,
  });
});
