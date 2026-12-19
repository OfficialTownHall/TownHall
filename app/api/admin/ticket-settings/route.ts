import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { getNotificationFrom, sameDomainAsHost } from "@/lib/mail";
import {
  DEFAULT_TICKET_SETTINGS, TICKET_PERMISSION, effectiveAdminEmail,
  effectiveTicketFrom, getTicketSettings, sanitizeTicketSettings,
  saveTicketSettings,
} from "@/lib/tickets";
import { isValidEmail } from "@/lib/mail";

/**
 * Admin > Support > Ticket System Settings. Ticket/form mail is
 * delivered from the system email (Admin > Notifications) by
 * default; a From address saved here overrides it for ticket mail
 * (and the newsletter reply) only. Blank/invalid falls back to the
 * system email — never a blank From header.
 */

async function payload(req?: Request) {
  const settings = await getTicketSettings();
  const [admin, from, ticketFrom] = await Promise.all([
    effectiveAdminEmail(settings),
    getNotificationFrom().catch(() => null),
    effectiveTicketFrom(settings),
  ]);
  const host = req?.headers.get("host") || "";
  return {
    settings: {
      ...settings,
      // Prefill the effective admin email so the field is never
      // blank on a fresh install; isFallback says it is not saved yet.
      adminNotificationEmail: settings.adminNotificationEmail || admin.email,
    },
    adminEmailIsFallback: admin.isFallback && !settings.adminNotificationEmail,
    // The system email (Admin > Notifications) ticket/newsletter
    // mail falls back to when no ticket From override is saved.
    notificationFrom: from
      ? { email: from.email, name: from.name, configured: true,
          source: from.source || null }
      : { email: "", name: "", configured: false, source: null },
    systemFrom: from
      ? { email: from.email, name: from.name, configured: true,
          source: from.source || null }
      : { email: "", name: "", configured: false, source: null },
    // Effective From for ticket mail + whether it is the ticket
    // override or the system email (Admin > Notifications).
    ticketFrom: ticketFrom.from
      ? { email: ticketFrom.from.email, name: ticketFrom.from.name,
          configured: true, isOverride: ticketFrom.isOverride,
          source: ticketFrom.from.source || null,
          sameDomainAsHost: sameDomainAsHost(ticketFrom.from.email, host) }
      : { email: "", name: "", configured: false,
          isOverride: false, sameDomainAsHost: false },
    defaults: DEFAULT_TICKET_SETTINGS,
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, TICKET_PERMISSION);
  return json(await payload(req));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "admin-ticket-settings", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const input = (body.settings && typeof body.settings === "object"
    ? body.settings : body) as Record<string, unknown>;
  const adminEmail = str(input.adminNotificationEmail).toLowerCase();
  if (adminEmail && !isValidEmail(adminEmail)) {
    throw new ApiError(400,
      "Admin notification email must be a valid email address");
  }
  const fromEmail = str(input.fromEmail).toLowerCase();
  if (fromEmail && !isValidEmail(fromEmail)) {
    throw new ApiError(400,
      "From email must be a valid email address, or blank to use the " +
      "system email from Admin > Notifications");
  }
  if (str(input.fromName).length > 80 || /[<>"]/.test(str(input.fromName))) {
    throw new ApiError(400,
      "From name must be 80 characters or fewer and contain no <, > or quotes");
  }
  const current = await getTicketSettings();
  const next = sanitizeTicketSettings(
    { ...current, ...input }, current);
  await saveTicketSettings(next);
  await audit(me.id, "admin.ticket_settings.update", "ticket-settings",
    { fields: Object.keys(input) }, req);
  return json(await payload(req));
});

/** Reset to the shipped defaults (admin email cleared back to the
 *  earliest-admin fallback). */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "admin-ticket-settings", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  if (str(body.action) !== "reset") {
    throw new ApiError(400, 'Send {"action":"reset"} to reset ticket settings');
  }
  await saveTicketSettings({ ...DEFAULT_TICKET_SETTINGS });
  await audit(me.id, "admin.ticket_settings.reset", "ticket-settings",
    undefined, req);
  return json(await payload(req));
});
