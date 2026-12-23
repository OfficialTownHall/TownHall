import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { hashToken, audit } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import { BASE_PATH } from "@/lib/base-path";

/**
 * Email-ownership verification link target.
 * GET  /api/auth/verify-email?token=…  (from the emailed link;
 *      redirects to the login page with a status flag)
 * POST /api/auth/verify-email { token }
 * Tokens are single-use and expire after 24 hours. Verifying only
 * proves the address; it never signs anyone in.
 */
async function verify(token: string, req: Request): Promise<boolean> {
  if (!token || token.length > 200) return false;
  const row = await (prisma as unknown as { emailVerificationToken: {
    updateMany: (a: unknown) => Promise<{ count: number }>;
    create: (a: unknown) => Promise<unknown>;
    findUnique: (a: unknown) => Promise<{ id: number; userId: number; usedAt: Date | null; expiresAt: Date } | null>;
  } }).emailVerificationToken.findUnique({
    where: { tokenHash: hashToken(token) },
  }).catch(() => null);
  if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) return false;
  const claimed = await (prisma as unknown as { emailVerificationToken: {
    updateMany: (a: unknown) => Promise<{ count: number }>;
    create: (a: unknown) => Promise<unknown>;
    findUnique: (a: unknown) => Promise<{ id: number; userId: number; usedAt: Date | null; expiresAt: Date } | null>;
  } }).emailVerificationToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) return false;
  await prisma.user.update({
    where: { id: row.userId },
    data: { emailVerifiedAt: new Date() } as never,
  });
  await audit(row.userId, "auth.email_verified", `user:${row.userId}`,
    undefined, req).catch(() => undefined);
  return true;
}

export const GET = handle(async (req: Request) => {
  rateLimitIp(req, "verify-email", 30, 60 * 60_000);
  const token = new URL(req.url).searchParams.get("token") || "";
  const ok = await verify(token, req);
  const base = BASE_PATH;
  return Response.redirect(
    new URL(`${base}/login.html?verified=${ok ? "1" : "0"}`, req.url), 303);
});

export const POST = handle(async (req: Request) => {
  rateLimitIp(req, "verify-email", 30, 60 * 60_000);
  const token = str((await readBody(req)).token);
  if (!(await verify(token, req))) {
    throw new ApiError(400,
      "This verification link is invalid or has expired. Sign in and request a new one.");
  }
  return json({ ok: true, message: "Your email address has been verified." });
});
