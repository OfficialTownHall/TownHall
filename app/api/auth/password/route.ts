import { prisma } from "@/lib/prisma";
import { handle, json, readBody, rawStr, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { requireUser, getSession, verifyPassword, hashPassword, assertPasswordPolicy, audit } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  const body = await readBody(req);
  const current = rawStr(body.currentPassword), next = rawStr(body.newPassword);
  rateLimitIp(req, "password-change", 20, 60 * 60_000, String(me.id));
  if (!current || !next) throw new ApiError(400, "Current and new password are required");
  assertPasswordPolicy(next);
  const user = await prisma.user.findUnique({ where: { id: me.id } });
  if (!user || !(await verifyPassword(current, user.passwordHash))) {
    throw new ApiError(401, "Current password is incorrect");
  }
  await prisma.user.update({ where: { id: me.id }, data: { passwordHash: await hashPassword(next) } });
  // Sign out every other device; the session making the change stays.
  const currentSession = await getSession(req).catch(() => null);
  const revoked = await prisma.loginSession.updateMany({
    where: {
      userId: me.id, revokedAt: null,
      ...(currentSession ? { id: { not: currentSession.id } } : {}),
    },
    data: { revokedAt: new Date() },
  }).catch(() => ({ count: 0 }));
  // Recovery codes are password-equivalent bypasses; a password
  // change (often after a compromise) invalidates them too.
  await prisma.recoveryCode.deleteMany({ where: { userId: me.id } })
    .catch(() => undefined);
  // Outstanding reset links must not survive a password change.
  await prisma.passwordResetToken.updateMany({
    where: { userId: me.id, usedAt: null }, data: { usedAt: new Date() },
  }).catch(() => undefined);
  await audit(me.id, "auth.password_change", `user:${me.id}`,
    { revokedSessions: revoked.count }, req);
  return json({ ok: true, revokedSessions: revoked.count });
});
