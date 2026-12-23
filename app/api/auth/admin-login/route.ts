import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, rawStr, ApiError } from "@/lib/api";
import { rateLimitIp, checkIdentityLimit, recordIdentityFailure, clearIdentityLimit } from "@/lib/rate-limit";
import {
  verifyPasswordOrDummy, createSession, sessionCookieHeader, publicUser,
  audit, siteSettingOn, siteSetting, ADMIN_ROLES, findUserByIdentity, assertSecondFactor, destroySession,
} from "@/lib/auth";

/**
 * Dedicated administrator sign-in (templates/admin-login.html).
 *
 * Same credential check as POST /api/auth/login, but the role gate runs
 * BEFORE a session is created: only ADMIN / BOARD / MODERATOR accounts
 * (ADMIN_ROLES in lib/auth.ts — the same roles the /admin/* page gate and
 * requireAdmin() accept) get a session here. A member with correct
 * credentials is denied with a clear 403 and no cookie is issued, so the
 * admin login can never be used to obtain a session for a non-admin
 * account. Per-section permissions still apply afterwards via
 * requireAdmin(req, permission) on each /api/admin/* route.
 */
export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  const identity = str(body.identity || body.email || body.username).toLowerCase().slice(0, 254);
  const password = rawStr(body.password);
  rateLimitIp(req, "admin-login", 20, 15 * 60_000);
  if (identity) checkIdentityLimit("login", identity, 15, 15 * 60_000);
  if (!identity || !password) throw new ApiError(400, "Email/username and password are required");
  const user = await findUserByIdentity(identity); // email OR username
  if (!(await verifyPasswordOrDummy(password, user?.passwordHash)) || !user) {
    if (identity) recordIdentityFailure("login", identity, 15 * 60_000);
    throw new ApiError(401, "Invalid email/username or password");
  }
  if (user.status === "SUSPENDED") throw new ApiError(403, "Your account is suspended");
  if (user.status === "DEACTIVATED") throw new ApiError(403, "This account has been deactivated");
  if (!(ADMIN_ROLES as readonly string[]).includes(user.role)) {
    await audit(user.id, "auth.admin_login_denied", `user:${user.id}`,
      { role: user.role }, req);
    throw new ApiError(403,
      "This account does not have administrator access. Admin sign-in is " +
      "limited to Admin, Board, and Moderator accounts — please use the " +
      "member login instead.");
  }
  // Mirror requireAdmin(): when the "Two-Factor Required for Admins"
  // toggle is on, an admin without 2FA cannot enter the dashboard. They
  // can still sign in via the member login and enable it on security.html.
  if (!(user.twoFactorEnabled && (user as {twoFactorSecret?:string|null}).twoFactorSecret) &&
      await siteSettingOn("two_factor_required_for_admins", false)) {
    throw new ApiError(403,
      "Two-factor authentication is required for admins — sign in via the " +
      "member login and enable it on the Security page, then return here.");
  }
  try {
    await assertSecondFactor(user as never, typeof body.totpCode === "string" ? body.totpCode : typeof body.twoFactorCode === "string" ? body.twoFactorCode : "");
  } catch (e) {
    if (identity && (body.totpCode || body.twoFactorCode)) recordIdentityFailure("login", identity, 15 * 60_000);
    throw e;
  }
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const remember = body.remember !== false && body.rememberMe !== false;
  // Admin Settings > Session Timeout caps admin sessions (15 min–8 hrs).
  const timeoutMin = Number(await siteSetting("session_timeout_minutes").catch(() => null));
  const maxAgeSeconds = (Number.isFinite(timeoutMin) && timeoutMin >= 15
    ? Math.min(timeoutMin, 480) : 480) * 60;
  clearIdentityLimit("login", identity);
  await destroySession(req).catch(() => undefined); // rotate: kill any presented session
  const token = await createSession(user.id, req, remember, maxAgeSeconds);
  const settings = await prisma.userSettings.findUnique({ where: { userId: user.id } }).catch(() => null);
  if (settings?.loginAlerts !== false && await siteSettingOn("login_alerts", true)) {
    await prisma.notification.create({
      data: { userId: user.id, type: "login", title: "New admin sign-in",
        body: "Your account was signed in to the admin dashboard just now.", link: "/security.html" },
    }).catch(() => undefined);
  }
  await audit(user.id, "auth.admin_login", `user:${user.id}`, undefined, req);
  return json(
    { user: publicUser(user), redirect: "/admin/index.html" },
    200,
    { "Set-Cookie": sessionCookieHeader(token, req, remember, maxAgeSeconds) },
  );
});
