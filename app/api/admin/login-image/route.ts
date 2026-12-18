import { unlink } from "fs/promises";
import path from "path";
import { handle, json } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  DEFAULT_LOGIN_IMAGE_URL,
  getLoginImage,
  isLoginImageUrl,
  resetLoginImage,
} from "@/lib/login-image";

/**
 * Admin Template > Theme > Login / Register image.
 * GET    current image (uploaded URL or null) + the default image.
 * DELETE reset to the current default image (uploaded file removed).
 * Upload: POST /api/admin/login-image/upload.
 * Role-gated with manage_settings, like Styles/Navigation/Theme.
 */

function payload(image: string | null) {
  return { image, defaultImage: DEFAULT_LOGIN_IMAGE_URL, custom: Boolean(image) };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(payload(await getLoginImage()));
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const current = await getLoginImage();
  await resetLoginImage();
  if (current && isLoginImageUrl(current)) {
    await unlink(
      path.join(process.cwd(), "public", "uploads", "login", path.basename(current)),
    ).catch(() => {});
  }
  await audit(me.id, "admin.login-image.reset", "login-image", {}, req);
  return json(payload(null));
});
