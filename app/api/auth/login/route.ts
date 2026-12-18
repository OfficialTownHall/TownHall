import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, rawStr, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { verifyPasswordOrDummy, createSession, sessionCookieHeader, publicUser, audit, siteSettingOn, siteSetting, ADMIN_ROLES, findUserByIdentity, assertSecondFactor, destroySession } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  const identity = str(body.identity || body.email || body.username).toLowerCase();
  const password = rawStr(body.password);
  rateLimitIp(req, "login", 30, 15 * 60_000, identity);
  if (!identity || !password) throw new ApiError(400, "Email/username and password are required");
  const user = await findUserByIdentity(identity); // email OR username
  if (!(await verifyPasswordOrDummy(password, user?.passwordHash)) || !user) {
    throw new ApiError(401, "Invalid email/username or password");
  }
  if (user.status === "SUSPENDED") throw new ApiError(403, "Your account is suspended");
  if (user.status === "DEACTIVATED") throw new ApiError(403, "This account has been deactivated");
  await assertSecondFactor(user as never, typeof body.totpCode === "string" ? body.totpCode : typeof body.twoFactorCode === "string" ? body.twoFactorCode : "");
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const remember = body.remember !== false && body.rememberMe !== false;
  let maxAgeSeconds: number | undefined;
  if ((ADMIN_ROLES as readonly string[]).includes(user.role)) {
    const timeoutMin = Number(await siteSetting("session_timeout_minutes").catch(() => null));
    maxAgeSeconds = (Number.isFinite(timeoutMin) && timeoutMin >= 15
      ? Math.min(timeoutMin, 480) : 480) * 60;
  }
  await destroySession(req).catch(() => undefined); // rotate: kill any presented session
  const token = await createSession(user.id, req, remember, maxAgeSeconds);
  // Login Notifications toggle (security.html) + admin Login alerts toggle.
  const settings = await prisma.userSettings.findUnique({ where: { userId: user.id } }).catch(() => null);
  if (settings?.loginAlerts !== false && await siteSettingOn("login_alerts", true)) {
    await prisma.notification.create({
      data: { userId: user.id, type: "login", title: "New sign-in",
        body: "Your account was signed in just now.", link: "/security.html" },
    }).catch(() => undefined);
  }
  await audit(user.id, "auth.login", `user:${user.id}`, undefined, req);
  return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookieHeader(token, req, remember, maxAgeSeconds) });
});
