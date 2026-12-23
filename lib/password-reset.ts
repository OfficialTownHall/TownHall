import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth";
import { sendMail } from "@/lib/mail";
import { siteUrl } from "@/lib/site-origin";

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
 * Email is sent by lib/mail.ts from the system email configured in
 * Admin > Notifications. The forgot-password API never returns the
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
    (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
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

/** Send the reset link by email (lib/mail.ts). */
export async function deliverPasswordResetEmail(
  email: string,
  resetUrl: string,
): Promise<void> {
  // Sent from the system email configured in Admin > Notifications
  // (administrator fallback when blank — never a blank From)
  // (HTML email, settings logo top-centred). The reset URL carries
  // the raw token and is never logged.
  let origin: string | null = null;
  try { origin = new URL(resetUrl).origin; } catch { /* keep null */ }
  const result = await sendMail({
    to: [email],
    subject: "Reset your TownHall password",
    text:
      "We received a request to reset your TownHall password.\n\n" +
      `Reset it here (link expires in 1 hour): ${resetUrl}\n\n` +
      "If you did not request this, you can ignore this email.",
    origin,
    linkUrl: resetUrl,
    linkLabel: "Reset password",
  }).catch(() => null);
  if (!result || !result.sent) {
    // No email address (or token) in logs.
    console.info(
      "[password-reset] reset requested; " +
        (result?.skipped || "email could not be sent."),
    );
  }
}

export function passwordResetUrl(req: Request, token: string): string {
  // Trusted origin (APP_URL/SITE_URL/TOWNHALL_DOMAIN) wins over the
  // request Host, so a forged-Host forgot-password request cannot
  // email a reset link on an attacker's domain. Base-path aware.
  return siteUrl(req, `/reset-password.html?token=${encodeURIComponent(token)}`) ??
    `/reset-password.html?token=${encodeURIComponent(token)}`;
}
