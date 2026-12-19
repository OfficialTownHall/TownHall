import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, idParam, ApiError } from "@/lib/api";
import { requireActiveUser, audit, assertNotMaintenance } from "@/lib/auth";
import {
  MEMBER_TICKET_DETAIL_INCLUDE, assertMemberOwnsTicket, cleanTicketText,
  emailAdminRequesterReply, getTicketSettings, memberTicketWhere,
  serializeMemberTicket,
} from "@/lib/tickets";

/**
 * Client side > My Tickets > reply (Brian 2026-12-19). Only the
 * ticket's own member may reply (someone else's ticket is a 404).
 * The reply is a REQUESTER_MESSAGE, reopens a waiting/resolved/
 * closed ticket (same rule as the support-page reply form), and
 * emails the admin address with the Admin Member-Reply template
 * per Ticket System Settings. Internal notes are never returned.
 */
export const POST = handle(async (
  req: Request, ctx: { params: Promise<{ id: string }> },
) => {
  const me = await requireActiveUser(req);
  await assertNotMaintenance(me);
  rateLimitIp(req, "my-ticket-reply", 30, 60 * 60_000, String(me.id));
  const { id } = await ctx.params;
  const ticketId = idParam(id);
  const body = await readBody(req);
  const text = cleanTicketText(body.body ?? body.message);
  if (!text) throw new ApiError(400, "Please write your reply first");
  const settings = await getTicketSettings();
  if (!settings.enabled) {
    throw new ApiError(503,
      "The support ticket system is currently switched off");
  }
  const existing = assertMemberOwnsTicket(
    await prisma.supportTicket.findFirst({
      where: { id: ticketId, ...memberTicketWhere(me) } as never,
    }),
    me,
  );
  const now = new Date();
  const reopen = ["WAITING_ON_REQUESTER", "RESOLVED", "CLOSED"]
    .includes(existing.status);
  const message = await prisma.ticketMessage.create({
    data: {
      ticketId: existing.id, kind: "REQUESTER_MESSAGE",
      authorId: me.id, authorName: me.name, authorEmail: me.email,
      body: text,
    },
  });
  await prisma.supportTicket.update({
    where: { id: existing.id },
    data: {
      lastReplyAt: now,
      ...(reopen
        ? { status: "IN_PROGRESS" as never, resolvedAt: null, closedAt: null }
        : {}),
    },
  });
  const ticket = await prisma.supportTicket.findFirstOrThrow({
    where: { id: existing.id, ...memberTicketWhere(me) } as never,
    include: MEMBER_TICKET_DETAIL_INCLUDE,
  });
  const mail = await emailAdminRequesterReply(
    ticket as never, text, settings, req);
  await audit(me.id, "ticket.member_reply", `ticket:${existing.id}`,
    { reference: existing.reference, mailProblems: mail.problems }, req);
  return json({
    ticket: serializeMemberTicket(ticket as never),
    message: { id: message.id, kind: message.kind },
    email: { adminSent: Boolean(mail.result?.sent), problems: mail.problems },
  }, 201);
});
