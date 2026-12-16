import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { petitionOut, petitionInclude, meetingOut } from "@/lib/serialize";

export const GET = handle(async (req: Request) => {
  const me = await requireAdmin(req, "view_reports");
  const [members, petitions, votes, posts, meetings, projects, pending, flaggedComments,
    categories, recentAudit, upcoming] = await Promise.all([
    prisma.user.count({ where: { status: { not: "DEACTIVATED" } } }),
    prisma.petition.count(), prisma.vote.count(),
    prisma.blogPost.count(), prisma.meeting.count(), prisma.project.count(),
    prisma.petition.findMany({ where: { status: "PENDING" }, include: petitionInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.comment.count({ where: { status: { in: ["FLAGGED", "PENDING"] } } }),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" }, include: { petitions: { include: { votes: { select: { choice: true } } } } } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { user: { select: { id: true, name: true } } } }),
    prisma.meeting.findMany({ where: { startsAt: { gte: new Date() }, status: "SCHEDULED" }, include: { rsvps: true }, orderBy: { startsAt: "asc" }, take: 5 }),
  ]);
  const votesByCategory = categories.map((c) => {
    const all = c.petitions.flatMap((p) => p.votes);
    return {
      category: c.name, slug: c.slug, petitions: c.petitions.length,
      yes: all.filter((v) => v.choice === "YES").length,
      no: all.filter((v) => v.choice === "NO").length, total: all.length,
    };
  });
  return json({
    stats: { members, petitions, votes, posts, meetings, projects, pendingPetitions: pending.length, flaggedComments },
    votesByCategory,
    pendingPetitions: pending.map((p) => petitionOut(p, me.id)),
    recentAudit, upcomingMeetings: upcoming.map((m) => meetingOut(m, me.id, { admin: true })),
  });
});
