import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth";
import { sendMail } from "@/lib/mail";
import { siteUrl } from "@/lib/site-origin";

/**
 * Email-ownership verification (security audit 2026-12-22).
 *
 * Registration and email changes accept an address before ownership
 * is proven. Until the emailed link is used, that address must not
 * act as proof of identity for data submitted under it — in
 * particular guest support tickets (lib/tickets.ts memberTicketWhere
 * only email-matches verified accounts). Signing in and using the
 * account itself are unaffected, so a site with mail still being
 * configured does not lock new members out.
 *
 * Tokens are 32 random bytes, sha256 at rest, single-use, 24 hours.
 * Issuing a new token invalidates earlier unused ones.
 */

export const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export async function issueEmailVerificationToken(
  userId: number,
): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await (prisma as unknown as { emailVerificationToken: {
    updateMany: (a: unknown) => Promise<{ count: number }>;
    create: (a: unknown) => Promise<unknown>;
    findUnique: (a: unknown) => Promise<{ id: number; userId: number; usedAt: Date | null; expiresAt: Date } | null>;
  } }).emailVerificationToken.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });
  await (prisma as unknown as { emailVerificationToken: {
    updateMany: (a: unknown) => Promise<{ count: number }>;
    create: (a: unknown) => Promise<unknown>;
    findUnique: (a: unknown) => Promise<{ id: number; userId: number; usedAt: Date | null; expiresAt: Date } | null>;
  } }).emailVerificationToken.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
    },
  });
  return token;
}

export function emailVerificationUrl(req: Request, token: string): string {
  return siteUrl(req, `/api/auth/verify-email?token=${encodeURIComponent(token)}`) ??
    `/api/auth/verify-email?token=${encodeURIComponent(token)}`;
}

/** Issue + email a verification link. Never throws. */
export async function sendEmailVerification(
  req: Request,
  user: { id: number; email: string },
): Promise<void> {
  try {
    const token = await issueEmailVerificationToken(user.id);
    const url = emailVerificationUrl(req, token);
    let origin: string | null = null;
    try { origin = new URL(url).origin; } catch { /* keep null */ }
    await sendMail({
      to: [user.email],
      subject: "Verify your TownHall email address",
      text:
        "Please verify that this email address belongs to you.\n\n" +
        `Verify it here (link expires in 24 hours): ${url}\n\n` +
        "Until it is verified, support tickets submitted with this " +
        "address cannot be linked to your account. If you did not " +
        "create a TownHall account, you can ignore this email.",
      origin,
      linkUrl: url,
      linkLabel: "Verify email address",
    });
  } catch {
    // Mail being unconfigured must not fail registration/profile saves.
    console.info("[email-verification] verification email could not be sent.");
  }
}
