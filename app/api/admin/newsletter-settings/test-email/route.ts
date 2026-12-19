import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { isValidEmail } from "@/lib/mail";
import {
  NEWSLETTER_PERMISSION, emailNewsletterReply, getNewsletterSettings,
  newUnsubscribeToken,
} from "@/lib/newsletter";
import {
  effectiveAdminEmail, effectiveTicketFrom, getTicketSettings,
} from "@/lib/tickets";

/**
 * Send a test of the newsletter reply email (sample unsubscribe
 * link — it does not unsubscribe anyone) so the wording / From
 * address can be verified. Goes to the admin notification email
 * unless a valid "to" is supplied.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
  rateLimitIp(req, "admin-newsletter-test-email", 20, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const [settings, ticketSettings] = await Promise.all([
    getNewsletterSettings(), getTicketSettings(),
  ]);
  const { email: adminEmail } = await effectiveAdminEmail(ticketSettings);
  const to = str(body.to).toLowerCase() || adminEmail || me.email;
  if (!isValidEmail(to)) {
    throw new ApiError(400,
      "Set an admin notification email in Ticket System Settings " +
      "first, or supply a valid test recipient");
  }
  const { from, isOverride } = await effectiveTicketFrom(ticketSettings);
  if (!from) {
    throw new ApiError(400,
      "No system email is set in Admin > Notifications and no " +
      "administrator account email is available, so a test email " +
      "cannot be sent");
  }
  const { result, problems } = await emailNewsletterReply({
    email: to,
    token: newUnsubscribeToken(),
    // A test must send even when the reply toggle is off.
    settings: { ...settings, replyEnabled: true },
    ticketSettings, req, subjectPrefix: "[Test] ",
  });
  await audit(me.id, "admin.newsletter_settings.test_email",
    "newsletter-settings",
    { to, from: from.email, isOverride, sent: result?.sent ?? 0 }, req);
  return json({
    ok: Boolean(result?.sent), to,
    from: { email: from.email, name: from.name, isOverride,
      source: from.source || null },
    sent: result?.sent ?? 0, failed: result?.failed ?? 0,
    transport: result?.transport ?? null,
    skipped: result?.skipped ?? null,
    errors: result?.errors ?? problems,
    problems,
  });
});
