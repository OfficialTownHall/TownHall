import { prisma } from "@/lib/prisma";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireUser, verifyPassword, audit } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  generateTotpSecret, encryptTotpSecret, decryptTotpSecret,
  verifyTotp, totpUri,
} from "@/lib/totp";

/**
 * Real TOTP two-factor enrollment (security.html).
 * POST {action:"start", currentPassword} -> {secret, otpauthUrl}
 *   Stores an encrypted pending secret; not enforced until verified.
 * POST {action:"verify", code} -> enables 2FA after a correct code.
 * POST {action:"disable", currentPassword, code} -> turns 2FA off.
 * The secret is returned only to the enrolling user, only at start.
 */
type UserTotpModel = {
  update: (args: unknown) => Promise<unknown>;
  findUnique: (args: unknown) => Promise<{
    passwordHash: string;
    twoFactorEnabled: boolean;
    twoFactorSecret: string | null;
  } | null>;
};
const users = () => (prisma as unknown as { user: UserTotpModel }).user;

async function row(userId: number) {
  const found = await users().findUnique({
    where: { id: userId },
    select: { passwordHash: true, twoFactorEnabled: true, twoFactorSecret: true },
  }).catch(() => null);
  if (!found) throw new ApiError(404, "Account not found");
  return found;
}

async function assertPassword(userId: number, password: string) {
  const found = await row(userId);
  if (!password || !(await verifyPassword(password, found.passwordHash))) {
    throw new ApiError(401, "Enter your current password to continue");
  }
  return found;
}

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "totp", 30, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const action = typeof body.action === "string" ? body.action : "";
  const password = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const code = typeof body.code === "string" ? body.code : "";

  if (action === "start") {
    const found = await assertPassword(me.id, password);
    if (found.twoFactorEnabled && found.twoFactorSecret) {
      throw new ApiError(400, "Two-factor authentication is already enabled. Disable it first to re-enroll.");
    }
    const secret = generateTotpSecret();
    await users().update({
      where: { id: me.id },
      data: { twoFactorSecret: encryptTotpSecret(secret), twoFactorEnabled: false },
    });
    await audit(me.id, "account.totp_enrollment_started", `user:${me.id}`, undefined, req);
    return json({ secret, otpauthUrl: totpUri(secret, me.email) });
  }

  if (action === "verify") {
    const found = await row(me.id);
    const secret = found.twoFactorSecret ? decryptTotpSecret(found.twoFactorSecret) : null;
    if (!secret) throw new ApiError(400, "Start two-factor enrollment first.");
    if (!verifyTotp(secret, code)) {
      throw new ApiError(401, "That code is incorrect. Enter the current 6-digit code from your authenticator app.");
    }
    await users().update({
      where: { id: me.id }, data: { twoFactorEnabled: true },
    });
    await prisma.userSettings.upsert({
      where: { userId: me.id },
      create: { userId: me.id, twoFactorEnabled: true },
      update: { twoFactorEnabled: true },
    }).catch(() => undefined);
    await audit(me.id, "account.totp_enabled", `user:${me.id}`, undefined, req);
    return json({ ok: true, twoFactorEnabled: true });
  }

  if (action === "disable") {
    const found = await assertPassword(me.id, password);
    const secret = found.twoFactorSecret ? decryptTotpSecret(found.twoFactorSecret) : null;
    if (found.twoFactorEnabled && secret && !verifyTotp(secret, code)) {
      throw new ApiError(401, "Enter a current two-factor code to disable two-factor authentication.");
    }
    await users().update({
      where: { id: me.id },
      data: { twoFactorEnabled: false, twoFactorSecret: null },
    });
    await prisma.userSettings.upsert({
      where: { userId: me.id },
      create: { userId: me.id, twoFactorEnabled: false },
      update: { twoFactorEnabled: false },
    }).catch(() => undefined);
    await audit(me.id, "account.totp_disabled", `user:${me.id}`, undefined, req);
    return json({ ok: true, twoFactorEnabled: false });
  }

  throw new ApiError(400, "Choose start, verify or disable.");
});
