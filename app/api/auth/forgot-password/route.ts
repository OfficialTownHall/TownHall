import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str } from "@/lib/api";
import { audit } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  issuePasswordResetToken,
  deliverPasswordResetEmail,
  passwordResetUrl,
  devResetTokenEnabled,
} from "@/lib/password-reset";

/**
 * POST /api/auth/forgot-password { email }
 *
 * No account enumeration: the response is the same generic message with
 * the same status whether the email is unknown, malformed, suspended,
 * deactivated, or a real active account. A hashed, single-use, 1-hour
 * reset token is only minted for an ACTIVE account.
 *
 * Email delivery is NOT wired yet (lib/password-reset.ts), so no
 * message is actually sent today and the token is never included in
 * the response — except behind the explicit non-production dev gate
 * (PASSWORD_RESET_DEV_TOKEN=1), which adds a labelled `devResetUrl`
 * so the flow can be tested before mail exists.
 */
const GENERIC_MESSAGE =
  "If an account exists for that e-mail address, a password reset " +
  "link has been sent. The link expires after 1 hour.";

export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  const email = str(body.email || body.identity).toLowerCase();
  rateLimitIp(req, "forgot-password", 10, 60 * 60_000, email);

  let devResetUrl: string | undefined;
  if (email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    const user = await prisma.user
      .findUnique({ where: { email } })
      .catch(() => null);
    if (user && user.status === "ACTIVE") {
      const token = await issuePasswordResetToken(user.id).catch(() => null);
      if (token) {
        const url = passwordResetUrl(req, token);
        // Fire-and-forget: awaiting SMTP only for real accounts made
        // response timing an account-existence oracle.
        void deliverPasswordResetEmail(user.email, url).catch(() => undefined);
        void audit(user.id, "auth.password_reset_requested",
          `user:${user.id}`, undefined, req).catch(() => undefined);
        if (devResetTokenEnabled()) devResetUrl = url;
      }
    }
  }

  return json({
    ok: true,
    message: GENERIC_MESSAGE,
    ...(devResetUrl ? { devResetUrl } : {}),
  });
});
