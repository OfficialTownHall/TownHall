import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { NEWSLETTER_PERMISSION } from "@/lib/newsletter";
import { MailchimpError } from "@/lib/mailchimp";
import {
  getMailchimpConfigPublic, syncExistingSubscribers,
} from "@/lib/mailchimp-db";

/** Admin > Newsletter Settings > Mailchimp: Sync Existing
 *  Subscribers (locally subscribed addresses, capped batch). */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
  rateLimitIp(req, "admin-mailchimp-sync", 10, 60 * 60_000, String(me.id));
  const body = await readBody(req).catch(() => ({})) as Record<string, unknown>;
  const limit = Math.min(Math.max(1, Number(body.limit) || 500), 500);
  const offset = Math.min(Math.max(0, Number(body.offset) || 0), 100000);
  try {
    const result = await syncExistingSubscribers(limit, fetch, offset);
    await audit(me.id, "admin.newsletter.mailchimp_sync",
      "newsletter-settings",
      { total: result.total, synced: result.synced,
        pending: result.pending, failed: result.failed }, req);
    return json({ ...result, mailchimp: await getMailchimpConfigPublic() });
  } catch (e) {
    if (e instanceof MailchimpError) throw new ApiError(400, e.message);
    throw e;
  }
});
