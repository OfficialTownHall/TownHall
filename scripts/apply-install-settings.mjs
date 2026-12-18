#!/usr/bin/env node
/*
 * TownHall install-settings applier — shared by the graphical
 * installer (installer/server.mjs) and the CLI installers
 * (install.sh / install.ps1). Run AFTER `npm ci --include=dev` and
 * `prisma migrate deploy` (it uses the app's @prisma/client and
 * bcryptjs). It never prints a password or secret.
 *
 * Environment contract (all values are strings; empty = not provided):
 *
 *   DATABASE_URL                     Required by Prisma. The graphical
 *                                    installer passes it explicitly;
 *                                    otherwise it is read from ./.env
 *                                    by this script (not left to
 *                                    Prisma's client-relative lookup).
 *   INSTALL_MODE                     "first" (default) or "upgrade".
 *                                    first:   upsert the admin with the
 *                                             chosen password.
 *                                    upgrade: create the admin only if
 *                                             missing; NEVER reset an
 *                                             existing admin's password
 *                                             (or name/role/profile).
 *   INSTALL_ADMIN_NAME               Admin display name (<=120 chars).
 *   INSTALL_ADMIN_EMAIL              Admin email. If omitted, no admin
 *                                    is created/updated (settings-only
 *                                    run). If present, NAME and (when
 *                                    the admin must be created or this
 *                                    is a first install) PASSWORD are
 *                                    required.
 *   INSTALL_ADMIN_PASSWORD           8+ chars, <=72 bytes (bcrypt).
 *   INSTALL_SITE_NAME                Explicit site_name (<=200 chars).
 *   INSTALL_COMPANY_NAME             Explicit copyright/company name
 *                                    (<=80 chars, no < or >). Stored
 *                                    with companyNameExplicit: true.
 *   INSTALL_LOGO_URL                 Explicit logo path: only an
 *                                    uploaded /uploads/logo/<file> or
 *                                    the shipped default
 *                                    /images/app-logo.svg is honoured
 *                                    by the app (lib/styles.ts); any
 *                                    other value is rejected. An
 *                                    uploaded (non-default) logo also
 *                                    becomes footerLogoUrl, unless
 *                                    INSTALL_FOOTER_LOGO_URL is given.
 *                                    The shipped TownHall logo pairs
 *                                    with /images/app-logo-footer.svg.
 *   INSTALL_FOOTER_LOGO_URL          Explicit footer logo path: only
 *                                    /uploads/logo/<file> or the
 *                                    shipped default
 *                                    /images/app-logo-footer.svg;
 *                                    other values are rejected.
 *   INSTALL_HEADER_LAYOUT            logo-left | centered-logo |
 *                                    stacked | logo-right
 *   INSTALL_FOOTER_LAYOUT            standard | columns | centered |
 *                                    minimal
 *   INSTALL_NOTIFICATION_FROM_EMAIL  Notification From address, stored
 *                                    as SiteSetting
 *                                    notification_from_email. Should be
 *                                    on the site's own domain
 *                                    (SPF/DKIM/DMARC); editable later
 *                                    in Admin > Notifications.
 *   INSTALL_NOTIFICATION_FROM_NAME   Notification From display name
 *                                    (<=80 chars, no < > or quotes),
 *                                    stored as notification_from_name.
 *   INSTALL_ZOOM_ACCOUNT_ID          Optional Zoom Server-to-Server
 *   INSTALL_ZOOM_CLIENT_ID           OAuth keys: all three or none
 *   INSTALL_ZOOM_CLIENT_SECRET       (account/client <=128 chars,
 *                                    secret <=512). The secret is
 *                                    stored AES-256-GCM encrypted in
 *                                    ZoomConfig using
 *                                    ZOOM_CONFIG_ENCRYPTION_KEY, which
 *                                    must be set when Zoom keys are
 *                                    provided. An upsert failure fails
 *                                    this script (never swallowed).
 *   ZOOM_CONFIG_ENCRYPTION_KEY       Encryption key for the Zoom
 *                                    secret (see lib/zoom.ts).
 *
 * Default SiteSettings (the same keys/values prisma/seed.ts creates)
 * are written create-only: existing rows are never overwritten, so a
 * no-demo-data install and an upgrade both end up with the full
 * default set without clobbering an admin's later changes. Only the
 * explicit INSTALL_* values above overwrite existing settings.
 *
 * Seeded-admin profile: demo seeding creates the admin as the sample
 * "Brian Modansky" profile (username DavinciEffect, his avatar, bio
 * and social links) under the installer's admin email. On a first
 * install whose admin name is not Brian Modansky, any profile fields
 * still holding those exact seeded values are cleared and the
 * username is re-derived from the admin email prefix (uniquified
 * against other members' usernames/profile URLs and reserved words),
 * so the real administrator does not inherit the sample identity.
 * Fields an admin has already customised are left alone.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* Default SiteSettings — keep in step with the `settings` block in
 * prisma/seed.ts (same keys, same values). */
export const DEFAULT_SETTINGS = {
  site_name: "TownHall",
  blog_posts_per_page: "5",
  tagline: "Your Voice, Your Vote — Shape TownHall Together.",
  github_url: "",
  maintenance_mode: "false",
  votes_required_to_pass: "50",
  petition_voting_window_days: "30",
  voting_window_minutes: "60",
  petition_review_required: "false",
  comment_moderation: "true",
  weekly_email_digest: "true",
  new_petition_alerts: "true",
  moderation_alerts: "true",
  two_factor_required_for_admins: "false",
  session_timeout_minutes: "480",
  login_alerts: "true",
  trusted_devices: "false",
  account_recovery: "true",
  style_settings: JSON.stringify({
    preset: "townhall-blue",
    primary: "#2e7cc0",
    accent: "#f59e0b",
    logoUrl: "/images/app-logo.svg",
    footerLogoUrl: "/images/app-logo-footer.svg",
    font: "poppins",
  }),
};

export const DEFAULT_LOGO_URL = "/images/app-logo.svg";
export const DEFAULT_FOOTER_LOGO_URL = "/images/app-logo-footer.svg";
export const HEADER_LAYOUTS = ["logo-left", "centered-logo", "stacked", "logo-right"];
export const FOOTER_LAYOUTS = ["standard", "columns", "centered", "minimal"];
export const ZOOM_LIMITS = { accountId: 128, clientId: 128, clientSecret: 512 };

const emailOk = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v || "");
const clean = (v) => String(v ?? "").trim();

/** Parse + validate the INSTALL_* environment. Throws Error. */
export function parseInstallEnv(env = process.env) {
  const mode = clean(env.INSTALL_MODE) || "first";
  if (mode !== "first" && mode !== "upgrade")
    throw new Error('INSTALL_MODE must be "first" or "upgrade".');

  const cfg = {
    mode,
    adminName: clean(env.INSTALL_ADMIN_NAME),
    adminEmail: clean(env.INSTALL_ADMIN_EMAIL).toLowerCase(),
    // Passwords are not trimmed: spaces may be intentional.
    adminPassword: String(env.INSTALL_ADMIN_PASSWORD ?? ""),
    siteName: clean(env.INSTALL_SITE_NAME),
    companyName: clean(env.INSTALL_COMPANY_NAME),
    logoUrl: clean(env.INSTALL_LOGO_URL),
    footerLogoUrl: clean(env.INSTALL_FOOTER_LOGO_URL),
    headerLayout: clean(env.INSTALL_HEADER_LAYOUT),
    footerLayout: clean(env.INSTALL_FOOTER_LAYOUT),
    notificationFromEmail: clean(env.INSTALL_NOTIFICATION_FROM_EMAIL).toLowerCase(),
    notificationFromName: clean(env.INSTALL_NOTIFICATION_FROM_NAME),
    zoomAccountId: clean(env.INSTALL_ZOOM_ACCOUNT_ID),
    zoomClientId: clean(env.INSTALL_ZOOM_CLIENT_ID),
    zoomClientSecret: String(env.INSTALL_ZOOM_CLIENT_SECRET ?? "").trim(),
    zoomEncryptionKey: clean(env.ZOOM_CONFIG_ENCRYPTION_KEY),
  };

  if (cfg.adminEmail) {
    if (!emailOk(cfg.adminEmail) || cfg.adminEmail.length > 254)
      throw new Error("INSTALL_ADMIN_EMAIL must be a valid email address.");
    if (!cfg.adminName)
      throw new Error("INSTALL_ADMIN_NAME is required with INSTALL_ADMIN_EMAIL.");
    if (cfg.adminName.length > 120)
      throw new Error("INSTALL_ADMIN_NAME must be 120 characters or fewer.");
    if (mode === "first" && !cfg.adminPassword)
      throw new Error("INSTALL_ADMIN_PASSWORD is required on a first install.");
  } else if (cfg.adminName || cfg.adminPassword) {
    throw new Error("INSTALL_ADMIN_EMAIL is required with an admin name/password.");
  }
  if (cfg.adminPassword) {
    if (cfg.adminPassword.length < 8)
      throw new Error("INSTALL_ADMIN_PASSWORD must be at least 8 characters.");
    if (Buffer.byteLength(cfg.adminPassword, "utf8") > 72)
      throw new Error("INSTALL_ADMIN_PASSWORD must be 72 bytes or fewer.");
  }
  if (cfg.siteName.length > 200)
    throw new Error("INSTALL_SITE_NAME must be 200 characters or fewer.");
  if (cfg.companyName && (cfg.companyName.length > 80 || /[<>]/.test(cfg.companyName)))
    throw new Error("INSTALL_COMPANY_NAME must be 80 characters or fewer and contain no < or >.");
  // Only two kinds of logo value are honoured by the app
  // (lib/styles.ts isUploadedLogoUrl / sanitizeStyles): an uploaded
  // /uploads/logo/<file> path, or the shipped default for that slot.
  // Anything else (an external URL, another site path) would be
  // stored and then silently ignored in favour of the default, so
  // reject it here with a clear error instead.
  const uploadedLogo = (v) =>
    /^\/uploads\/logo\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes("..");
  if (cfg.logoUrl && cfg.logoUrl !== DEFAULT_LOGO_URL && !uploadedLogo(cfg.logoUrl))
    throw new Error(
      `INSTALL_LOGO_URL must be ${DEFAULT_LOGO_URL} (the shipped default) ` +
      "or an uploaded logo path (/uploads/logo/<file>); other values are " +
      "not honoured by the app.");
  if (cfg.footerLogoUrl && cfg.footerLogoUrl !== DEFAULT_FOOTER_LOGO_URL &&
      !uploadedLogo(cfg.footerLogoUrl))
    throw new Error(
      `INSTALL_FOOTER_LOGO_URL must be ${DEFAULT_FOOTER_LOGO_URL} (the ` +
      "shipped default) or an uploaded logo path (/uploads/logo/<file>); " +
      "other values are not honoured by the app.");
  if (cfg.headerLayout && !HEADER_LAYOUTS.includes(cfg.headerLayout))
    throw new Error(`INSTALL_HEADER_LAYOUT must be one of: ${HEADER_LAYOUTS.join(", ")}.`);
  if (cfg.footerLayout && !FOOTER_LAYOUTS.includes(cfg.footerLayout))
    throw new Error(`INSTALL_FOOTER_LAYOUT must be one of: ${FOOTER_LAYOUTS.join(", ")}.`);
  if (cfg.notificationFromEmail &&
      (!emailOk(cfg.notificationFromEmail) || cfg.notificationFromEmail.length > 254))
    throw new Error("INSTALL_NOTIFICATION_FROM_EMAIL must be a valid email address.");
  if (cfg.notificationFromName &&
      (cfg.notificationFromName.length > 80 || /[<>"\r\n]/.test(cfg.notificationFromName)))
    throw new Error("INSTALL_NOTIFICATION_FROM_NAME must be 80 characters or fewer and contain no <, > or quotes.");

  const zoomParts = [cfg.zoomAccountId, cfg.zoomClientId, cfg.zoomClientSecret]
    .filter(Boolean).length;
  if (zoomParts !== 0 && zoomParts !== 3)
    throw new Error("Zoom needs all three of account ID, client ID and client secret, or none of them.");
  if (cfg.zoomAccountId.length > ZOOM_LIMITS.accountId)
    throw new Error(`Zoom account ID must be ${ZOOM_LIMITS.accountId} characters or fewer.`);
  if (cfg.zoomClientId.length > ZOOM_LIMITS.clientId)
    throw new Error(`Zoom client ID must be ${ZOOM_LIMITS.clientId} characters or fewer.`);
  if (cfg.zoomClientSecret.length > ZOOM_LIMITS.clientSecret)
    throw new Error(`Zoom client secret must be ${ZOOM_LIMITS.clientSecret} characters or fewer.`);
  if (zoomParts === 3 && !cfg.zoomEncryptionKey)
    throw new Error("ZOOM_CONFIG_ENCRYPTION_KEY must be set to store the Zoom client secret.");

  return cfg;
}

/* Mirror lib/account-settings.ts usernameBaseFromEmail (3-30 chars,
 * starting alphanumeric; the username is the profile address). */
export function usernameBaseFromEmail(email) {
  let base = String(email || "")
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, 24)
    .replace(/[._-]+$/, "");
  if (base.length < 3) base = (base + "member").slice(0, 24);
  return base;
}

/* Mirror lib/profile-url.ts RESERVED_PROFILE_SLUGS. */
export const RESERVED_PROFILE_SLUGS = new Set([
  "admin", "admin-login", "api", "uploads", "images", "css", "js",
  "login", "register", "forgot-password", "reset-password",
  "favicon.ico", "robots.txt", "sitemap.xml",
  "blog", "townhall", "forum", "forums", "meetings", "projects",
  "member-profile", "account-settings", "privacy", "terms-of-service",
  "cookie-policy", "support", "help", "www", "webhosting", "coop",
  "about-us", "account-deactivation", "blog-post",
  "board-meetings", "board-meetings-roberts-rules-ai-assistant",
  "cookie-policy-public", "cooperative-webhosting", "documentation",
  "expert-search", "forum-thread", "how-townhall-works",
  "index", "individual-petition-page",
  "inverted-project-management-system",
  "inverted-project-management-system-backlogs",
  "inverted-project-management-system-releases",
  "inverted-project-management-system-reports",
  "member-profile-experience", "member-profile-voting-history",
  "notifications", "privacy-public", "privacy-settings",
  "project-management-individual-page", "roadmap-and-priorities",
  "security", "terms-of-service-public", "vote-history",
  "what-is-townhall",
]);

/* The sample admin identity prisma/seed.ts creates (userDefs[0] plus
 * its profileExtras). Only fields still holding these exact values
 * are cleared, so a customised profile is never wiped. */
export const SEEDED_ADMIN_NAME = "Brian Modansky";
export const SEEDED_ADMIN_PROFILE = {
  username: "DavinciEffect",
  avatar: "/images/avatar-brian.jpg",
  title: "Cooperative Founder",
  location: "Austin, TX",
  bio: "Founder of the TownHall cooperative and TownHall.",
  experience: "Web hosting, cooperative governance, and community building.",
  phone: "+1 (512) 555-0101",
  country: "United States of America",
  language: "English",
  website: "https://webhosting.coop",
  githubUrl: "https://github.com/WebHostingCoopTeam/",
  facebookUrl: "https://facebook.com/webhostingcoop",
  xUrl: "https://x.com/webhostingcoop",
  linkedinUrl: "https://www.linkedin.com/company/webhostingcoop",
  redditUrl: "https://www.reddit.com/r/webhostingcoop",
  profileUrl: "brian-modansky",
  coverPhoto: "/images/member-profile-cover.jpg",
  experienceParagraph:
    "I founded TownHall so members own the hosting they depend on, and TownHall so every member gets a vote in how it runs.",
  expertTags: JSON.stringify(
    ["Cooperative Governance", "Web Hosting", "Community Building"]),
  galleryPhotos: ["/images/hero-added-new-servers.jpg", "/images/blog-meeting.jpg"],
  portfolioUrl: "https://webhosting.coop",
};

export function isSeededAdminProfile(user) {
  if (!user) return false;
  return user.username === SEEDED_ADMIN_PROFILE.username ||
    user.avatar === SEEDED_ADMIN_PROFILE.avatar ||
    user.profileUrl === SEEDED_ADMIN_PROFILE.profileUrl ||
    (user.name === SEEDED_ADMIN_NAME && user.bio === SEEDED_ADMIN_PROFILE.bio);
}

const sameValue = (a, b) => Array.isArray(b)
  ? Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i])
  : a === b;

/**
 * Profile fields to clear on the seeded admin row when the real
 * administrator is someone else. Username is handled separately (it
 * is re-derived, not nulled). Returns {} when nothing seeded remains.
 */
export function seededProfileClearData(user) {
  const data = {};
  for (const [field, seeded] of Object.entries(SEEDED_ADMIN_PROFILE)) {
    if (field === "username") continue;
    if (sameValue(user?.[field], seeded))
      data[field] = field === "avatar" ? "/images/avatar-default.svg" : null;
  }
  return data;
}

/* Mirror lib/zoom.ts encryptionKey()/encryptZoomSecret() exactly. */
export function encryptZoomSecret(plaintext, rawKeyValue) {
  const rawKey = String(rawKeyValue || "").trim();
  if (!rawKey) throw new Error("ZOOM_CONFIG_ENCRYPTION_KEY must be set to store the Zoom client secret.");
  const b64 = Buffer.from(rawKey, "base64");
  const key = /^[0-9a-fA-F]{64}$/.test(rawKey) ? Buffer.from(rawKey, "hex")
    : b64.length === 32 &&
        b64.toString("base64").replace(/=+$/, "") === rawKey.replace(/=+$/, "") ? b64
    : crypto.createHash("sha256").update(rawKey).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext).trim(), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"),
    ct.toString("base64url")].join(":");
}

async function uniqueUsername(prisma, email, excludeUserId) {
  const base = usernameBaseFromEmail(email);
  let username = base;
  for (let n = 2; n < 100; n++) {
    const other = (row) => row && row.id !== excludeUserId;
    const taken = RESERVED_PROFILE_SLUGS.has(username.toLowerCase()) ||
      other(await prisma.user.findUnique({
        where: { username }, select: { id: true } }).catch(() => null)) ||
      other(await prisma.user.findUnique({
        where: { profileUrl: username }, select: { id: true } }).catch(() => null));
    if (!taken) return username;
    username = `${base}${n}`.slice(0, 30);
  }
  return `${base}${crypto.randomInt(100, 100000)}`.slice(0, 30);
}

export async function applyInstallSettings(cfg, prisma, bcrypt, log = console.log) {
  const setExplicit = (key, value) => prisma.siteSetting.upsert({
    where: { key }, create: { key, value }, update: { value } });

  // 1. Full default settings, create-only (no-seed installs get the
  //    same defaults the seed creates; existing values win).
  let created = 0;
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = await prisma.siteSetting.findUnique({ where: { key } });
    if (!existing) { await prisma.siteSetting.create({ data: { key, value } }); created++; }
  }
  if (created) log(`Created ${created} default site setting(s).`);

  // 2. Explicit installer choices overwrite.
  if (cfg.siteName) await setExplicit("site_name", cfg.siteName);
  if (cfg.notificationFromEmail)
    await setExplicit("notification_from_email", cfg.notificationFromEmail);
  if (cfg.notificationFromName)
    await setExplicit("notification_from_name", cfg.notificationFromName);

  if (cfg.logoUrl || cfg.footerLogoUrl) {
    const row = await prisma.siteSetting.findUnique({ where: { key: "style_settings" } });
    let styles = {};
    try { styles = JSON.parse(row?.value || "{}"); } catch { styles = {}; }
    const next = {
      preset: "townhall-blue", primary: "#2e7cc0", accent: "#f59e0b",
      font: "poppins", ...styles,
    };
    if (cfg.logoUrl) next.logoUrl = cfg.logoUrl;
    if (cfg.footerLogoUrl) next.footerLogoUrl = cfg.footerLogoUrl;
    else if (cfg.logoUrl)
      // Uploaded logo is used in header AND footer; the shipped
      // TownHall logo keeps its paired footer variant. Same result
      // whether demo data was seeded or not.
      next.footerLogoUrl = cfg.logoUrl === DEFAULT_LOGO_URL
        ? DEFAULT_FOOTER_LOGO_URL : cfg.logoUrl;
    await setExplicit("style_settings", JSON.stringify(next));
  }

  if (cfg.companyName || cfg.headerLayout || cfg.footerLayout) {
    const row = await prisma.siteSetting.findUnique(
      { where: { key: "header_footer_layout" } });
    let hf = {};
    try { hf = JSON.parse(row?.value || "{}"); } catch { hf = {}; }
    const next = { navigation: "horizontal", ...hf };
    if (cfg.headerLayout) next.header = cfg.headerLayout;
    if (cfg.footerLayout) next.footer = cfg.footerLayout;
    if (cfg.companyName) {
      next.companyName = cfg.companyName;
      next.companyNameExplicit = true;
    }
    await setExplicit("header_footer_layout", JSON.stringify(next));
  }

  // 3. Administrator.
  if (cfg.adminEmail) {
    const existing = await prisma.user.findUnique({ where: { email: cfg.adminEmail } });
    if (existing && cfg.mode === "upgrade") {
      log(`Administrator ${cfg.adminEmail} already exists — password and profile left unchanged (upgrade).`);
    } else if (existing) {
      const data = {
        name: cfg.adminName,
        passwordHash: await bcrypt.hash(cfg.adminPassword, 10),
        role: "ADMIN", status: "ACTIVE",
      };
      if (isSeededAdminProfile(existing) && cfg.adminName !== SEEDED_ADMIN_NAME) {
        Object.assign(data, seededProfileClearData(existing));
        data.username = await uniqueUsername(prisma, cfg.adminEmail, existing.id);
        log("Cleared the sample demo profile from the administrator account.");
      } else if (!existing.username) {
        data.username = await uniqueUsername(prisma, cfg.adminEmail, existing.id);
      }
      await prisma.user.update({ where: { id: existing.id }, data });
      log(`Administrator ${cfg.adminEmail} updated.`);
    } else {
      if (!cfg.adminPassword)
        throw new Error(
          `Administrator ${cfg.adminEmail} does not exist yet and no ` +
          "INSTALL_ADMIN_PASSWORD was provided to create it.");
      await prisma.user.create({
        data: {
          name: cfg.adminName, email: cfg.adminEmail,
          username: await uniqueUsername(prisma, cfg.adminEmail, null),
          passwordHash: await bcrypt.hash(cfg.adminPassword, 10),
          role: "ADMIN", status: "ACTIVE",
          avatar: "/images/avatar-default.svg",
          settings: { create: {} },
        },
      });
      log(`Administrator ${cfg.adminEmail} created.`);
    }
  }

  // 4. Zoom (all-three-or-none was validated in parseInstallEnv).
  //    A failure here fails the install step visibly — the wizard
  //    log must never claim Zoom was stored when it was not.
  if (cfg.zoomAccountId && cfg.zoomClientId && cfg.zoomClientSecret) {
    const enc = encryptZoomSecret(cfg.zoomClientSecret, cfg.zoomEncryptionKey);
    await prisma.zoomConfig.upsert({
      where: { id: 1 },
      create: { id: 1, enabled: true, accountId: cfg.zoomAccountId,
        clientId: cfg.zoomClientId, clientSecretEncrypted: enc },
      update: { enabled: true, accountId: cfg.zoomAccountId,
        clientId: cfg.zoomClientId, clientSecretEncrypted: enc },
    });
    log("Zoom configuration stored (client secret encrypted).");
  }
}

/** DATABASE_URL from .env file text. Last occurrence wins (like
 *  dotenv), an optional `export` prefix is allowed, one layer of
 *  single/double quotes is stripped, and unescaping covers only
 *  `\$` (plus `\n`/`\r` inside double quotes); every other
 *  backslash is preserved. The migration rename shim carries a
 *  standalone copy of this parser — keep the two in step.
 *  Exported for tests. */
export function parseDatabaseUrl(envText) {
  let out = "";
  for (const line of String(envText || "").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?DATABASE_URL\s*=(.*)$/.exec(line);
    if (!m) continue;
    let v = m[1].trim();
    if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
      v = v.slice(1, -1).replace(/\\(.)/g,
        (s, c) => c === "n" ? "\n" : c === "r" ? "\r" : c === "$" ? "$" : s);
    } else if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
      v = v.slice(1, -1);
    } else {
      v = v.replace(/\\\$/g, "$");
    }
    out = v;
  }
  return out;
}

async function main() {
  const cfg = parseInstallEnv(process.env);
  // The CLI installers rely on ./.env for DATABASE_URL. Read it
  // explicitly instead of relying on Prisma's own .env lookup,
  // which resolves relative to the generated client — wrong when
  // node_modules is symlinked/shared, and silently picks up a
  // different project's .env. The graphical installer passes
  // DATABASE_URL in the environment, which always wins.
  let databaseUrl = process.env.DATABASE_URL || "";
  if (!databaseUrl) {
    const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
    try {
      databaseUrl = parseDatabaseUrl(
        fs.readFileSync(path.join(root, ".env"), "utf8"));
    } catch { /* no .env — Prisma reports the missing URL */ }
  }
  const { PrismaClient } = await import("@prisma/client");
  const bcrypt = (await import("bcryptjs")).default;
  const prisma = databaseUrl
    ? new PrismaClient({ datasources: { db: { url: databaseUrl } } })
    : new PrismaClient();
  try {
    await applyInstallSettings(cfg, prisma, bcrypt);
    console.log("Install settings applied.");
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message || String(e)); process.exit(1); });
}
