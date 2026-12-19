import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, idParam, ApiError, enumVal } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  TICKET_DETAIL_INCLUDE, TICKET_PERMISSION, TICKET_STATUSES, cleanTicketText,
  emailTicketReply, getTicketSettings, serializeTicket,
} from "@/lib/tickets";

/**
 * Reply to a ticket: a public reply (emailed to the requester when
 * Ticket System Settings say so) or an internal note (staff only,
 * never emailed). Optionally moves the ticket to a new status in
 * the same action (e.g. reply + Waiting on Requester, reply + Close).
 */
export const POST = handle(async (
  req: Request, ctx: { params: Promise<{ id: string }> },
) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "admin-ticket-reply", 240, 60 * 60_000, String(me.id));
  const { id } = await ctx.params;
  const ticketId = idParam(id);
  const body = await readBody(req);
  const text = cleanTicketText(body.body ?? body.message);
  if (!text) throw new ApiError(400, "Please write a reply first");
  const internal = body.internal === true ||
    str(body.kind).toUpperCase() === "INTERNAL_NOTE";
  const settings = await getTicketSettings();
  const existing = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
  });
  if (!existing) throw new ApiError(404, "Ticket not found");

  const now = new Date();
  const ticketData: Record<string, unknown> = { lastReplyAt: now };
  if (!internal && !existing.firstResponseAt) {
    ticketData.firstResponseAt = now;
  }
  if (body.status !== undefined && str(body.status)) {
    const status = enumVal(body.status, TICKET_STATUSES,
      existing.status, "status");
    if (status !== existing.status) {
      ticketData.status = status;
      ticketData.resolvedAt = status === "RESOLVED" ? now
        : status === "CLOSED" ? existing.resolvedAt : null;
      ticketData.closedAt = status === "CLOSED" ? now : null;
    }
  }

  const message = await prisma.ticketMessage.create({
    data: {
      ticketId,
      kind: internal ? "INTERNAL_NOTE" : "PUBLIC_REPLY",
      authorId: me.id, authorName: me.name, authorEmail: me.email,
      body: text,
    },
  });
  await prisma.supportTicket.update({
    where: { id: ticketId }, data: ticketData as never,
  });

  // Public replies email the requester (ticket is saved first; a
  // mail failure is recorded on the message and returned, not fatal).
  let email: { sent: boolean; problems: string[] } | null = null;
  if (!internal) {
    const result = await emailTicketReply(
      { ...existing, status: String(ticketData.status ?? existing.status) },
      text, settings, req);
    const sent = Boolean(result?.sent);
    await prisma.ticketMessage.update({
      where: { id: message.id }, data: { emailedToRequester: sent },
    }).catch(() => undefined);
    email = {
      sent,
      problems: result && !sent
        ? [result.skipped || result.errors.join("; ") ||
           "The reply email was not sent"]
        : settings.notifyRequesterOnReply ? []
        : ["Reply emails are switched off in Ticket System Settings"],
    };
  }

  const ticket = await prisma.supportTicket.findUniqueOrThrow({
    where: { id: ticketId },
    include: TICKET_DETAIL_INCLUDE,
  });
  await audit(me.id,
    internal ? "admin.ticket.internal_note" : "admin.ticket.reply",
    `ticket:${ticketId}`,
    { reference: existing.reference, emailSent: email?.sent ?? null }, req);
  return json({
    ticket: serializeTicket(ticket as never, settings),
    message: { id: message.id, kind: message.kind },
    email,
  }, 201);
});
