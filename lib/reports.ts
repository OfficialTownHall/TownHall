import { prisma } from "./prisma";
import { adminChartData } from "./chart-data";

export async function reportAggregates() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const activityStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const [members, petitions, votes, posts, meetings, projects, comments,
    petitionByStatus, projectByStatus, membersByRole, categories, voteGroups, blogViews,
    votesThisMonth, newMembers, rsvpsGoing, rsvpsTotal, activityPetitions] =
    await Promise.all([
      prisma.user.count({ where: { status: { not: "DEACTIVATED" } } }),
      prisma.petition.count(), prisma.vote.count(),
      prisma.blogPost.count(), prisma.meeting.count(), prisma.project.count(),
      prisma.comment.count(),
      prisma.petition.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.project.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
      // Aggregates in the database, not every petition+vote row in
      // memory (report endpoints must stay cheap as data grows).
      prisma.category.findMany({
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, slug: true,
          _count: { select: { petitions: true } } },
      }),
      prisma.vote.groupBy({
        by: ["petitionId", "choice"], _count: { _all: true },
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
  const yes = voteGroups
    .filter((g) => g.choice === "YES")
    .reduce((n, g) => n + g._count._all, 0);
  const no = votes - yes;
  const perPetition = new Map<number, { yes: number; no: number }>();
  for (const g of voteGroups) {
    const e = perPetition.get(g.petitionId) ?? { yes: 0, no: 0 };
    if (g.choice === "YES") e.yes = g._count._all; else e.no = g._count._all;
    perPetition.set(g.petitionId, e);
  }
  const topIds = [...perPetition.entries()]
    .sort((a, b) => (b[1].yes + b[1].no) - (a[1].yes + a[1].no))
    .slice(0, 10).map(([id]) => id);
  const topRows = topIds.length ? await prisma.petition.findMany({
    where: { id: { in: topIds } },
    select: { id: true, title: true, status: true, createdAt: true,
      category: { select: { name: true } },
      author: { select: { name: true } } },
  }) : [];
  const top = topRows.map((p) => {
    const e = perPetition.get(p.id) ?? { yes: 0, no: 0 };
    return { id: p.id, title: p.title, status: p.status,
      category: p.category.name, author: p.author.name,
      yes: e.yes, no: e.no, total: e.yes + e.no, createdAt: p.createdAt };
  }).sort((a, b) => b.total - a.total);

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
    votesByCategory: await (async () => {
      const petitionCats = perPetition.size ? await prisma.petition.findMany({
        where: { id: { in: [...perPetition.keys()] } },
        select: { id: true, categoryId: true },
      }) : [];
      const catOf = new Map(petitionCats.map((p) => [p.id, p.categoryId]));
      return categories.map((c) => {
        let y = 0, n = 0;
        for (const [pid, e] of perPetition) {
          if (catOf.get(pid) === c.id) { y += e.yes; n += e.no; }
        }
        return { category: c.name, slug: c.slug,
          petitions: c._count.petitions, yes: y, no: n, total: y + n };
      });
    })(),
    topPetitions: top,
    charts: await adminChartData(),
  };
}
