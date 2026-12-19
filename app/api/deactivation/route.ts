import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { requireUser, notifyAdmins, audit } from "@/lib/auth";
import { createTicket } from "@/lib/tickets";

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "deactivation", 10, 60 * 60_000, String(me.id));
  const reason = str((await readBody(req)).reason);
  if (reason.length > 2000) throw new ApiError(400, "Reason must be 2,000 characters or fewer");
  const existing = await prisma.deactivationRequest.findFirst({
    where: { userId: me.id, status: "PENDING" },
  });
  if (existing) return json({ request: existing });
  const request = await prisma.deactivationRequest.create({
    data: { userId: me.id, reason: reason || undefined },
  });
  await notifyAdmins("deactivation", "Account deactivation requested", me.email, "/admin/security.html");
  await audit(me.id, "deactivation.request", `user:${me.id}`, reason, req);
  // The same request also opens a support ticket (Admin > Support >
  // List Tickets) and emails the member + the ticket admin address.
  // The deactivation request above is the record of truth; a ticket
  // failure never loses it.
  let ticketReference: string | null = null;
  try {
    const permanent = /permanent/i.test(reason);
    const personal = /personal information/i.test(reason);
    const { ticket, mail } = await createTicket({
      body: {
        requesterName: me.name, requesterEmail: me.email,
        subject: permanent ? "Permanent account deletion requested"
          : personal ? "Delete personal information requested"
          : "Account deactivation requested",
        description: reason || "Account deactivation requested from account settings.",
        department: "Account Help",
        category: permanent ? "Permanent Account Deletion"
          : personal ? "Delete Personal Information"
          : "Account Deactivation",
        priority: "HIGH", source: "account-deactivation",
        formData: { "Deactivation request": `#${request.id}` },
        pageUrl: "/account-deactivation.html",
      },
      requesterUserId: me.id, req,
    });
    ticketReference = ticket.reference;
    await audit(me.id, "ticket.create", `ticket:${ticket.id}`,
      { reference: ticket.reference, source: "account-deactivation",
        mailProblems: mail.problems }, req);
  } catch (e) {
    console.error("[tickets] deactivation ticket failed:", e);
  }
  return json({ request, ticketReference }, 201);
});

/** Turning the Temporarily Deactivate toggle off cancels a pending request. */
export const DELETE = handle(async (req: Request) => {
  const me = await requireUser(req);
  const cancelled = await prisma.deactivationRequest.updateMany({
    where: { userId: me.id, status: "PENDING" },
    data: { status: "REJECTED", reason: "Cancelled by member" },
  });
  await audit(me.id, "deactivation.cancel", `user:${me.id}`, undefined, req);
  return json({ cancelled: cancelled.count });
});
