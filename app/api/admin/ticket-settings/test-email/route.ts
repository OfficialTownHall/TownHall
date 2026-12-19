import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { sendMail, isValidEmail } from "@/lib/mail";
import { siteUrl } from "@/lib/site-origin";
import {
  TICKET_PERMISSION, appendTicketSignature, effectiveAdminEmail,
  effectiveTicketFrom, getTicketSettings, renderTicketTemplate,
  ticketLogoUrl, ticketTemplateVars,
} from "@/lib/tickets";

/**
 * Send a test ticket email (Admin New Ticket template with sample
 * data) so the From address / transport can be verified. Goes to
 * the admin notification email unless a valid "to" is supplied.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "admin-ticket-test-email", 20, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const settings = await getTicketSettings();
  const { email: adminEmail } = await effectiveAdminEmail(settings);
  const to = (str(body.to).toLowerCase() || adminEmail);
  if (!isValidEmail(to)) {
    throw new ApiError(400,
      "Set an admin notification email first, or supply a valid test recipient");
  }
  const { from, isOverride } = await effectiveTicketFrom(settings);
  if (!from) {
    throw new ApiError(400,
      "No system email is set in Admin > Notifications and no " +
      "administrator account email is available, so a test email " +
      "cannot be sent");
  }
  const sample = {
    id: 0, reference: `${settings.referencePrefix}0000`,
    subject: "Test ticket email",
    description: "This is a test of the TownHall ticket email settings.",
    status: "OPEN", priority: "NORMAL",
    department: settings.defaultDepartment, category: "General Question",
    source: "admin", requesterName: me.name, requesterEmail: me.email,
    requesterPhone: null, formData: { Test: "Ticket email settings" },
    pageUrl: "/admin/ticket-settings.html", createdAt: new Date(),
  };
  const ticketUrl = siteUrl(req, "/admin/tickets.html") || "/admin/tickets.html";
  const vars = ticketTemplateVars(sample as never, {
    siteName: "TownHall", ticketUrl,
  });
  const rendered = appendTicketSignature(renderTicketTemplate(
    settings.emailTemplates.adminNewTicket, vars), settings, vars);
  const result = await sendMail({
    from, to: [to],
    subject: `[Test] ${rendered.subject}`,
    text: rendered.text, bodyHtml: rendered.html,
    replyTo: me.email,
    origin: siteUrl(req, "/")?.replace(/\/$/, ""),
    logoUrl: ticketLogoUrl(settings,
      siteUrl(req, "/")?.replace(/\/$/, "")),
    linkUrl: /^https?:\/\//i.test(ticketUrl) ? ticketUrl : null,
    linkLabel: "Open List Tickets",
    footerText: "This is a test email from TownHall Ticket System Settings.",
  });
  await audit(me.id, "admin.ticket_settings.test_email", "ticket-settings",
    { to, from: from.email, isOverride, sent: result.sent }, req);
  return json({
    ok: result.sent > 0, to,
    from: { email: from.email, name: from.name, isOverride,
      source: from.source || null },
    sent: result.sent, failed: result.failed,
    transport: result.transport, skipped: result.skipped,
    errors: result.errors,
  });
});
