import { handle, json, readBody } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { audit } from "@/lib/auth";
import { unsubscribeFromNewsletter } from "@/lib/newsletter";

/**
 * Unsubscribe from the link in the newsletter reply email
 * (newsletter-unsubscribe.html confirms with a button first, so a
 * mail scanner prefetching the link cannot unsubscribe anyone).
 * Only sha256(token) is stored; the token is single-address.
 */
export const POST = handle(async (req: Request) => {
  rateLimitIp(req, "newsletter-unsubscribe", 30, 60 * 60_000);
  const body = await readBody(req);
  const result = await unsubscribeFromNewsletter(body.token);
  await audit(null, "newsletter.unsubscribe", "newsletter",
    { alreadyUnsubscribed: result.alreadyUnsubscribed }, req);
  return json({
    ok: true,
    email: result.email,
    alreadyUnsubscribed: result.alreadyUnsubscribed,
  });
});
