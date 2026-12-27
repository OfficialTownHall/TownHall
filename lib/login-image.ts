import { withBasePath } from "@/lib/base-path";

/**
 * Admin Template > Theme > Login / Register: the right-side image
 * shown on the sign-in pages (login, register, forgot password,
 * reset password and the admin sign-in — all authored with
 * distinct per-page images: login-member-welcome.jpg,
 * register-join-community.jpg, forgot-password-help.jpg; reset/admin
 * keep login-council-meeting.jpg).
 *
 * Persisted as one row in the existing SiteSetting table
 * (key "login_image", value = the uploaded image URL) — no schema
 * change / migration needed. It is written only through the
 * validated /api/admin/login-image routes (upload + reset); the
 * generic /api/admin/settings endpoint refuses the key.
 * Uploads live in public/uploads/login/ (persistent volume on
 * container hosting, like blog/logo/theme uploads) and are served
 * by app/uploads/login/[file]/route.ts.
 *
 * Application: app/[...slug]/route.ts replaces the authored
 * authored auth <img> server-side on the auth pages, after the civil
 * vertical-theme pass, so an explicitly uploaded image wins in both
 * themes. With no upload, nothing is injected and the pages keep
 * the current default image exactly (the civil overlay may still
 * swap it for civil imagery client-side, as before).
 */

export const LOGIN_IMAGE_SETTING_KEY = "login_image";
export const DEFAULT_LOGIN_IMAGE_URL = "/images/login-council-meeting.jpg";
export const LOGIN_IMAGE_PAGES = new Set([
  "login.html",
  "register.html",
  "forgot-password.html",
  "reset-password.html",
  "admin-login.html",
]);

/** Uploaded login-image URLs only — never arbitrary/external URLs. */
export function isLoginImageUrl(v: unknown): v is string {
  return typeof v === "string" &&
    /^\/uploads\/login\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes("..");
}

export async function getLoginImage(): Promise<string | null> {
  // Lazy import keeps the pure helpers importable in tests.
  const { prisma } = await import("./prisma");
  const row = await prisma.siteSetting
    .findUnique({ where: { key: LOGIN_IMAGE_SETTING_KEY } })
    .catch(() => null);
  return isLoginImageUrl(row?.value) ? row.value : null;
}

export async function saveLoginImage(url: string): Promise<string> {
  if (!isLoginImageUrl(url)) throw new Error("Invalid login image URL");
  const { prisma } = await import("./prisma");
  await prisma.siteSetting.upsert({
    where: { key: LOGIN_IMAGE_SETTING_KEY },
    create: { key: LOGIN_IMAGE_SETTING_KEY, value: url },
    update: { value: url },
  });
  return url;
}

export async function resetLoginImage(): Promise<void> {
  const { prisma } = await import("./prisma");
  await prisma.siteSetting
    .delete({ where: { key: LOGIN_IMAGE_SETTING_KEY } })
    .catch(() => {});
}

const LOGIN_HERO_IMG_RE =
  /<img\b[^>]*\bsrc="(?:\.\.\/)?images\/(?:login-(?:council-meeting\.jpg|hero\.png|member-welcome\.jpg)|register-join-community\.jpg|forgot-password-help\.jpg)(?:\?[^"]*)?"[^>]*>/i;

/** Replace the authored right-side auth image (no-op without upload). */
export function applyLoginImageToHtml(html: string, url: string | null): string {
  if (!url || !isLoginImageUrl(url)) return html;
  return html.replace(LOGIN_HERO_IMG_RE, (tag) => {
    const next = tag
      .replace(/\bsrc="[^"]*"/i, () => `src="${withBasePath(url)}"`)
      .replace(/\balt="[^"]*"/i, `alt="Login and registration illustration"`);
    return /\/>$/.test(next)
      ? next.replace(/\/>$/, ` data-login-image="custom" />`)
      : next.replace(/>$/, ` data-login-image="custom">`);
  });
}
