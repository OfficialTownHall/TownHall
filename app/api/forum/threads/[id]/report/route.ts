import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, num, idParam, ApiError } from "@/lib/api";
import { requireActiveUser, assertNotMaintenance, audit } from "@/lib/auth";
import { createTicket } from "@/lib/tickets";

/** POST /api/forum/threads/:id/report {reason, replyId?} (auth).
 * Report Abuse: targets the thread itself, or one comment when replyId
 * is sent. Saved as an OPEN ForumReport for the admin moderation queue. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "forum-report", 30, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  const { id } = await ctx.params;
  const threadId = idParam(id);
  const body = await readBody(req);
  const reason = str(body.reason);
  if (reason.length > 2000) throw new ApiError(400, "Report reason must be 2,000 characters or fewer");
  if (!reason) throw new ApiError(400, "Please describe the abuse before submitting.");
  const replyId = num(body.replyId);
  const thread = await prisma.forumThread.findUnique({ where: { id: threadId }, select: { id: true, hidden: true, title: true } });
  if (!thread || thread.hidden) throw new ApiError(404, "Thread not found");
  if (replyId !== undefined) {
    const reply = await prisma.forumReply.findUnique({
      where: { id: replyId },
      select: { id: true, threadId: true },
    });
    if (!reply || reply.threadId !== threadId) {
      throw new ApiError(400, "That comment is not part of this thread");
    }
  }
  const report = await prisma.forumReport.create({
    data: {
      reporterId: me.id,
      threadId: replyId === undefined ? threadId : null,
      replyId: replyId ?? null,
      reason,
    },
  });
  // The moderation queue keeps the ForumReport; the same request
  // also opens a support ticket (Admin > Support > List Tickets)
  // and emails the reporter + the ticket admin address. A ticket
  // failure never loses the report itself.
  let ticketReference: string | null = null;
  try {
    const { ticket, mail } = await createTicket({
      body: {
        requesterName: me.name, requesterEmail: me.email,
        subject: `Report Abuse: ${thread.title}`.slice(0, 191),
        description: reason,
        department: "Moderation", category: "Abuse Report",
        priority: "HIGH", source: "report-abuse",
        formData: {
          "Forum thread": `#${threadId} ${thread.title}`,
          ...(replyId !== undefined ? { "Reported comment": `#${replyId}` } : {}),
          "Moderation report": `#${report.id}`,
        },
        pageUrl: `/forum-thread.html?id=${threadId}`,
      },
      requesterUserId: me.id, req,
    });
    ticketReference = ticket.reference;
    await audit(me.id, "ticket.create", `ticket:${ticket.id}`,
      { reference: ticket.reference, source: "report-abuse",
        mailProblems: mail.problems }, req);
  } catch (e) {
    console.error("[tickets] Report Abuse ticket failed:", e);
  }
  return json(
    { report: { id: report.id, status: report.status, createdAt: report.createdAt.toISOString() },
      ticketReference },
    201,
  );
});
