import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  STYLE_SETTING_KEY,
  coloursResetForThemeSwitch,
  sanitizeStyles,
  themeDefaultScheme,
} from "@/lib/styles";
import {
  VERTICAL_THEMES,
  VERTICAL_THEME_SETTING_KEY,
  sanitizeVerticalTheme,
} from "@/lib/vertical-theme";
import { GITHUB_URL_SETTING_KEY, sanitizeGithubUrl } from "@/lib/site-github";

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
// Login/Register image is validated by /api/admin/login-image only.
const isLoginImageKey = (k: string) => k === "login_image";
// About page content is validated by /api/admin/about-page only.
const isAboutPageKey = (k: string) => k === "about_page";
// Ticket system settings are validated by
// /api/admin/ticket-settings only.
const isTicketSettingsKey = (k: string) => k === "ticket_system_settings";
// Per-page faded backgrounds are validated by
// /api/admin/page-backgrounds only.
const isPageBackgroundKey = (k: string) => k.startsWith("page_background");

// Only settings the app actually reads may be written through this
// generic endpoint; arbitrary keys could otherwise shadow future or
// security-sensitive configuration.
const ALLOWED_SETTINGS = new Set([
  "site_name", "tagline", "blog_posts_per_page", "maintenance_mode",
  // Public top-bar GitHub link (Admin > Settings > GitHub URL):
  // blank hides it, a saved URL is shown exactly, both themes.
  "github_url",
  "votes_required_to_pass", "petition_voting_window_days",
  "voting_window_minutes", "petition_review_required",
  "comment_moderation", "weekly_email_digest", "new_petition_alerts",
  "moderation_alerts", "two_factor_required_for_admins",
  "session_timeout_minutes", "login_alerts", "trusted_devices",
  "account_recovery",
  // Site-wide vertical theme (Admin > Template > Theme thumbnail
  // selector): one of VERTICAL_THEMES, validated below.
  // Presentation overlay only — no demo records are rewritten.
  // Switching theme applies that theme's default colour scheme
  // (see the PATCH transaction below).
  "vertical_theme",
]);
// GET returns only known, non-secret keys (allowlist, not denylist):
// a future sensitive SiteSetting row must not leak by default.
const READABLE_SETTINGS = new Set([
  ...ALLOWED_SETTINGS, "notification_from_email", "notification_from_name",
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
    .filter((r) => READABLE_SETTINGS.has(r.key));
  return json({
    settings: Object.fromEntries(rows.map((r) => [r.key, r.value])),
    rows,
  });
});

/** PATCH accepts {settings:{key:value,...}} or a flat {key:value,...} map. */
export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  rateLimitIp(req, "admin-settings", 240, 60 * 60_000, String(me.id));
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
  if (entries.some(([k]) => isLoginImageKey(k)))
    throw new ApiError(400, "The Login / Register image is managed in Admin > Template > Theme > Login / Register, not site settings.");
  if (entries.some(([k]) => isAboutPageKey(k)))
    throw new ApiError(400, "About page content is managed in Admin > Content > About Us, not site settings.");
  if (entries.some(([k]) => isTicketSettingsKey(k)))
    throw new ApiError(400, "Ticket settings are managed in Admin > Support > Ticket System Settings, not site settings.");
  if (entries.some(([k]) => isPageBackgroundKey(k)))
    throw new ApiError(400, "Per-page faded backgrounds are managed in Admin > Template > Theme, not site settings.");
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
  // Validate everything before writing anything, so a rejected
  // entry cannot leave earlier settings (or a theme switch with
  // its colour reset) half-applied.
  const validated: [string, string][] = [];
  for (const [key, value] of entries) {
    let v = typeof value === "string" ? value : JSON.stringify(value);
    if (BOOLEAN_SETTINGS.has(key)) {
      if (typeof value !== "boolean" && !["true", "false", "1", "0", "on", "off"].includes(String(value).toLowerCase())) {
        throw new ApiError(400, `${key} must be true or false`);
      }
      v = value === true || ["true", "1", "on"].includes(String(value).toLowerCase()) ? "true" : "false";
    }
    if (key === "vertical_theme" &&
        !(VERTICAL_THEMES as readonly string[]).includes(v)) {
      throw new ApiError(400,
        `vertical_theme must be one of ${VERTICAL_THEMES.map((t) => `"${t}"`).join(", ")}`);
    }
    if (key === GITHUB_URL_SETTING_KEY) {
      // Blank is valid and hides the top-bar GitHub link; anything
      // else must be a full http(s) URL, stored exactly as entered.
      v = v.trim();
      if (v && !sanitizeGithubUrl(v)) {
        throw new ApiError(400, "GitHub URL must be a full http:// or https:// address, or blank to hide the top-bar GitHub link");
      }
    }
    if (key === "site_name" || key === "tagline") {
      v = v.trim();
      if (!v) throw new ApiError(400, `${key} must not be empty`);
      if (v.length > 200) throw new ApiError(400, `${key} must be 200 characters or fewer`);
    }
    if (key === "votes_required_to_pass" || key === "petition_voting_window_days" ||
        key === "voting_window_minutes") {
      const n = Number(value);
      const max = key === "voting_window_minutes" ? 365 * 24 * 60 : 1000000;
      if (!Number.isFinite(n) || n < 1 || n > max)
        throw new ApiError(400, `${key} must be between 1 and ${max}`);
      v = String(Math.floor(n));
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
    validated.push([key, v]);
  }
  // Each theme has its own default colour scheme (shown on its
  // selector card; lib/styles.ts themeDefaultScheme) — no two
  // themes share a scheme.
  // Actually switching theme therefore resets any preset/custom
  // colours saved under Styles, server-side in the same
  // transaction, so the new theme's default scheme is what the
  // public site and Admin > Styles (effective colours) show.
  // Logo URLs and the site font are preserved; re-saving the
  // already-active theme is not a switch and resets nothing.
  const requestedTheme = validated.find(([k]) => k === VERTICAL_THEME_SETTING_KEY)?.[1];
  let themeSwitched = false;
  await prisma.$transaction(async (tx) => {
    let previousTheme = "default";
    if (requestedTheme !== undefined) {
      const row = await tx.siteSetting.findUnique({
        where: { key: VERTICAL_THEME_SETTING_KEY },
      });
      previousTheme = sanitizeVerticalTheme(row?.value);
    }
    for (const [key, v] of validated) {
      await tx.siteSetting.upsert({ where: { key }, create: { key, value: v }, update: { value: v } });
    }
    if (requestedTheme !== undefined && requestedTheme !== previousTheme) {
      themeSwitched = true;
      const styleRow = await tx.siteSetting.findUnique({
        where: { key: STYLE_SETTING_KEY },
      });
      let current = sanitizeStyles(null);
      if (styleRow) {
        try { current = sanitizeStyles(JSON.parse(styleRow.value)); } catch { /* defaults */ }
      }
      const reset = coloursResetForThemeSwitch(current);
      await tx.siteSetting.upsert({
        where: { key: STYLE_SETTING_KEY },
        create: { key: STYLE_SETTING_KEY, value: JSON.stringify(reset) },
        update: { value: JSON.stringify(reset) },
      });
    }
  });
  await audit(me.id, "admin.settings.update", "settings",
    [...entries.map(([k]) => k), ...(themeSwitched ? [STYLE_SETTING_KEY] : [])], req);
  const rows = (await prisma.siteSetting.findMany({ orderBy: { key: "asc" } }))
    .filter((r) => READABLE_SETTINGS.has(r.key));
  return json({
    settings: Object.fromEntries(rows.map((r) => [r.key, r.value])),
    rows,
    ...(requestedTheme !== undefined
      ? {
          verticalTheme: requestedTheme,
          themeSwitched,
          // The default scheme now in force after a switch.
          ...(themeSwitched
            ? { defaultColourScheme: themeDefaultScheme(requestedTheme) }
            : {}),
        }
      : {}),
  });
});
