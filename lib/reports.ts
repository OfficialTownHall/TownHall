import { prisma } from "./prisma";

export async function reportAggregates() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const activityStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const [members, petitions, votes, posts, meetings, projects, comments,
    petitionByStatus, projectByStatus, membersByRole, categories, topPetitions, blogViews,
    votesThisMonth, newMembers, rsvpsGoing, rsvpsTotal, activityPetitions] =
    await Promise.all([
      prisma.user.count({ where: { status: { not: "DEACTIVATED" } } }),
      prisma.petition.count(), prisma.vote.count(),
      prisma.blogPost.count(), prisma.meeting.count(), prisma.project.count(),
      prisma.comment.count(),
      prisma.petition.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.project.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
      prisma.category.findMany({
        orderBy: { sortOrder: "asc" },
        include: { petitions: { include: { votes: { select: { choice: true } } } } },
      }),
      prisma.petition.findMany({
        include: { votes: { select: { choice: true } }, category: true, author: { select: { name: true } } },
      }),
      prisma.blogPost.aggregate({ _sum: { views: true } }),
      prisma.vote.count({ where: { createdAt: { gte: monthStart } } }),
      prisma.user.count({
        where: { status: { not: "DEACTIVATED" }, createdAt: { gte: monthStart } },
      }),
      prisma.rsvp.count({ where: { status: "GOING" } }),
      prisma.rsvp.count(),
      prisma.petition.findMany({
        where: {
          OR: [
            { createdAt: { gte: activityStart } },
            { updatedAt: { gte: activityStart } },
          ],
        },
        select: { status: true, createdAt: true, updatedAt: true },
      }),
    ]);
  const group = (rows: { status?: string; role?: string; _count: { _all: number } }[], key: "status" | "role") =>
    Object.fromEntries(rows.map((r) => [String(r[key]), r._count._all]));
  const yes = topPetitions.reduce((n, p) => n + p.votes.filter((v) => v.choice === "YES").length, 0);
  const no = votes - yes;
  const top = topPetitions
    .map((p) => ({
      id: p.id, title: p.title, status: p.status, category: p.category.name,
      author: p.author.name,
      yes: p.votes.filter((v) => v.choice === "YES").length,
      no: p.votes.filter((v) => v.choice === "NO").length,
      total: p.votes.length, createdAt: p.createdAt,
    }))
    .sort((a, b) => b.total - a.total).slice(0, 10);

  const petitionsByStatus = group(petitionByStatus, "status");
  const passedPetitions = petitionsByStatus.APPROVED ?? 0;

  // Petition Activity chart: created vs. resolved for the last 6 months.
  // Resolved = APPROVED/CLOSED/REJECTED, bucketed by last update.
  const petitionActivity = Array.from({ length: 6 }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const end = new Date(now.getFullYear(), now.getMonth() - (4 - i), 1);
    const inRange = (d: Date) => d >= start && d < end;
    return {
      label: start.toLocaleDateString("en-US", { month: "short" }),
      created: activityPetitions.filter((p) => inRange(p.createdAt)).length,
      resolved: activityPetitions.filter(
        (p) =>
          ["APPROVED", "CLOSED", "REJECTED"].includes(p.status) &&
          inRange(p.updatedAt),
      ).length,
    };
  });

  return {
    totals: { members, petitions, votes, yes, no, posts, meetings, projects, comments, blogViews: blogViews._sum.views ?? 0 },
    // Stat cards on admin/reports.html. Real figures (not all-time totals
    // relabelled): votes/members are this calendar month; attendance is
    // GOING RSVPs as a share of all RSVPs (null when nobody has RSVP'd).
    stats: {
      votesThisMonth,
      newMembers,
      petitionApprovalRate: petitions ? passedPetitions / petitions : 0,
      passedPetitions,
      totalPetitions: petitions,
      meetingAttendance: rsvpsTotal ? rsvpsGoing / rsvpsTotal : null,
    },
    petitionActivity,
    petitionsByStatus,
    projectsByStatus: group(projectByStatus, "status"),
    membersByRole: group(membersByRole, "role"),
    votesByCategory: categories.map((c) => {
      const all = c.petitions.flatMap((p) => p.votes);
      return {
        category: c.name, slug: c.slug, petitions: c.petitions.length,
        yes: all.filter((v) => v.choice === "YES").length,
        no: all.filter((v) => v.choice === "NO").length, total: all.length,
      };
    }),
    topPetitions: top,
  };
}
