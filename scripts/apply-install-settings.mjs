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
 *   INSTALL_NOTIFICATION_FROM_EMAIL  System email address — the
 *                                    default From for ALL TownHall
 *                                    email — stored as SiteSetting
 *                                    notification_from_email. Should be
 *                                    on the site's own domain
 *                                    (SPF/DKIM/DMARC); editable later
 *                                    in Admin > Notifications. When
 *                                    blank, the administrator email
 *                                    becomes the system email (an
 *                                    existing saved system email is
 *                                    never overwritten), so mail is
 *                                    never sent from a blank From.
 *   INSTALL_NOTIFICATION_FROM_NAME   System email display name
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
  // Support ticket system (Admin > SUPPORT > Ticket System
  // Settings). adminNotificationEmail starts blank: ticket mail
  // falls back to the earliest ADMIN account until an address is
  // saved there. Keep in step with lib/tickets.ts / prisma/seed.ts.
  ticket_system_settings: JSON.stringify({
      "enabled": true,
      "clientFormIntegration": true,
      "adminNotificationEmail": "",
      "fromEmail": "",
      "fromName": "",
      "emailLogoMode": "default",
      "emailLogoUrl": "",
      "signature": "<p>Thank you,<br>{site_name} Support</p>",
      "notifyAdminOnCreate": true,
      "notifyRequesterOnCreate": true,
      "notifyRequesterOnReply": true,
      "autoReplyEnabled": true,
      "allowPublicSubmissions": true,
      "referencePrefix": "TH-",
      "departments": [
          "General Support",
          "Account Help",
          "Technical Support",
          "Billing",
          "Moderation"
      ],
      "defaultDepartment": "General Support",
      "defaultPriority": "NORMAL",
      "defaultStatus": "OPEN",
      "slaFirstResponseHours": 24,
      "slaResolutionHours": 72,
      "autoReplySubject": "We received your request [{ticket_reference}]",
      "autoReplyBody": "Hello {requester_name},\n\nThank you for contacting us. Your support ticket {ticket_reference} has been created and our team will reply as soon as possible. Please keep your reference number for your records.\n\nSubject: {subject}\nDepartment: {department}\nPriority: {priority}",
      "adminNotificationSubject": "New support ticket [{ticket_reference}] {subject}",
      "requesterConfirmationSubject": "Your support ticket [{ticket_reference}] {subject}",
      "replyNotificationSubject": "Reply to your support ticket [{ticket_reference}] {subject}",
      "emailTemplates": {
          "adminNewTicket": {
              "enabled": true,
              "subject": "New support ticket [{ticket_reference}] {subject}",
              "body": "<p>A new support ticket was submitted through <strong>{form_name}</strong> on {site_name}.</p><p>{form_data}</p><p><a href=\"{ticket_url}\">Open this ticket in List Tickets</a></p><p>Replying to this email replies to {requester_name} &lt;{requester_email}&gt;.</p>"
          },
          "requesterConfirmation": {
              "enabled": true,
              "subject": "We received your request [{ticket_reference}]",
              "body": "<p>Hello {requester_name},</p><p>Thank you for contacting {site_name}. Your support ticket <strong>{ticket_reference}</strong> has been created and our team will reply as soon as possible. Please keep your reference number for your records.</p><p>{form_data}</p>"
          },
          "requesterReply": {
              "enabled": true,
              "subject": "Reply to your support ticket [{ticket_reference}] {subject}",
              "body": "<p>Hello {requester_name},</p><p>There is a reply to your support ticket <strong>{ticket_reference}</strong> ({subject}). Its status is now <strong>{status}</strong>.</p><blockquote>{message}</blockquote><p>To reply, use the reply form on the support page with your reference number and email address, or reply to this email.</p>"
          },
          "statusChange": {
              "enabled": true,
              "subject": "Your support ticket [{ticket_reference}] is now {status}",
              "body": "<p>Hello {requester_name},</p><p>The status of your support ticket <strong>{ticket_reference}</strong> ({subject}) changed from <strong>{previous_status}</strong> to <strong>{status}</strong>.</p><p>{form_data}</p>"
          },
          "adminRequesterReply": {
              "enabled": true,
              "subject": "Member reply on ticket [{ticket_reference}] {subject}",
              "body": "<p>{requester_name} &lt;{requester_email}&gt; replied to support ticket <strong>{ticket_reference}</strong> ({subject}), now <strong>{status}</strong>.</p><blockquote>{message}</blockquote><p><a href=\"{ticket_url}\">Open this ticket in List Tickets</a></p>"
          },
          "adminAssignment": {
                "enabled": true,
                "subject": "Ticket assigned to you [{ticket_reference}] {subject}",
                "body": "<p>Hello {assignee},</p><p>{assigned_by} assigned support ticket <strong>{ticket_reference}</strong> ({subject}) to you on {site_name}.</p><p><strong>Member:</strong> {requester_name} &lt;{requester_email}&gt;<br><strong>Department:</strong> {department} &middot; <strong>Category:</strong> {category}<br><strong>Priority:</strong> {priority} &middot; <strong>Status:</strong> {status}</p><p><a href=\"{ticket_url}\">Open this ticket in List Tickets</a></p>"
          }
      }
  }),
  // Newsletter (Admin > NEWSLETTER > Newsletter Settings): reply
  // email defaults. Keep in step with lib/newsletter.ts
  // DEFAULT_NEWSLETTER_SETTINGS / prisma/seed.ts. Mailchimp itself
  // starts unconfigured (no MailchimpConfig row = disabled) until
  // an admin connects it in Newsletter Settings.
  newsletter_settings: JSON.stringify({
    enabled: true,
    replyEnabled: true,
    replySubject: "You're subscribed to the {site_name} newsletter",
    replyBody: "<p>Hello,</p><p>Thank you for subscribing to the <strong>{site_name}</strong> newsletter. We have added <strong>{email}</strong> to our email list, and you will now receive our latest news, announcements and updates by email.</p><p>You can unsubscribe at any time using the link below — no account or password is needed:</p><p><a href=\"{unsubscribe_url}\">Unsubscribe from the {site_name} newsletter</a></p><p>If you did not sign up for this newsletter, you can ignore this email or use the unsubscribe link above and we will remove your address.</p>",
  }),
  // System email display name default (seed value). The address
  // itself is an explicit installer choice / administrator-email
  // fallback below, never a baked-in default. Create-only, so an
  // admin's saved name is never overwritten; an explicit installer
  // name overwrites it in step 2.
  notification_from_name: "TownHall",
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

/* Default role-permission matrix — keep in step with prisma/seed.ts.
 * Created row-by-row, create-only: a no-demo-data install otherwise
 * has NO RolePermission rows, so BOARD/MODERATOR accounts would be
 * denied every permission-gated admin section (incl. the ticket and
 * newsletter permissions added with migrations 20-22) and the Roles
 * page would be empty; an upgrade likewise gains only the rows it
 * is missing. Existing (customised) rows are never overwritten. */
export const DEFAULT_ROLE_PERMISSIONS = (() => {
  const permissions = [
    "vote", "submit_petitions", "comment", "approve_petitions",
    "moderate_comments", "manage_members", "publish_blog_posts",
    "manage_meetings", "manage_projects", "view_reports",
    "manage_tickets", "manage_newsletter", "manage_settings",
    "manage_roles",
  ];
  const allowed = {
    ADMIN: permissions,
    BOARD: permissions.filter((p) => p !== "manage_roles"),
    MODERATOR: ["vote", "submit_petitions", "comment",
      "approve_petitions", "moderate_comments", "view_reports",
      "manage_tickets"],
    MEMBER: ["vote", "submit_petitions", "comment"],
  };
  return Object.entries(allowed).flatMap(([role, yes]) =>
    permissions.map((permission) => ({
      role, permission, allowed: yes.includes(permission) })));
})();

/* Default notification templates — keep in step with prisma/seed.ts.
 * Create-only for the same reason: without these rows a
 * no-demo-data install sends no notification email at all (the
 * mail gate requires an enabled template whose channel includes
 * Email) and Admin > Notifications lists no templates. */
export const DEFAULT_NOTIFICATION_TEMPLATES = [
  ["new_petitions", "New Petitions", "Email + in-app", "Petition submitted"],
  ["petition_comments", "Petition Comments", "Email + in-app", "Comment posted on followed petition"],
  ["comment_replies", "Replies to My Comments", "Email + in-app", "Reply posted"],
  ["new_votes", "New Votes", "In-app", "Vote cast"],
  ["voting_deadlines", "Voting Deadlines", "Email", "24 hours before deadline"],
  ["board_decisions", "Board Decisions", "Email + in-app", "Decision recorded"],
  ["meeting_announcements", "Meeting Announcements", "Email + in-app", "Meeting scheduled"],
  ["roadmap_changes", "Roadmap Changes", "Email + in-app", "Roadmap priority changed"],
  ["project_updates", "Project Updates", "Email + in-app", "Project status changed"],
  ["member_mentions", "Member Mentions", "Email + in-app", "Member mentioned you"],
].map(([key, name, channel, trigger]) => ({
  key, name, channel, trigger, enabled: true, subject: name,
  body: `TownHall notification: ${name.toLowerCase()}.`,
}));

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

  // 1b. Default role permissions + notification templates,
  //     create-only (see the constants above). Guarded so unit-test
  //     fakes / older clients without these models still run.
  if (prisma.rolePermission?.findUnique && prisma.rolePermission?.create) {
    let added = 0;
    for (const row of DEFAULT_ROLE_PERMISSIONS) {
      const existing = await prisma.rolePermission.findUnique({
        where: { role_permission: {
          role: row.role, permission: row.permission } } });
      if (!existing) { await prisma.rolePermission.create({ data: row }); added++; }
    }
    if (added) log(`Created ${added} default role permission(s).`);
  }
  if (prisma.notificationTemplate?.findUnique &&
      prisma.notificationTemplate?.create) {
    let added = 0;
    for (const row of DEFAULT_NOTIFICATION_TEMPLATES) {
      const existing = await prisma.notificationTemplate.findUnique({
        where: { key: row.key } });
      if (!existing) {
        await prisma.notificationTemplate.create({ data: row }); added++;
      }
    }
    if (added) log(`Created ${added} default notification template(s).`);
  }

  // 2. Explicit installer choices overwrite.
  if (cfg.siteName) await setExplicit("site_name", cfg.siteName);
  if (cfg.notificationFromEmail)
    await setExplicit("notification_from_email", cfg.notificationFromEmail);
  else if (cfg.adminEmail) {
    // System-email default (Brian 2026-12-19): a blank installer
    // system email falls back to the administrator email, stored
    // only when no valid system email is saved yet (upgrades keep
    // the admin's chosen address).
    const row = await prisma.siteSetting.findUnique({
      where: { key: "notification_from_email" } });
    if (!row || !emailOk((row.value || "").trim()))
      await setExplicit("notification_from_email", cfg.adminEmail);
  }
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
    } else if (v.length >= 2 &&
        ((v.startsWith("'") && v.endsWith("'")) ||
         (v.startsWith("`") && v.endsWith("`")))) {
      // Single/backtick quotes (envQuote writes them for values
      // containing double quotes/backslashes): only \$ unescapes.
      v = v.slice(1, -1).replace(/\\\$/g, "$");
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
