import { createHash, randomBytes } from "crypto";
import { BASE_PATH } from "@/lib/base-path";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import { parseSkills } from "./skills";
import { ApiError } from "./api";
import { clientIp } from "./rate-limit";
import { decryptTotpSecret, verifyTotp } from "./totp";
import { hashRecoveryCode } from "./account-settings";
import { sendMail } from "./mail";
import { configuredOrigin } from "./site-origin";

export const SESSION_COOKIE = "th_session";
const SESSION_DAYS = 30;
export const ADMIN_ROLES = ["ADMIN", "BOARD", "MODERATOR"] as const;

export type SessionUser = {
  id: number; name: string; email: string; role: string; status: string;
  title: string | null; bio: string | null; experience: string | null;
  location: string | null; website: string | null; avatar: string | null; twoFactorEnabled: boolean; twoFactorSecret?: string | null;
  // Account-settings fields (migration 11); optional so older rows /
  // test fixtures without them still type-check.
  username?: string | null; phone?: string | null;
  emailVerifiedAt?: Date | null;
  country?: string | null; language?: string | null; githubUrl?: string | null;
  createdAt: Date;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
export async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 10);
}
export async function verifyPassword(pw: string, hash: string): Promise<boolean> {
  // Bound bcrypt input: new passwords are <=72 bytes, so anything
  // vastly longer can never match and only burns CPU.
  if (typeof pw !== "string" || pw.length > 1024) return false;
  return bcrypt.compare(pw, hash).catch(() => false);
}

// Precomputed bcrypt hash of a random throwaway value. Verifying
// against it when an account does not exist keeps sign-in timing from
// revealing whether the identity is registered.
const DUMMY_PASSWORD_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
export async function verifyPasswordOrDummy(
  pw: string,
  hash: string | null | undefined,
): Promise<boolean> {
  return verifyPassword(pw, hash || DUMMY_PASSWORD_HASH);
}

/** New-password policy shared by register/reset/change/admin-set. */
export function assertPasswordPolicy(password: string): void {
  if (password.length < 8) {
    throw new ApiError(400, "Password must be at least 8 characters");
  }
  // bcrypt only uses the first 72 bytes; reject longer passwords
  // instead of silently ignoring the rest.
  if (new TextEncoder().encode(password).length > 72) {
    throw new ApiError(400, "Password must be 72 bytes or fewer");
  }
}

export function cookieToken(req: Request): string | null {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === SESSION_COOKIE) {
      // A malformed % escape in a cookie must not 500 every request.
      try { return decodeURIComponent(rest.join("=")) || null; }
      catch { return rest.join("=") || null; }
    }
  }
  return null;
}

export async function getSession(req: Request) {
  const token = cookieToken(req);
  if (!token) return null;
  const session = await prisma.loginSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.user.status === "DEACTIVATED" || session.user.status === "SUSPENDED") return null;
  // Admin-panel sessions idle-expire at the configured session
  // timeout, whichever login issued them.
  if ((ADMIN_ROLES as readonly string[]).includes(session.user.role)) {
    const timeoutMin = Number(await siteSetting("session_timeout_minutes").catch(() => null));
    const idleMs = (Number.isFinite(timeoutMin) && timeoutMin >= 15
      ? Math.min(timeoutMin, 480) : 480) * 60_000;
    if (Date.now() - new Date(session.lastSeenAt).getTime() > idleMs) return null;
  }
  if (Date.now() - new Date(session.lastSeenAt).getTime() > 5 * 60_000) {
    await prisma.loginSession.update({
      where: { id: session.id }, data: { lastSeenAt: new Date() },
    }).catch(() => undefined);
  }
  return session;
}

export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const session = await getSession(req).catch(() => null);
  return session ? (session.user as SessionUser) : null;
}

export async function requireUser(req: Request): Promise<SessionUser> {
  const user = await getSessionUser(req);
  if (!user) throw new ApiError(401, "You must be signed in");
  return user;
}

/** Signed-in and not suspended (for voting / commenting / submitting). */
export async function requireActiveUser(req: Request): Promise<SessionUser> {
  const user = await requireUser(req);
  if (user.status === "SUSPENDED") throw new ApiError(403, "Your account is suspended");
  return user;
}

export async function siteSetting(key: string): Promise<string | null> {
  const row = await prisma.siteSetting.findUnique({ where: { key } }).catch(() => null);
  return row ? row.value : null;
}
export async function siteSettingOn(key: string, fallback = false): Promise<boolean> {
  const v = await siteSetting(key);
  if (v === null) return fallback;
  return v === "true" || v === "1" || v === "on";
}

/** Maintenance mode toggle (admin/settings.html): non-admins are turned away. */
export async function assertNotMaintenance(user: SessionUser | null): Promise<void> {
  if (user && (ADMIN_ROLES as readonly string[]).includes(user.role)) return;
  if (await siteSettingOn("maintenance_mode", false)) {
    throw new ApiError(503, "TownHall is temporarily down for maintenance");
  }
}

/**
 * Admin access, optionally gated by the role-permission matrix
 * (admin/roles.html). ADMIN always passes; other roles need an allowed
 * RolePermission row for `permission`. The "Two-Factor Required for
 * Admins" site toggle blocks admin access until the user enables 2FA
 * (they can still sign in and enable it on security.html).
 */
export async function requireAdmin(req: Request, permission?: string): Promise<SessionUser> {
  const user = await requireUser(req);
  if (user.status === "SUSPENDED") throw new ApiError(403, "Your account is suspended");
  const isAdminRole = (ADMIN_ROLES as readonly string[]).includes(user.role);
  // A permission-matrix row alone never makes a MEMBER an admin-panel
  // user; the account must also hold an admin-panel role.
  if (!isAdminRole) throw new ApiError(403, "Admin access required");
  if (user.role !== "ADMIN") {
    if (permission) {
      const row = await prisma.rolePermission.findUnique({
        where: { role_permission: { role: user.role as never, permission } },
      }).catch(() => null);
      if (!row || !row.allowed) {
        throw new ApiError(403, `Your role does not have the "${permission}" permission`);
      }
    }
  }
  if (isAdminRole && !(user.twoFactorEnabled && user.twoFactorSecret) &&
      await siteSettingOn("two_factor_required_for_admins", false)) {
    throw new ApiError(403, "Two-factor authentication is required for admins — enable it on the Security page");
  }
  return user;
}

/**
 * Role-permission matrix check. ADMIN always passes ("admins too");
 * every other role needs an allowed RolePermission row. Used for
 * Forums > Add a New Category, gated on the "moderate_comments"
 * (moderate) permission.
 */
export async function hasPermission(
  user: SessionUser | null,
  permission: string,
): Promise<boolean> {
  if (!user || user.status === "SUSPENDED" || user.status === "DEACTIVATED") return false;
  if (user.role === "ADMIN") return true;
  const row = await prisma.rolePermission.findUnique({
    where: { role_permission: { role: user.role as never, permission } },
  }).catch(() => null);
  return Boolean(row?.allowed);
}

export async function createSession(userId: number, req: Request, remember = true, maxAgeSeconds?: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await prisma.loginSession.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      userAgent: (req.headers.get("user-agent") || "").slice(0, 512) || undefined,
      ipAddress: clientIp(req).slice(0, 64),
      expiresAt: new Date(Date.now() + (maxAgeSeconds ?? (remember ? SESSION_DAYS : 1) * 24 * 3600) * 1000),
    },
  });
  return token;
}

function cookieSecure(req?: Request): string {
  // A configured https origin (APP_URL/SITE_URL/TOWNHALL_DOMAIN)
  // always gets Secure, whatever a spoofable x-forwarded-proto says.
  // Otherwise Secure only over HTTPS, so local http:// development
  // logins still persist.
  if (configuredOrigin()?.startsWith("https://")) return "; Secure";
  const proto = (req?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    (req ? new URL(req.url).protocol.replace(":", "") : "")).toLowerCase();
  return proto === "https" ? "; Secure" : "";
}
export function sessionCookieHeader(token: string, req?: Request, remember = true, maxAgeSeconds?: number): string {
  const maxAge = maxAgeSeconds ?? (remember ? SESSION_DAYS : 1) * 24 * 3600;
  const secure = cookieSecure(req);
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=${BASE_PATH || "/"}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
export function clearCookieHeader(req?: Request): string {
  const secure = cookieSecure(req);
  return `${SESSION_COOKIE}=; Path=${BASE_PATH || "/"}; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export async function destroySession(req: Request): Promise<void> {
  const token = cookieToken(req);
  if (!token) return;
  await prisma.loginSession.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function audit(
  userId: number | null,
  action: string,
  target?: string,
  details?: unknown,
  req?: Request,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      userId: userId ?? undefined,
      action,
      target,
      details: details === undefined ? undefined : typeof details === "string" ? details : JSON.stringify(details),
      ipAddress: req ? clientIp(req) : undefined,
    },
  }).catch(() => undefined);
}

/**
 * The signed-in member's own record (auth/me, login, me/profile) and
 * the admin member views. Includes the private account-settings
 * fields (phone/country/language) — never use this for another
 * member's public profile; that is /api/members/:id, which applies
 * the privacy settings per field.
 */
/* Skills live in the expertTags column (see lib/skills.ts); the
   legacy Account Settings comma list in `experience` is the
   fallback until the next skills save. */

export function publicUser(u: SessionUser | Record<string, unknown>) {
  const x = u as Record<string, unknown>;
  return {
    id: x.id, name: x.name, email: x.email, role: x.role, status: x.status,
    username: x.username ?? null, phone: x.phone ?? null,
    country: x.country ?? null, language: x.language ?? null,
    title: x.title ?? null, bio: x.bio ?? null, experience: x.experience ?? null,
    location: x.location ?? null, website: x.website ?? null, avatar: x.avatar ?? null,
    githubUrl: x.githubUrl ?? null,
    facebookUrl: x.facebookUrl ?? null, xUrl: x.xUrl ?? null,
    linkedinUrl: x.linkedinUrl ?? null, redditUrl: x.redditUrl ?? null,
    profileUrl: x.profileUrl ?? null, portfolioUrl: x.portfolioUrl ?? null, coverPhoto: x.coverPhoto ?? null,
    companyLogo: x.companyLogo ?? null,
    aboutVideo: x.aboutVideo ?? null,
    experienceParagraph: x.experienceParagraph ?? null,
    expertTags: parseSkills(x.expertTags, x.experience),
    skills: parseSkills(x.expertTags, x.experience),
    galleryPhotos: Array.isArray(x.galleryPhotos) ? x.galleryPhotos : [],
    employmentHistory: Array.isArray(x.employmentHistory) ? x.employmentHistory : [],
    twoFactorEnabled: Boolean(x.twoFactorEnabled), createdAt: x.createdAt,
    emailVerified: Boolean(x.emailVerifiedAt),
  };
}

/**
 * Sign-in identity lookup: the login form takes "E-mail or Username".
 * Usernames cannot contain "@", so an identity with one is an email.
 * Both columns are unique; MySQL's case-insensitive collation makes
 * the username match case-insensitive (identity is lower-cased by
 * the caller, emails are stored lower-cased).
 */
export async function findUserByIdentity(identity: string) {
  if (identity.includes("@")) {
    return prisma.user.findUnique({ where: { email: identity } });
  }
  return (
    // `as never`: username is migration 11; the generated client in
    // some sandboxes predates it (prisma generate needs network).
    (await prisma.user.findUnique({ where: { username: identity } as never })) ??
    prisma.user.findUnique({ where: { email: identity } })
  );
}

// Notification type -> admin template key + recipient preference field.
// Both toggles gate delivery: a disabled template (admin/notifications.html)
// or a recipient preference switched off (notifications.html) stops it.
const NOTIFY_GATES: Record<string, { template: string; pref: string }> = {
  petition_submitted: { template: "new_petitions", pref: "notifyNewPetitions" },
  comment: { template: "petition_comments", pref: "notifyPetitionComments" },
  comment_reply: { template: "comment_replies", pref: "notifyCommentReplies" },
  vote: { template: "new_votes", pref: "notifyNewVotes" },
  voting_deadline: { template: "voting_deadlines", pref: "notifyVotingDeadlines" },
  petition_status: { template: "board_decisions", pref: "notifyBoardDecisions" },
  meeting: { template: "meeting_announcements", pref: "notifyMeetingAnnouncements" },
  roadmap: { template: "roadmap_changes", pref: "notifyRoadmapChanges" },
  project: { template: "project_updates", pref: "notifyProjectUpdates" },
  mention: { template: "member_mentions", pref: "notifyMemberMentions" },
};

async function notificationAllowed(userId: number, type: string): Promise<boolean> {
  const gate = NOTIFY_GATES[type];
  if (!gate) return true;
  const [template, settings] = await Promise.all([
    prisma.notificationTemplate.findUnique({ where: { key: gate.template } }).catch(() => null),
    prisma.userSettings.findUnique({ where: { userId } }).catch(() => null),
  ]);
  if (template && !template.enabled) return false;
  if (settings) {
    // "Disable Notifications" (account-deactivation.html) stops all alerts.
    if (settings.emailNotifications === false) return false;
    if ((settings as Record<string, unknown>)[gate.pref] === false) return false;
  }
  return true;
}

export async function notify(userId: number, type: string, title: string, body?: string, link?: string) {
  if (!(await notificationAllowed(userId, type).catch(() => true))) return;
  await prisma.notification.create({ data: { userId, type, title, body, link } }).catch(() => undefined);
  /* Email channel: when the template for this type includes Email,
     also send a real email from the system email configured in
     Admin > Notifications (administrator fallback when blank; HTML,
     settings logo top-centred). Fire-and-forget: a slow/absent mail
     transport must never block or fail the action that triggered
     the notification. */
  void (async () => {
    const gate = NOTIFY_GATES[type];
    if (!gate) return;
    const template = await prisma.notificationTemplate
      .findUnique({ where: { key: gate.template } }).catch(() => null);
    if (!template || !template.enabled || !/email/i.test(template.channel || "")) return;
    const user = await prisma.user.findUnique({
      where: { id: userId }, select: { email: true, status: true },
    }).catch(() => null);
    if (!user || user.status !== "ACTIVE" || !user.email) return;
    const origin = configuredOrigin();
    await sendMail({
      to: [user.email],
      subject: title,
      text: body || title,
      origin,
      linkUrl: link && origin
        ? `${origin}${BASE_PATH && link.startsWith("/") && !link.startsWith(BASE_PATH + "/") ? BASE_PATH : ""}${link.startsWith("/") ? "" : "/"}${link}`
        : null,
      linkLabel: "View in TownHall",
    });
  })().catch(() => undefined);
}
export async function notifyAdmins(type: string, title: string, body?: string, link?: string) {
  // Site toggles (admin/settings.html): New Petition Alerts / Moderation Alerts.
  if (type === "petition_submitted" && !(await siteSettingOn("new_petition_alerts", true))) return;
  if ((type === "comment_flagged" || type === "moderation") &&
      !(await siteSettingOn("moderation_alerts", true))) return;
  const admins = await prisma.user.findMany({
    where: { role: { in: [...ADMIN_ROLES] }, status: "ACTIVE" }, select: { id: true },
  });
  for (const a of admins) {
    await notify(a.id, type, title, body, link);
  }
}

/**
 * Second-factor check at sign-in. Only enforced when the user has
 * completed TOTP enrollment (enabled flag + stored secret); the old
 * self-asserted flag alone never counts. A backup recovery code is
 * accepted once and consumed.
 */
// In-process replay guard: a TOTP code is valid for up to ~90s
// (±1 step); without this, a captured code could sign in repeatedly
// inside that window. Keyed by user + code hash, kept 2 minutes.
// (Multi-process deployments: each process has its own guard, like
// the rate limiter — a backstop, noted in the security docs.)
const usedTotpCodes = new Map<string, number>();
export function claimTotpCode(userId: number, code: string): boolean {
  const now = Date.now();
  if (usedTotpCodes.size > 5000) {
    for (const [k, exp] of usedTotpCodes) if (exp <= now) usedTotpCodes.delete(k);
  }
  const key = `${userId}:${hashToken(code)}`;
  if ((usedTotpCodes.get(key) ?? 0) > now) return false;
  usedTotpCodes.set(key, now + 2 * 60_000);
  return true;
}

export async function assertSecondFactor(
  user: { id: number; twoFactorEnabled: boolean; twoFactorSecret?: string | null },
  code: string,
): Promise<void> {
  if (!user.twoFactorEnabled) return;
  // Enabled flag with no stored secret is a legacy/self-asserted
  // state (older seeds set the flag without enrollment): there is
  // no secret to verify against, so clear the stale flag instead
  // of either locking the account out or leaving a phantom "2FA on"
  // state that other checks might trust.
  if (!user.twoFactorSecret) {
    await prisma.user.update({
      where: { id: user.id }, data: { twoFactorEnabled: false },
    }).catch(() => undefined);
    await prisma.userSettings.updateMany({
      where: { userId: user.id }, data: { twoFactorEnabled: false },
    }).catch(() => undefined);
    return;
  }
  const secret = decryptTotpSecret(user.twoFactorSecret);
  if (secret && verifyTotp(secret, code)) {
    if (claimTotpCode(user.id, code.replace(/\s/g, ""))) return;
    throw new ApiError(401,
      "That two-factor code has already been used. Wait for the next " +
      "code from your authenticator app and try again.", "TOTP_REQUIRED");
  }
  if (code) {
    const recovery = (prisma as unknown as {
      recoveryCode: {
        updateMany: (args: unknown) => Promise<{ count: number }>;
      };
    }).recoveryCode;
    const claimed = await recovery.updateMany({
      where: { userId: user.id, codeHash: hashRecoveryCode(code), usedAt: null },
      data: { usedAt: new Date() },
    }).catch(() => ({ count: 0 }));
    if (claimed.count === 1) return;
  }
  throw new ApiError(
    401,
    code
      ? "That two-factor code is incorrect. Enter the current 6-digit code from your authenticator app, or a backup recovery code."
      : "Two-factor authentication is enabled on this account. Enter the 6-digit code from your authenticator app to finish signing in.",
    "TOTP_REQUIRED",
  );
}
