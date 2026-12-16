import { prisma } from "@/lib/prisma";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

// Zoom credentials live in ZoomConfig (encrypted, write-only secret) —
// never in SiteSetting. Block/filter zoom-secret keys here as a backstop
// so this generic endpoint can never store or return a Zoom secret.
const isZoomSecretKey = (k: string) => /zoom/i.test(k) && /secret|credential|password|token/i.test(k);
// Style settings (logo/colours) are validated by /api/admin/styles only.
const isStyleKey = (k: string) => k === "style_settings" || k.startsWith("style_");
// Primary navigation links are validated by /api/admin/navigation only.
const isNavKey = (k: string) => k === "primary_navigation" || k === "footer_navigation";
// Header/footer layout is validated by /api/admin/header-footer only.
const isHeaderFooterKey = (k: string) =>
  k === "header_footer_layout" || k.startsWith("header_footer_");
// Theme backgrounds are validated by /api/admin/theme only.
const isThemeKey = (k: string) =>
  k === "theme_backgrounds" || k.startsWith("theme_background");

// Only settings the app actually reads may be written through this
// generic endpoint; arbitrary keys could otherwise shadow future or
// security-sensitive configuration.
const ALLOWED_SETTINGS = new Set([
  "site_name", "tagline", "blog_posts_per_page", "maintenance_mode",
  "votes_required_to_pass", "petition_voting_window_days",
  "voting_window_minutes", "petition_review_required",
  "comment_moderation", "weekly_email_digest", "new_petition_alerts",
  "moderation_alerts", "two_factor_required_for_admins",
  "session_timeout_minutes", "login_alerts", "trusted_devices",
  "account_recovery",
]);
const BOOLEAN_SETTINGS = new Set([
  "maintenance_mode", "petition_review_required", "comment_moderation",
  "weekly_email_digest", "new_petition_alerts", "moderation_alerts",
  "two_factor_required_for_admins", "login_alerts", "trusted_devices",
  "account_recovery",
]);

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  const rows = (await prisma.siteSetting.findMany({ orderBy: { key: "asc" } }))
    .filter((r) => !isZoomSecretKey(r.key) && !isStyleKey(r.key) && !isNavKey(r.key) && !isHeaderFooterKey(r.key) && !isThemeKey(r.key));
  return json({
    settings: Object.fromEntries(rows.map((r) => [r.key, r.value])),
    rows,
  });
});

/** PATCH accepts {settings:{key:value,...}} or a flat {key:value,...} map. */
export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const map = (body.settings && typeof body.settings === "object"
    ? body.settings : body) as Record<string, unknown>;
  const entries = Object.entries(map).filter(([k]) => k !== "settings");
  if (entries.some(([k]) => isStyleKey(k)))
    throw new ApiError(400, "Logo and colours are managed in Admin > Settings > Styles, not site settings.");
  if (entries.some(([k]) => isNavKey(k)))
    throw new ApiError(400, "Navigation links are managed in Admin > Styles > Navigation, not site settings.");
  if (entries.some(([k]) => isHeaderFooterKey(k)))
    throw new ApiError(400, "Header and footer layout is managed in Admin > Template > Header & Footer, not site settings.");
  if (entries.some(([k]) => isThemeKey(k)))
    throw new ApiError(400, "Theme backgrounds are managed in Admin > Template > Theme, not site settings.");
  if (entries.some(([k]) => isZoomSecretKey(k)))
    throw new ApiError(400, "Zoom credentials are managed in Admin > Settings > Zoom, not site settings.");
  if (!entries.length) throw new ApiError(400, "No settings provided");
  if (entries.length > 32) throw new ApiError(400, "Too many settings in one request");
  for (const [key] of entries) {
    if (!ALLOWED_SETTINGS.has(key)) throw new ApiError(400, `Unknown setting: ${key}`);
  }
  // Security-sensitive toggles are ADMIN-only even when another admin
  // role has been granted manage_settings.
  if (me.role !== "ADMIN") {
    const sensitive = entries.filter(([k]) =>
      k === "two_factor_required_for_admins" || k === "session_timeout_minutes");
    if (sensitive.length) {
      const current = await prisma.siteSetting.findMany({
        where: { key: { in: sensitive.map(([k]) => k) } },
      });
      const currentByKey = new Map(current.map((r) => [r.key, r.value]));
      const changed = sensitive.some(([k, value]) => {
        const next = k === "session_timeout_minutes"
          ? String(Math.floor(Number(value)))
          : value === true || ["true", "1", "on"].includes(String(value).toLowerCase()) ? "true" : "false";
        return (currentByKey.get(k) ?? (k === "session_timeout_minutes" ? "480" : "false")) !== next;
      });
      if (changed) throw new ApiError(403, "Only an admin can change security settings");
    }
  }
  for (const [key, value] of entries) {
    let v = typeof value === "string" ? value : JSON.stringify(value);
    if (BOOLEAN_SETTINGS.has(key)) {
      if (typeof value !== "boolean" && !["true", "false", "1", "0", "on", "off"].includes(String(value).toLowerCase())) {
        throw new ApiError(400, `${key} must be true or false`);
      }
      v = value === true || ["true", "1", "on"].includes(String(value).toLowerCase()) ? "true" : "false";
    }
    if ((key === "site_name" || key === "tagline") && v.length > 200) {
      throw new ApiError(400, `${key} must be 200 characters or fewer`);
    }
    if (key === "session_timeout_minutes") {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 15 || n > 480) throw new ApiError(400, "Session timeout must be between 15 and 480 minutes");
      v = String(Math.floor(n));
    }
    if (key === "blog_posts_per_page") {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 1 || n > 50)
        throw new ApiError(400, "Blog posts per page must be between 1 and 50");
      v = String(Math.floor(n));
    }
    await prisma.siteSetting.upsert({ where: { key }, create: { key, value: v }, update: { value: v } });
  }
  await audit(me.id, "admin.settings.update", "settings", entries.map(([k]) => k), req);
  const rows = (await prisma.siteSetting.findMany({ orderBy: { key: "asc" } }))
    .filter((r) => !isZoomSecretKey(r.key) && !isStyleKey(r.key) && !isNavKey(r.key) && !isHeaderFooterKey(r.key) && !isThemeKey(r.key));
  return json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])), rows });
});
