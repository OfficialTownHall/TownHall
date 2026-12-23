import { prisma } from "@/lib/prisma";
import { handle, json, readBody, idParam, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  requireAdmin, audit, hashPassword, verifyPassword, cookieToken, hashToken, ADMIN_ROLES,
} from "@/lib/auth";

/**
 * Admin set/change a member's password (Admin > Members > Change Password).
 * POST { newPassword, confirmPassword }
 *
 * - Role-gated: manage_members permission; additionally only an ADMIN may
 *   reset another ADMIN's password (a moderator/board member with
 *   manage_members must not be able to take over an admin account).
 *   Changing your own password here is allowed.
 * - Validation mirrors registration/self-service: at least 8 characters,
 *   confirmation must match, not the current password, and at most 72
 *   bytes (bcrypt silently truncates beyond that).
 * - Stored as a bcrypt hash (hashPassword) — never logged/audited in plain.
 * - Sessions: all of the member's login sessions are revoked so the old
 *   password can't keep a signed-in session alive; if admins change their
 *   own password, their current session is kept so they aren't locked out
 *   mid-task.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_members");
  rateLimitIp(req, "admin-member-password", 20, 60 * 60_000, String(me.id));
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  // Do not trim passwords (spaces may be intentional), only type-check.
  const next = typeof body.newPassword === "string" ? body.newPassword : "";
  const confirm = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

  if (!next || !confirm) throw new ApiError(400, "New password and confirmation are required");
  if (next.length < 8) throw new ApiError(400, "Password must be at least 8 characters");
  if (Buffer.byteLength(next, "utf8") > 72)
    throw new ApiError(400, "Password must be 72 characters or fewer");
  if (next !== confirm) throw new ApiError(400, "Passwords do not match");

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new ApiError(404, "Member not found");
  if ((ADMIN_ROLES as readonly string[]).includes(target.role) && me.role !== "ADMIN" && target.id !== me.id)
    throw new ApiError(403, "Only an admin can change another admin-panel account's password");
  if (await verifyPassword(next, target.passwordHash))
    throw new ApiError(400, "New password must be different from the current password");

  await prisma.user.update({
    where: { id },
    data: { passwordHash: await hashPassword(next) },
  });

  const keepTokenHash = target.id === me.id && cookieToken(req)
    ? hashToken(cookieToken(req) as string)
    : null;
  const revoked = await prisma.loginSession.updateMany({
    where: {
      userId: id,
      revokedAt: null,
      ...(keepTokenHash ? { tokenHash: { not: keepTokenHash } } : {}),
    },
    data: { revokedAt: new Date() },
  });

  await prisma.recoveryCode.deleteMany({ where: { userId: id } })
    .catch(() => undefined);
  await prisma.passwordResetToken.updateMany({
    where: { userId: id, usedAt: null }, data: { usedAt: new Date() },
  }).catch(() => undefined);
  await audit(me.id, "admin.member.password_change", `user:${id}`,
    { sessionsRevoked: revoked.count, self: target.id === me.id }, req);
  return json({ ok: true, memberId: id, sessionsRevoked: revoked.count });
});
