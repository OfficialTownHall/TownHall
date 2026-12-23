import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { getSessionUser, audit, assertNotMaintenance } from "@/lib/auth";
import {
  TICKET_CATEGORIES, createTicket, getTicketSettings,
} from "@/lib/tickets";

/**
 * Public ticket endpoint for the client-side request/message forms
 * (support.html contact form). No account is required when public
 * submissions are on in Ticket System Settings; signed-in members
 * are linked to the ticket. Spam controls: rate limits (IP + email),
 * a honeypot field ("website" — humans never see/fill it), strict
 * validation/sanitisation in lib/tickets.ts, and same-origin CSRF
 * checks from handle().
 */

export const GET = handle(async () => {
  const settings = await getTicketSettings();
  // Public form configuration only — never the admin email/templates.
  return json({
    enabled: settings.enabled,
    clientFormIntegration: settings.clientFormIntegration,
    allowPublicSubmissions: settings.allowPublicSubmissions,
    departments: settings.departments,
    categories: TICKET_CATEGORIES,
    defaultDepartment: settings.defaultDepartment,
    defaultPriority: settings.defaultPriority,
  });
});

export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  // Honeypot: a filled hidden field means a bot. Pretend success so
  // it learns nothing, but create nothing and send no mail.
  if (str(body.website) || str(body.company_website)) {
    return json({ ok: true, reference: null }, 201);
  }
  const email = str(body.requesterEmail ?? body.email).toLowerCase();
  rateLimitIp(req, "ticket-create", 10, 60 * 60_000, email);
  const settings = await getTicketSettings();
  if (!settings.enabled) {
    throw new ApiError(503, "The support ticket system is currently switched off");
  }
  const user = await getSessionUser(req).catch(() => null);
  await assertNotMaintenance(user);
  if (!user && !settings.allowPublicSubmissions) {
    throw new ApiError(401,
      "Please sign in to submit a support ticket");
  }
  if (user && user.status === "SUSPENDED") {
    throw new ApiError(403, "Your account is suspended");
  }
  // Signed-in members cannot spoof another requester identity.
  const payload = user
    ? { ...body, requesterName: user.name, requesterEmail: user.email }
    : body;
  const { ticket, mail } = await createTicket({
    body: payload, settings, staff: false,
    requesterUserId: user?.id ?? null, req,
  });
  await audit(user?.id ?? null, "ticket.create", `ticket:${ticket.id}`,
    { reference: ticket.reference, source: ticket.source,
      mailProblems: mail.problems }, req);
  return json({
    ok: true,
    ticket: {
      id: ticket.id, reference: ticket.reference,
      subject: ticket.subject, status: ticket.status,
      department: ticket.department, priority: ticket.priority,
    },
    reference: ticket.reference,
    // The ticket is saved even if mail failed; say so plainly.
    email: {
      requesterSent: Boolean(mail.requester?.sent),
      adminSent: Boolean(mail.admin?.sent),
      problems: mail.problems.length ? ["Email could not be sent. Your submission was saved."] : [],
    },
  }, 201);
});
