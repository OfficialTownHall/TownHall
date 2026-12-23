import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, rawStr, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { hashPassword, assertPasswordPolicy, hashToken, audit } from "@/lib/auth";

/**
 * POST /api/auth/reset-password { token, password, confirmPassword }
 *
 * Completes the forgot-password flow. The token (from the emailed
 * /reset-password.html?token=… link) is looked up by its sha256 hash,
 * must be unused and unexpired, and is claimed atomically so it can
 * never be replayed. On success the password is re-hashed, every
 * existing session for the account is revoked, and the member signs
 * in again with the new password (no session is issued here).
 * Unknown / used / expired tokens all get the same generic 400.
 */
const INVALID_TOKEN =
  "This reset link is invalid or has expired. Please request a new one " +
  "from the Forgot Password page.";

export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  const token = str(body.token);
  const password = rawStr(body.password || body.newPassword);
  const confirm = rawStr(body.confirmPassword);
  rateLimitIp(req, "reset-password", 20, 60 * 60_000);
  if (!token) throw new ApiError(400, INVALID_TOKEN);
  if (!password) throw new ApiError(400, "Please enter a new password");
  assertPasswordPolicy(password);
  if (confirm && confirm !== password) {
    throw new ApiError(400, "Passwords do not match");
  }

  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });
  if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) {
    throw new ApiError(400, INVALID_TOKEN);
  }

  // Claim the token first (single-use even under concurrent submits).
  const claimed = await prisma.passwordResetToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) throw new ApiError(400, INVALID_TOKEN);

  await prisma.user.update({
    where: { id: row.userId },
    // Using the emailed link also proves ownership of the address.
    data: { passwordHash: await hashPassword(password), emailVerifiedAt: new Date() } as never,
  });
  // No other outstanding reset link survives, and recovery codes
  // minted before the reset stop working: a reset must fully evict
  // anyone who obtained a backup code.
  await prisma.passwordResetToken.updateMany({
    where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() },
  }).catch(() => undefined);
  await prisma.recoveryCode.deleteMany({ where: { userId: row.userId } })
    .catch(() => undefined);
  // Anyone signed in with the old password is signed out everywhere.
  await prisma.loginSession.updateMany({
    where: { userId: row.userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await audit(row.userId, "auth.password_reset", `user:${row.userId}`,
    undefined, req);

  return json({
    ok: true,
    message: "Your password has been reset. Please log in with your new password.",
    redirect: "/login.html?reset=1",
  });
});
