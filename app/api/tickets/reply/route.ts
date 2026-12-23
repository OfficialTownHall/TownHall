import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { getSessionUser, audit, assertNotMaintenance } from "@/lib/auth";
import {
  cleanTicketText, emailAdminRequesterReply, getTicketSettings,
  ticketReplyTokenMatches,
} from "@/lib/tickets";

/**
 * Requester reply to an existing ticket (support.html "Reply to a
 * ticket" form). Ownership is proven by the ticket reference + the
 * email address on the ticket (signed-in members must match their
 * account email or be the linked requester). The reply is added to
 * the conversation, reopens a waiting/resolved/closed ticket, and
 * emails the admin address (adminRequesterReply template).
 */
export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  if (str(body.website) || str(body.company_website)) {
    return json({ ok: true }, 201); // honeypot: pretend success
  }
  const reference = str(body.reference).slice(0, 40);
  const email = str(body.email ?? body.requesterEmail).toLowerCase();
  rateLimitIp(req, "ticket-reply", 10, 60 * 60_000, email || reference);
  const message = cleanTicketText(body.message ?? body.body);
  if (!reference) throw new ApiError(400, "Your ticket reference is required");
  if (!message) throw new ApiError(400, "Please write your reply first");
  const settings = await getTicketSettings();
  if (!settings.enabled) {
    throw new ApiError(503, "The support ticket system is currently switched off");
  }
  const user = await getSessionUser(req).catch(() => null);
  await assertNotMaintenance(user);
  const ticket = await prisma.supportTicket.findUnique({
    where: { reference },
  });
  // Same response whether the reference or the email is wrong, so
  // the endpoint cannot be used to probe for tickets.
  // Reference + email is not proof (references are sequential):
  // anonymous replies need the private reply token from the
  // confirmation/staff-reply email. A signed-in owner (linked
  // account, or verified matching email) does not.
  const token = str(body.token ?? body.replyToken);
  const owner = ticket && (
    (ticket.requesterEmail.toLowerCase() === email &&
      ticketReplyTokenMatches((ticket as { replyTokenHash?: string | null }).replyTokenHash, token)) ||
    (user && (ticket.requesterUserId === user.id ||
      (user.emailVerifiedAt &&
        ticket.requesterEmail.toLowerCase() === user.email.toLowerCase())))
  );
  if (!ticket || !owner) {
    throw new ApiError(404,
      "We could not find a ticket with that reference, email address and reply token. " +
      "Use the private reply link from your ticket email, or sign in and use My Tickets.");
  }
  const now = new Date();
  const reopen = ["WAITING_ON_REQUESTER", "RESOLVED", "CLOSED"]
    .includes(ticket.status);
  await prisma.ticketMessage.create({
    data: {
      ticketId: ticket.id, kind: "REQUESTER_MESSAGE",
      authorId: user?.id ?? ticket.requesterUserId,
      authorName: ticket.requesterName,
      authorEmail: ticket.requesterEmail, body: message,
    },
  });
  const updated = await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: {
      lastReplyAt: now,
      ...(reopen
        ? { status: "IN_PROGRESS" as never, resolvedAt: null, closedAt: null }
        : {}),
    },
  });
  const mail = await emailAdminRequesterReply(updated, message, settings, req);
  await audit(user?.id ?? null, "ticket.requester_reply",
    `ticket:${ticket.id}`,
    { reference: ticket.reference, mailProblems: mail.problems }, req);
  return json({
    ok: true, reference: ticket.reference, status: updated.status,
    email: {
      adminSent: Boolean(mail.result?.sent),
      problems: mail.problems.length ? ["Email could not be sent. Your submission was saved."] : [],
    },
  }, 201);
});
