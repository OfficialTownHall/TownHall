import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";
import { hasPermission, requireAdmin } from "@/lib/auth";
import { petitionOut, petitionInclude, meetingOut } from "@/lib/serialize";
import { adminChartData, overviewTimeframeChartData, parseOverviewStatistic, parseOverviewTimeframe } from "@/lib/chart-data";
import { openTicketOverviewRecords } from "@/lib/tickets";

export const GET = handle(async (req: Request) => {
  const me = await requireAdmin(req, "view_reports");
  // Audit details/IPs are manage_settings data (mirrors
  // /api/admin/security/audit): a view_reports-only role gets the
  // same stripped recent-activity shape as the topbar bell.
  const canSeeAuditDetails = await hasPermission(me, "manage_settings");
  const params = new URL(req.url).searchParams;
  const timeframe = parseOverviewTimeframe(params.get("timeframe"));
  const statistic = parseOverviewStatistic(params.get("statistic"));
  const [members, petitions, activePetitions, votes, posts, draftPosts, meetings,
    projects, pending, flaggedComments, notificationsSent, deactivationRequests,
    forumThreads, newsletterSubscribers, newsletterTotal, newsletterUnsubscribed, openTicketRecords, categories, recentAudit, upcoming, upcomingMeetingsCount, charts] = await Promise.all([
    prisma.user.count({ where: { status: { not: "DEACTIVATED" } } }),
    prisma.petition.count(),
    prisma.petition.count({ where: { status: "ACTIVE" } }),
    prisma.vote.count(),
    prisma.blogPost.count({ where: { status: "PUBLISHED" } }),
    prisma.blogPost.count({ where: { status: "DRAFT" } }),
    prisma.meeting.count(),
    /* "Open Projects" excludes completed/archived work. */
    prisma.project.count({ where: { status: { notIn: ["COMPLETED", "ARCHIVED"] } } }),
    prisma.petition.findMany({ where: { status: "PENDING" }, include: petitionInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.comment.count({ where: { status: { in: ["FLAGGED", "PENDING"] } } }),
    prisma.notification.count(),
    prisma.deactivationRequest.count({ where: { status: "PENDING" } }),
    prisma.forumThread.count(),
    /* Newsletter card (Brian 2026-12-19): derived live from the
       real email list — subscribed is the card number (matching
       View Email List), total/unsubscribed clarify the list size. */
    prisma.newsletterSubscriber.count({ where: { status: "SUBSCRIBED" } }),
    prisma.newsletterSubscriber.count(),
    prisma.newsletterSubscriber.count({ where: { status: "UNSUBSCRIBED" } }),
    /* Ticket cards (Brian 2026-12-19): Open = status not
       Resolved/Closed; Awaiting Response = open tickets whose last
       public reply is from the Member, or with no staff public
       reply yet (internal notes never count — lib/tickets.ts). */
    openTicketOverviewRecords(),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" }, include: { petitions: { include: { votes: { select: { choice: true } } } } } }),
    canSeeAuditDetails
      ? prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { user: { select: { id: true, name: true } } } })
      : prisma.auditLog.findMany({
          orderBy: { createdAt: "desc" }, take: 20,
          select: {
            id: true, action: true, target: true, createdAt: true,
            user: { select: { id: true, name: true } },
          },
        }),
    prisma.meeting.findMany({ where: { startsAt: { gte: new Date() }, status: "SCHEDULED" }, include: { rsvps: true }, orderBy: { startsAt: "asc" }, take: 5 }),
    /* Card total is every scheduled future meeting, not the 5 listed. */
    prisma.meeting.count({ where: { startsAt: { gte: new Date() }, status: "SCHEDULED" } }),
    adminChartData(),
  ]);
  const timeframeCharts = await overviewTimeframeChartData(timeframe, statistic);
  const votesByCategory = categories.map((c) => {
    const all = c.petitions.flatMap((p) => p.votes);
    return {
      category: c.name, slug: c.slug, petitions: c.petitions.length,
      yes: all.filter((v) => v.choice === "YES").length,
      no: all.filter((v) => v.choice === "NO").length, total: all.length,
    };
  });
  return json({
    stats: {
      members, petitions, activePetitions, votes, posts, draftPosts, meetings,
      projects, openProjects: projects, pendingPetitions: pending.length,
      flaggedComments, commentsInReview: flaggedComments,
      notificationsSent, deactivationRequests, forumThreads,
      upcomingMeetings: upcomingMeetingsCount,
      newsletterSubscribers, newsletterTotal, newsletterUnsubscribed,
      openTickets: openTicketRecords.length,
      ticketsAwaitingResponse: openTicketRecords.filter(
        (t) => t.awaitingResponse).length,
    },
    votesByCategory,
    charts: { ...charts, timeframe: timeframeCharts },
    pendingPetitions: pending.map((p) => petitionOut(p, me.id)),
    recentAudit, upcomingMeetings: upcoming.map((m) => meetingOut(m, me.id, { admin: true })),
  });
});
