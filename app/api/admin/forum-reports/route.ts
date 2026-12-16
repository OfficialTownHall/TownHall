import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";

/** GET /api/admin/forum-reports — Report Abuse submissions from
 * forum-thread.html, newest first. Shown in the admin moderation queue. */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "moderate_comments");
  const rows = await prisma.forumReport.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: {
      reporter: { select: { id: true, name: true } },
      thread: { select: { id: true, title: true } },
      reply: {
        select: {
          id: true,
          body: true,
          authorName: true,
          author: { select: { name: true } },
          thread: { select: { id: true, title: true } },
        },
      },
    },
  });
  return json({
    reports: rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      status: r.status,
      reporterId: r.reporterId,
      reporterName: r.reporter.name,
      threadId: r.threadId ?? r.reply?.thread.id ?? null,
      threadTitle: r.thread?.title ?? r.reply?.thread.title ?? null,
      replyId: r.replyId,
      replyAuthorName: r.reply ? (r.reply.author?.name ?? r.reply.authorName ?? "Member") : null,
      createdAt: r.createdAt.toISOString(),
    })),
  });
});
