import { prisma } from "@/lib/prisma";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireUser, audit, verifyPassword } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import { generateRecoveryCodes, hashRecoveryCode } from "@/lib/account-settings";

/**
 * Backup recovery codes (security.html Account Recovery modal).
 * POST generates a fresh set of 10 codes, returns them ONCE, and
 * stores only their sha256 hashes (RecoveryCode, migration 11);
 * generating again deletes every previous code, so the old set
 * stops working immediately. GET reports how many unused codes
 * remain. No recovery flow consumes the codes yet — email/SMS/code
 * recovery activates when mail/messaging are connected; the stored
 * hashes are ready for that check.
 */
// RecoveryCode is migration 11; the generated client in some
// sandboxes predates it (prisma generate needs network).
type RecoveryCodeModel = {
  count: (args: { where: { userId: number; usedAt: null } }) => Promise<number>;
  deleteMany: (args: { where: { userId: number } }) => Promise<{ count: number }>;
  createMany: (args: {
    data: { userId: number; codeHash: string }[];
  }) => Promise<{ count: number }>;
};
const recoveryCodes = () =>
  (prisma as unknown as { recoveryCode: RecoveryCodeModel }).recoveryCode;

export const GET = handle(async (req: Request) => {
  const me = await requireUser(req);
  const remaining = await recoveryCodes()
    .count({ where: { userId: me.id, usedAt: null } })
    .catch(() => 0);
  return json({ remaining });
});

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "recovery-codes", 10, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const row = await prisma.user.findUnique({ where: { id: me.id }, select: { passwordHash: true } });
  if (!currentPassword || !row || !(await verifyPassword(currentPassword, row.passwordHash))) {
    throw new ApiError(401, "Enter your current password to generate recovery codes");
  }
  const codes = generateRecoveryCodes(10);
  await recoveryCodes().deleteMany({ where: { userId: me.id } });
  await recoveryCodes().createMany({
    data: codes.map((code) => ({ userId: me.id, codeHash: hashRecoveryCode(code) })),
  });
  await audit(me.id, "account.recovery_codes_generated", `user:${me.id}`,
    { count: codes.length }, req);
  return json({ codes, remaining: codes.length }, 201);
});
