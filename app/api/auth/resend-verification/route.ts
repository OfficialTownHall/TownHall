import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import { sendEmailVerification } from "@/lib/email-verification";

/** POST /api/auth/resend-verification — signed-in member re-sends
 *  the verification link to their own account email. */
export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "resend-verification", 5, 60 * 60_000, String(me.id));
  if ((me as { emailVerifiedAt?: Date | null }).emailVerifiedAt) {
    return json({ ok: true, alreadyVerified: true });
  }
  await sendEmailVerification(req, me);
  return json({ ok: true, message: "Verification email sent." });
});
