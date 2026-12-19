import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

/**
 * Delete all demo data (Admin → Settings → Danger Zone).
 * ADMIN role only, typed confirmation required. Removes demo content
 * and demo member accounts while keeping: the signed-in administrator,
 * site settings, policy pages, voting/forum categories, role
 * permissions and the audit log. This is destructive and cannot be
 * undone from the dashboard — back up first. Uploaded files under
 * public/uploads/ are not removed.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  rateLimitIp(req, "demo-data-delete", 5, 60 * 60_000, String(me.id));
  if (me.role !== "ADMIN") {
    throw new ApiError(403, "Only an administrator can delete demo data");
  }
  const body = await readBody(req);
  if (body.confirm !== "DELETE") {
    throw new ApiError(400, 'Type DELETE to confirm deleting all demo data');
  }
  const counts = await prisma.$transaction(async (tx) => {
    const out: Record<string, number> = {};
    const del = async (name: string, run: () => Promise<{ count: number }>) => {
      out[name] = (await run()).count;
    };
    await del("newsletterSubscribers", () => tx.newsletterSubscriber.deleteMany());
    await del("ticketMessages", () => tx.ticketMessage.deleteMany());
    await del("supportTickets", () => tx.supportTicket.deleteMany());
    await del("votes", () => tx.vote.deleteMany());
    await del("comments", () => tx.comment.deleteMany());
    await del("forumReports", () => tx.forumReport.deleteMany());
    await del("forumHelpfulVotes", () => tx.forumHelpfulVote.deleteMany());
    await del("forumRatings", () => tx.forumThreadRating.deleteMany());
    await del("forumReplies", () => tx.forumReply.deleteMany());
    await del("forumThreads", () => tx.forumThread.deleteMany());
    await del("petitions", () => tx.petition.deleteMany());
    await del("blogPosts", () => tx.blogPost.deleteMany());
    await del("rsvps", () => tx.rsvp.deleteMany());
    await del("meetings", () => tx.meeting.deleteMany());
    await del("tasks", () => tx.task.deleteMany());
    await del("milestones", () => tx.milestone.deleteMany());
    await del("backlogItems", () => tx.backlogItem.deleteMany());
    await del("roadmapItems", () => tx.roadmapItem.deleteMany());
    await del("projects", () => tx.project.deleteMany());
    await del("sprints", () => tx.sprint.deleteMany());
    await del("releases", () => tx.release.deleteMany());
    await del("notifications", () => tx.notification.deleteMany());
    await del("broadcasts", () => tx.broadcast.deleteMany());
    await del("deactivationRequests", () => tx.deactivationRequest.deleteMany());
    // Demo member accounts go too; the signed-in administrator stays.
    await del("users", () => tx.user.deleteMany({ where: { id: { not: me.id } } }));
    return out;
  });
  await audit(me.id, "demo_data_deleted", "Admin deleted all demo data", counts);
  return json({ ok: true, deleted: counts });
});
