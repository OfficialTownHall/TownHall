import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  getNotificationFrom,
  isValidEmail,
  mailTransportConfigured,
  notificationLogoUrl,
  sameDomainAsHost,
  saveNotificationFrom,
  sendMail,
} from "@/lib/mail";
import { siteOrigin, siteUrl } from "@/lib/site-origin";

/**
 * Admin > Notifications > Notification Email: the From name/address
 * notification email is sent from, plus a send-a-test action.
 * Same-domain disclosure: the From address should be on the site's
 * own domain (SPF/DKIM/DMARC); a mismatch is saved with a warning
 * rather than blocked, so staging hosts can still be configured.
 */

function siteHost(req: Request): string {
  return (
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host") ||
    new URL(req.url).host
  );
}

async function payload(req: Request) {
  const from = await getNotificationFrom();
  const host = siteHost(req);
  return {
    fromEmail: from?.email || "",
    fromName: from?.name || "TownHall",
    siteHost: host,
    sameDomain: from ? sameDomainAsHost(from.email, host) : null,
    transport: mailTransportConfigured(),
    logoUrl: await notificationLogoUrl(siteOrigin(req)).catch(() => ""),
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(await payload(req));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const email = str(body.fromEmail).trim().toLowerCase();
  const name = str(body.fromName).trim() || "TownHall";
  if (!isValidEmail(email)) {
    throw new ApiError(400, "Enter a valid From email address, e.g. notifications@yourdomain.com.");
  }
  const saved = await saveNotificationFrom(email, name);
  await audit(me.id, "admin.notifications.email_from", "notification_from_email",
    { fromEmail: saved.email, fromName: saved.name }, req);
  const host = siteHost(req);
  const sameDomain = sameDomainAsHost(saved.email, host);
  return json({
    ...(await payload(req)),
    warning: sameDomain
      ? null
      : `Saved. Note: ${saved.email} is not on the same domain as this site (${host}). ` +
        "Use an address on your site's own domain or receivers may reject the mail or mark it as spam.",
  });
});

/** POST { test: true, to?: string } — send a test notification email. */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  rateLimitIp(req, "notification-email-test", 10, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const to = str(body.to).trim().toLowerCase() || me.email;
  if (!isValidEmail(to)) throw new ApiError(400, "Enter a valid test recipient email address.");
  const from = await getNotificationFrom();
  if (!from) {
    throw new ApiError(400,
      "Set the From email address first (use an address on the same domain as this site), then send a test.");
  }
  const origin = siteOrigin(req);
  const result = await sendMail({
    to: [to],
    subject: "TownHall notification email test",
    text:
      "This is a test of your TownHall notification email.\n\n" +
      `It was sent from ${from.name} <${from.email}>. If you received it, ` +
      "notification and broadcast email will be delivered from this address.",
    from,
    origin,
    linkUrl: siteUrl(req, "/notifications.html"),
    linkLabel: "View notifications",
  });
  await audit(me.id, "admin.notifications.email_test", "notification_from_email",
    { to, sent: result.sent, failed: result.failed, transport: result.transport }, req);
  if (!result.sent) {
    throw new ApiError(502,
      `The test email could not be sent (${result.errors[0] || result.skipped || "mail transport unavailable"}). ` +
      "Check that the From address is on the same domain as this site and that the host allows outgoing mail.");
  }
  return json({ ok: true, to, sent: result.sent, transport: result.transport,
    fromEmail: from.email });
});
