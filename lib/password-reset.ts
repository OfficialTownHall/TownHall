import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth";

/**
 * Password reset tokens (forgot-password.html -> reset-password.html).
 *
 * - The raw token is 32 random bytes (hex); only sha256(token) is stored
 *   in PasswordResetToken, so a database leak does not leak usable links.
 * - Tokens expire after 1 hour and are single-use (usedAt is claimed
 *   atomically in POST /api/auth/reset-password). Requesting a new link
 *   invalidates every earlier unused token for that account, and repeat
 *   requests inside a minute do not mint another token.
 *
 * EMAIL DELIVERY IS NOT WIRED YET. deliverPasswordResetEmail() below is
 * the single place a mailer (SMTP / transactional provider) plugs in;
 * until then it only logs that a reset was requested — never the token
 * or the reset URL. The forgot-password API therefore never returns the
 * token in its response, in any environment, by default.
 *
 * Dev/demo escape hatch (explicitly gated, off by default): when
 * NODE_ENV is not "production" AND PASSWORD_RESET_DEV_TOKEN=1, the API
 * response additionally carries `devResetUrl` and the forgot-password
 * page displays it in a clearly labelled dev-only notice, so the flow
 * can be exercised end-to-end before mail exists. Never enable that
 * flag on a deployed site.
 */

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
export const RESET_REQUEST_COOLDOWN_MS = 60 * 1000; // 1 minute

export function devResetTokenEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.PASSWORD_RESET_DEV_TOKEN === "1"
  );
}

/**
 * Issue a reset token for a user, invalidating earlier unused ones.
 * Returns the raw token (for the email / dev URL only), or null when a
 * token was already issued within the cooldown window.
 */
export async function issuePasswordResetToken(
  userId: number,
): Promise<string | null> {
  const recent = await prisma.passwordResetToken.findFirst({
    where: {
      userId,
      usedAt: null,
      createdAt: { gt: new Date(Date.now() - RESET_REQUEST_COOLDOWN_MS) },
    },
    orderBy: { createdAt: "desc" },
  });
  if (recent) return null;

  const token = randomBytes(32).toString("hex");
  await prisma.passwordResetToken.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });
  await prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
    },
  });
  return token;
}

/**
 * TODO(mail): send the reset link. No mail transport is configured in
 * this app yet, so this intentionally does nothing but log the request
 * (without the token). Wire SMTP/provider env vars here when available;
 * callers and the token lifecycle above do not change.
 */
export async function deliverPasswordResetEmail(
  email: string,
  resetUrl: string,
): Promise<void> {
  void resetUrl; // never logged — it carries the raw token
  console.info(
    `[password-reset] reset requested for ${email}; ` +
      "email delivery is not wired yet, no message sent.",
  );
}

export function passwordResetUrl(req: Request, token: string): string {
  const origin = new URL(req.url).origin;
  return `${origin}/reset-password.html?token=${encodeURIComponent(token)}`;
}
