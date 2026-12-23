import { handle, json, readBody, str } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { getSessionUser, audit, assertNotMaintenance } from "@/lib/auth";
import {
  getNewsletterSettings, subscribeToNewsletter,
} from "@/lib/newsletter";

/**
 * Public newsletter signup (footer form on the client site).
 * Stores the email for Admin > Newsletter > View Email List, opens
 * a support ticket and emails the Newsletter Settings reply to the
 * subscriber + the admin notification from Ticket System Settings.
 * Spam controls: rate limits (IP + email), a honeypot field
 * ("website" — humans never see/fill it), strict validation in
 * lib/newsletter.ts, and same-origin CSRF checks from handle().
 */

export const GET = handle(async () => {
  const settings = await getNewsletterSettings();
  // Public form configuration only — never the reply wording.
  return json({ enabled: settings.enabled });
});

export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  // Honeypot: a filled hidden field means a bot. Pretend success so
  // it learns nothing, but store nothing and send no mail.
  if (str(body.website) || str(body.company_website)) {
    return json({ ok: true, subscribed: true }, 201);
  }
  const email = str(body.email).toLowerCase();
  rateLimitIp(req, "newsletter-signup", 10, 60 * 60_000, email);
  const user = await getSessionUser(req).catch(() => null);
  await assertNotMaintenance(user);
  const result = await subscribeToNewsletter({
    email: body.email,
    pageUrl: body.pageUrl,
    user: user ? { id: user.id, name: user.name, email: user.email } : null,
    req,
  });
  await audit(user?.id ?? null, "newsletter.subscribe",
    `newsletter:${result.subscriber.id}`,
    { alreadySubscribed: result.alreadySubscribed,
      resubscribed: result.resubscribed,
      ticketReference: result.ticket?.reference ?? null,
      mailProblems: result.email.problems,
      mailchimpStatus: result.mailchimp.status }, req);
  return json({
    ok: true,
    subscribed: true,
    alreadySubscribed: result.alreadySubscribed,
    resubscribed: result.resubscribed,
    email: result.subscriber.email,
    ticketReference: result.ticket?.reference ?? null,
    // The signup is saved even if mail failed; say so plainly.
    mail: {
      replySent: result.email.replySent,
      adminSent: result.email.adminSent,
      problems: result.email.problems.length ? ["Email could not be sent. Your submission was saved."] : [],
    },
    mailchimp: { status: result.mailchimp.status },
  }, result.alreadySubscribed ? 200 : 201);
});
