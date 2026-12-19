import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { NEWSLETTER_PERMISSION } from "@/lib/newsletter";
import {
  attemptMailchimpTest, getMailchimpConfigPublic,
} from "@/lib/mailchimp-db";

/** Admin > Newsletter Settings > Mailchimp: Test Connection
 *  (ping + audience lookup; the API key is never returned). */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
  rateLimitIp(req, "admin-mailchimp-test", 20, 60 * 60_000, String(me.id));
  const result = await attemptMailchimpTest();
  await audit(me.id, "admin.newsletter.mailchimp_test",
    "newsletter-settings", { ok: result.ok }, req);
  return json({ ...result, mailchimp: await getMailchimpConfigPublic() });
});
