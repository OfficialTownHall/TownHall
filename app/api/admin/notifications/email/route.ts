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
 * Admin > Notifications > System Email (Brian 2026-12-19): the
 * system email address ALL TownHall email is delivered from by
 * default — notifications, broadcasts, password resets and test
 * emails always; ticket/form mail and the newsletter reply too,
 * unless Ticket System Settings defines its own From. Plus a
 * send-a-test action. Clearing the field falls back to MAIL_FROM,
 * then the installer/administrator email (lib/mail.ts
 * getSystemFrom), so the From header is never blank/invalid.
 * Same-domain disclosure: the system email should be on the site's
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
    // Effective system email + where it came from. configuredEmail
    // is only what is saved in this setting (blank = fallback).
    fromEmail: from?.email || "",
    fromName: from?.name || "TownHall",
    source: from?.source || null,
    configuredEmail: from?.source === "system-setting" ? from.email : "",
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
  // Blank clears the setting: mail then falls back to MAIL_FROM /
  // the installer/administrator email, never a blank From.
  if (email && !isValidEmail(email)) {
    throw new ApiError(400, "Enter a valid system email address, e.g. notifications@yourdomain.com, or leave it blank to use the administrator email fallback.");
  }
  const saved = await saveNotificationFrom(email, name);
  const effective = await getNotificationFrom();
  await audit(me.id, "admin.notifications.email_from", "notification_from_email",
    { fromEmail: saved.email, fromName: saved.name }, req);
  const host = siteHost(req);
  const shown = effective || saved;
  const sameDomain = shown.email ? sameDomainAsHost(shown.email, host) : false;
  return json({
    ...(await payload(req)),
    warning: !shown.email
      ? "Saved. No system email or administrator email is available yet, " +
        "so email cannot be sent until one is set."
      : sameDomain
        ? (email ? null
          : `Saved. System email cleared — mail will be delivered from ` +
            `${shown.email} (administrator fallback) until you set an ` +
            "address on your site's own domain here.")
        : `Saved. Note: ${shown.email} is not on the same domain as this site (${host}). ` +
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
      "Set the system email address first (use an address on the same domain as this site), then send a test.");
  }
  const origin = siteOrigin(req);
  const result = await sendMail({
    to: [to],
    subject: "TownHall notification email test",
    text:
      "This is a test of your TownHall notification email.\n\n" +
      `It was sent from ${from.name} <${from.email}>. If you received it, ` +
      "all TownHall email will be delivered from this system email " +
      "address by default, unless a settings page (Ticket System " +
      "Settings) defines its own From address.",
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
      "Check that the system email address is on the same domain as this site and that the host allows outgoing mail.");
  }
  return json({ ok: true, to, sent: result.sent, transport: result.transport,
    fromEmail: from.email, source: from.source || null });
});
