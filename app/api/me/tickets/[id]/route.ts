import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireActiveUser, audit, assertNotMaintenance } from "@/lib/auth";
import {
  MEMBER_TICKET_DETAIL_INCLUDE, assertMemberOwnsTicket,
  emailAdminRequesterReply, getTicketSettings, memberTicketWhere,
  serializeMemberTicket,
} from "@/lib/tickets";

/**
 * Client side > My Tickets > one ticket (Brian 2026-12-19).
 * Ownership is enforced in the query itself (memberTicketWhere) and
 * re-checked with assertMemberOwnsTicket: someone else's ticket is
 * a plain 404. Internal notes never leave the server
 * (serializeMemberTicket filters them).
 */

async function loadOwnTicket(req: Request, id: string) {
  const me = await requireActiveUser(req);
  await assertNotMaintenance(me);
  const ticketId = idParam(id);
  const ticket = await prisma.supportTicket.findFirst({
    where: { id: ticketId, ...memberTicketWhere(me) } as never,
    include: MEMBER_TICKET_DETAIL_INCLUDE,
  });
  return { me, ticket: assertMemberOwnsTicket(ticket, me) };
}

export const GET = handle(async (
  req: Request, ctx: { params: Promise<{ id: string }> },
) => {
  const { id } = await ctx.params;
  const { ticket } = await loadOwnTicket(req, id);
  const settings = await getTicketSettings();
  return json({
    ticket: serializeMemberTicket(ticket as never),
    settings: {
      enabled: settings.enabled,
      clientFormIntegration: settings.clientFormIntegration,
    },
  });
});

/** Member options on their own ticket: close it, or reopen a
 *  resolved/closed one. Recorded as a system message in the
 *  conversation and emailed to the admin address with the member
 *  -reply template, per Ticket System Settings. */
export const PATCH = handle(async (
  req: Request, ctx: { params: Promise<{ id: string }> },
) => {
  const { id } = await ctx.params;
  const { me, ticket: existing } = await loadOwnTicket(req, id);
  rateLimitIp(req, "my-ticket-update", 60, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const action = str(body.action).toLowerCase();
  if (action !== "close" && action !== "reopen") {
    throw new ApiError(400, "Choose Close Ticket or Reopen Ticket");
  }
  const settings = await getTicketSettings();
  const now = new Date();
  let data: Record<string, unknown>;
  let note: string;
  if (action === "close") {
    if (existing.status === "CLOSED") {
      return json({ ticket: serializeMemberTicket(existing as never) });
    }
    data = { status: "CLOSED", closedAt: now, lastReplyAt: now };
    note = `Ticket closed by ${me.name}.`;
  } else {
    if (existing.status !== "CLOSED" && existing.status !== "RESOLVED") {
      return json({ ticket: serializeMemberTicket(existing as never) });
    }
    data = {
      status: "IN_PROGRESS", resolvedAt: null, closedAt: null,
      lastReplyAt: now,
    };
    note = `Ticket reopened by ${me.name}.`;
  }
  await prisma.$transaction(async (tx) => {
    await tx.supportTicket.update({
      where: { id: existing.id }, data: data as never,
    });
    await tx.ticketMessage.create({
      data: {
        ticketId: existing.id, kind: "SYSTEM", authorId: me.id,
        authorName: me.name, body: note,
      },
    });
  });
  const ticket = await prisma.supportTicket.findFirstOrThrow({
    where: { id: existing.id, ...memberTicketWhere(me) } as never,
    include: MEMBER_TICKET_DETAIL_INCLUDE,
  });
  const mail = await emailAdminRequesterReply(
    ticket as never, note, settings, req);
  await audit(me.id, `ticket.member_${action}`, `ticket:${existing.id}`,
    { reference: existing.reference, mailProblems: mail.problems }, req);
  return json({
    ticket: serializeMemberTicket(ticket as never),
    email: { adminSent: Boolean(mail.result?.sent), problems: mail.problems },
  });
});
