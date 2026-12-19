import { prisma } from "./prisma";
import {
  AWAITING_RESPONSE_DEFINITION, OPEN_TICKETS_DEFINITION,
  openTicketOverviewRecords, ticketStatusLabel,
} from "./tickets";

/* Real chart datasets for Admin Overview / Reports (Brian 2026-12-18):
   monthly series and doughnut groupings derived from records, never
   authored sample numbers. */

export function monthBuckets(n: number) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    return {
      start: d,
      end: new Date(d.getFullYear(), d.getMonth() + 1, 1),
      label: d.toLocaleDateString("en-US", { month: "short" }),
    };
  });
}

function bucketize(dates: Date[], buckets: ReturnType<typeof monthBuckets>) {
  return buckets.map(
    (b) => dates.filter((d) => d >= b.start && d < b.end).length,
  );
}

const PETITION_LABEL: Record<string, string> = {
  ACTIVE: "Active",
  PENDING: "Pending Review",
  APPROVED: "Passed",
  FLAGGED: "Flagged",
  CLOSED: "Closed",
  REJECTED: "Rejected",
};
const PROJECT_LABEL: Record<string, string> = {
  PLANNING: "Planning",
  IN_PROGRESS: "In Progress",
  ON_TRACK: "On Track",
  AT_RISK: "At Risk",
  BACKLOG: "Backlog",
  COMPLETED: "Completed",
  ARCHIVED: "Archived",
};

function grouped(rows: { key: string; count: number }[], labels: Record<string, string>) {
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return {
    labels: sorted.map((r) => labels[r.key] ?? r.key),
    values: sorted.map((r) => r.count),
    total: sorted.reduce((a, r) => a + r.count, 0),
  };
}

/* ---- Admin Overview timeframe + statistic (Brian 2026-12-18) ----
   Two dropdowns govern both Overview charts: Statistic (every stat
   card at the top of the page, in the same order and wording) and
   Timeframe. Windows are calendar/clock aligned (see
   overviewTimeframeBuckets).

   Semantics (Brian 2026-12-18: "the graph is showing incorrect
   data. Under total members it shows 10 members every month
   instead of a total of 10 members and which month those members
   joined. This is a bug"): every statistic graphs per-period
   counts — how many records behind the stat card (same
   current-status filter as the card) are dated inside each
   bucket. For Total Members that is the members who joined in
   that period, so the period values sum to the in-window count
   (fresh seed, Past Year: 1,1,1,1,1,1,0,1,1,0,1,1 = 10).
   Records dated before/after the window, or with no date shown,
   are not plotted in any period; the reconciliation counts them
   separately so in-window + before + after + undated equals the
   current stat-card total. Upcoming Meetings is forward-looking:
   its window runs from now over the same span and each bucket
   counts the meetings scheduled in that future bucket. The
   doughnut always breaks down the full current card total, so it
   sums to the card in every timeframe. */
export const OVERVIEW_TIMEFRAMES = [
  "hour", "day", "week", "month", "last6months", "pastyear",
] as const;
export type OverviewTimeframe = (typeof OVERVIEW_TIMEFRAMES)[number];

export function parseOverviewTimeframe(
  value: string | null | undefined,
): OverviewTimeframe {
  return (OVERVIEW_TIMEFRAMES as readonly string[]).includes(value ?? "")
    ? (value as OverviewTimeframe)
    : "month";
}

export const OVERVIEW_STATISTICS = [
  { key: "members", label: "Total Members", unit: "members",
    detail: "members joined", detailSingular: "member joined", breakdownTitle: "Total Members by Role" },
  { key: "active-petitions", label: "Active Petitions", unit: "petitions",
    detail: "currently active petitions created", detailSingular: "currently active petition created",
    breakdownTitle: "Active Petitions by Category" },
  { key: "votes", label: "Votes Cast", unit: "votes",
    detail: "votes cast", detailSingular: "vote cast", breakdownTitle: "Votes Cast by Choice" },
  { key: "open-projects", label: "Open Projects", unit: "projects",
    detail: "currently open projects created", detailSingular: "currently open project created",
    breakdownTitle: "Open Projects by Status" },
  { key: "blog-posts", label: "Blog Posts", unit: "posts",
    detail: "blog posts published", detailSingular: "blog post published", breakdownTitle: "Blog Posts by Category" },
  { key: "upcoming-meetings", label: "Upcoming Meetings", unit: "meetings",
    detail: "meetings scheduled", detailSingular: "meeting scheduled", breakdownTitle: "Upcoming Meetings by Location" },
  { key: "comments-in-review", label: "Comments in Review", unit: "comments",
    detail: "comments in review created", detailSingular: "comment in review created",
    breakdownTitle: "Comments in Review by Status" },
  { key: "notifications-sent", label: "Notifications Sent", unit: "notifications",
    detail: "notifications sent", detailSingular: "notification sent", breakdownTitle: "Notifications Sent by Type" },
  { key: "deactivation-requests", label: "Deactivation Requests", unit: "requests",
    detail: "pending deactivation requests received", detailSingular: "pending deactivation request received",
    breakdownTitle: "Deactivation Requests by Status" },
  /* Newsletter (Brian 2026-12-19): the card counts people currently
     SUBSCRIBED — the same number as "Subscribed" on View Email
     List — while its sub-line and the graph subtitle/XLS also give
     the total list size and unsubscribed count, so subscribed vs
     total is never ambiguous. Per-period bars count currently
     subscribed people by their (latest) signup date. */
  { key: "newsletter-subscribers", label: "Newsletter Subscribers", unit: "subscribers",
    detail: "currently subscribed people who signed up",
    detailSingular: "currently subscribed person who signed up",
    breakdownTitle: "Newsletter Subscribers by Source" },
  /* Ticket stats (Brian 2026-12-19): Open = status is not Resolved
     or Closed; Awaiting Response = open tickets whose last public
     reply is from the Member, or with no staff public reply yet
     (internal notes never count — see lib/tickets.ts). Per-period
     bars count those currently-open / currently-awaiting tickets by
     the date the ticket was created, like the other current-status
     statistics; the doughnut breaks the card down by status. */
  { key: "open-tickets", label: "Open Tickets", unit: "tickets",
    detail: "currently open tickets created",
    detailSingular: "currently open ticket created",
    breakdownTitle: "Open Tickets by Status" },
  { key: "tickets-awaiting-response", label: "Tickets Awaiting Response",
    unit: "tickets",
    detail: "tickets currently awaiting a response, created",
    detailSingular: "ticket currently awaiting a response, created",
    breakdownTitle: "Tickets Awaiting Response by Status" },
] as const;
export type OverviewStatistic = (typeof OVERVIEW_STATISTICS)[number]["key"];

export function parseOverviewStatistic(
  value: string | null | undefined,
): OverviewStatistic {
  const found = OVERVIEW_STATISTICS.find((s) => s.key === value);
  return found ? found.key : "votes";
}

const TIMEFRAME_META: Record<OverviewTimeframe, { label: string; subtitle: string; futureSubtitle: string; window: string; futureWindow: string }> = {
  hour: { label: "Hour", subtitle: "Last hour · 5-minute buckets", futureSubtitle: "Next hour · 5-minute buckets", window: "over the last hour", futureWindow: "in the next hour" },
  day: { label: "Day", subtitle: "Last 24 hours · hourly buckets", futureSubtitle: "Next 24 hours · hourly buckets", window: "over the last 24 hours", futureWindow: "in the next 24 hours" },
  week: { label: "Week", subtitle: "Last 7 days · daily buckets", futureSubtitle: "Next 7 days · daily buckets", window: "over the last 7 days", futureWindow: "in the next 7 days" },
  month: { label: "Month", subtitle: "Last 30 days · daily buckets", futureSubtitle: "Next 30 days · daily buckets", window: "over the last 30 days", futureWindow: "in the next 30 days" },
  last6months: { label: "Last 6 Months", subtitle: "Last 6 months · monthly buckets", futureSubtitle: "Next 6 months · monthly buckets", window: "over the last 6 months", futureWindow: "in the next 6 months" },
  pastyear: { label: "Past Year", subtitle: "Past year · monthly buckets", futureSubtitle: "Next year · monthly buckets", window: "over the past year", futureWindow: "in the next year" },
};

/* Buckets are aligned to the calendar/clock, never rolling windows
   anchored at the current time-of-day (Brian 2026-12-18: the graph
   "is not showing properly"). The old rolling 24-hour buckets
   labelled today's records with yesterday's date and ended the
   Month axis yesterday. Now Week/Month are calendar days ending
   today (starting today for Upcoming Meetings), Hour/Day are
   clock-aligned 5-minute/hour buckets ending with the current
   partial bucket, and Last 6 Months/Past Year are calendar months
   ending with the current month. */
export function overviewTimeframeBuckets(
  key: OverviewTimeframe, now = new Date(), future = false,
) {
  if (key === "last6months" || key === "pastyear") {
    const n = key === "last6months" ? 6 : 12;
    return Array.from({ length: n }, (_, i) => {
      const offset = future ? i : i - (n - 1);
      const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return {
        start,
        end: new Date(start.getFullYear(), start.getMonth() + 1, 1),
        label: start.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
      };
    });
  }
  if (key === "week" || key === "month") {
    const count = key === "week" ? 7 : 30;
    return Array.from({ length: count }, (_, i) => {
      const offset = future ? i : i - (count - 1);
      const start = new Date(now.getFullYear(), now.getMonth(),
        now.getDate() + offset);
      return {
        start,
        end: new Date(start.getFullYear(), start.getMonth(),
          start.getDate() + 1),
        label: key === "week"
          ? start.toLocaleDateString("en-US",
              { weekday: "short", month: "short", day: "numeric" })
          : start.toLocaleDateString("en-US",
              { month: "short", day: "numeric" }),
      };
    });
  }
  const spec = key === "hour"
    ? { count: 12, ms: 5 * 60_000 }
    : { count: 24, ms: 60 * 60_000 };
  const aligned = Math.floor(now.getTime() / spec.ms) * spec.ms;
  return Array.from({ length: spec.count }, (_, i) => {
    const start = new Date(future
      ? aligned + i * spec.ms
      : aligned - (spec.count - 1 - i) * spec.ms);
    return {
      start,
      end: new Date(start.getTime() + spec.ms),
      label: start.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: key === "hour" ? "2-digit" : undefined,
      }),
    };
  });
}

export function bucketizeOverviewRecords(
  dates: Date[],
  buckets: ReturnType<typeof overviewTimeframeBuckets>,
) {
  return bucketize(dates, buckets);
}

/* Reconciliation for the per-period graph: every record behind
   the stat card is counted exactly once — dated inside the
   selected window (the sum of the period values), before it,
   after it, or with no date shown — so the four counts add up to
   the current stat-card total. Undated is the remainder against
   the card total, which covers records whose date is missing or
   invalid as well as any count/record mismatch. */
export function reconcileOverviewRecords(
  dates: Array<Date | null | undefined>,
  buckets: ReturnType<typeof overviewTimeframeBuckets>,
  currentTotal: number,
) {
  const since = buckets[0].start;
  const until = buckets[buckets.length - 1].end;
  let beforeWindow = 0;
  let inWindow = 0;
  let afterWindow = 0;
  for (const d of dates) {
    if (!d || Number.isNaN(d.getTime())) continue;
    if (d < since) beforeWindow++;
    else if (d < until) inWindow++;
    else afterWindow++;
  }
  return {
    inWindow,
    beforeWindow,
    afterWindow,
    undated: currentTotal - inWindow - beforeWindow - afterWindow,
    currentTotal,
  };
}

const ROLE_LABEL: Record<string, string> = {
  ADMIN: "Admin", BOARD: "Board", MODERATOR: "Moderator", MEMBER: "Member",
};
const COMMENT_LABEL: Record<string, string> = {
  PENDING: "Pending", FLAGGED: "Flagged",
};

type StatRecord = { date: Date; group: string };

/* Every statistic queries all records behind its card (same
   current-status filter), not only those inside the window: the
   per-period series plots the in-window ones, the reconciliation
   counts the before/after/undated remainder, and the doughnut
   breaks down the full card total. Upcoming Meetings queries
   every scheduled future meeting for the same reason. */
async function overviewStatRecords(
  statistic: OverviewStatistic, now: Date,
): Promise<{ records: StatRecord[]; currentTotal: number;
  newsletterTotals?: { subscribed: number; total: number; unsubscribed: number };
  extraNote?: string }> {
  switch (statistic) {
    case "members": {
      const [rows, currentTotal] = await Promise.all([
        prisma.user.findMany({
          where: { status: { not: "DEACTIVATED" } },
          select: { createdAt: true, role: true },
        }),
        prisma.user.count({ where: { status: { not: "DEACTIVATED" } } }),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.createdAt, group: ROLE_LABEL[r.role] ?? r.role })) };
    }
    case "active-petitions": {
      const [rows, currentTotal] = await Promise.all([
        prisma.petition.findMany({
          where: { status: "ACTIVE" },
          select: { createdAt: true, category: { select: { name: true } } },
        }),
        prisma.petition.count({ where: { status: "ACTIVE" } }),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.createdAt, group: r.category?.name || "Uncategorized" })) };
    }
    case "votes": {
      const [rows, currentTotal] = await Promise.all([
        prisma.vote.findMany({
          select: { createdAt: true, choice: true } }),
        prisma.vote.count(),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.createdAt, group: r.choice === "YES" ? "Yes" : "No" })) };
    }
    case "open-projects": {
      const open = { status: { notIn: ["COMPLETED", "ARCHIVED"] as ("COMPLETED" | "ARCHIVED")[] } };
      const [rows, currentTotal] = await Promise.all([
        prisma.project.findMany({ where: open,
          select: { createdAt: true, status: true } }),
        prisma.project.count({ where: open }),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.createdAt, group: PROJECT_LABEL[r.status] ?? r.status })) };
    }
    case "blog-posts": {
      /* Published date when set, otherwise the created date. */
      const [rows, currentTotal] = await Promise.all([
        prisma.blogPost.findMany({
          where: { status: "PUBLISHED" },
          select: { createdAt: true, publishedAt: true, category: true },
        }),
        prisma.blogPost.count({ where: { status: "PUBLISHED" } }),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.publishedAt ?? r.createdAt,
        group: r.category || "Uncategorized" })) };
    }
    case "upcoming-meetings": {
      const [rows, currentTotal] = await Promise.all([
        prisma.meeting.findMany({
          where: { status: "SCHEDULED", startsAt: { gte: now } },
          select: { startsAt: true, location: true },
        }),
        prisma.meeting.count({
          where: { status: "SCHEDULED", startsAt: { gte: now } } }),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.startsAt, group: r.location || "No location set" })) };
    }
    case "comments-in-review": {
      const inReview = { status: { in: ["FLAGGED", "PENDING"] as ("FLAGGED" | "PENDING")[] } };
      const [rows, currentTotal] = await Promise.all([
        prisma.comment.findMany({ where: inReview,
          select: { createdAt: true, status: true } }),
        prisma.comment.count({ where: inReview }),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.createdAt, group: COMMENT_LABEL[r.status] ?? r.status })) };
    }
    case "notifications-sent": {
      const [rows, currentTotal] = await Promise.all([
        prisma.notification.findMany({
          select: { createdAt: true, type: true } }),
        prisma.notification.count(),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.createdAt,
        group: r.type.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) || "Notification" })) };
    }
    case "newsletter-subscribers": {
      const [rows, subscribed, total, unsubscribed] = await Promise.all([
        prisma.newsletterSubscriber.findMany({
          where: { status: "SUBSCRIBED" },
          select: { subscribedAt: true, source: true },
        }),
        prisma.newsletterSubscriber.count({ where: { status: "SUBSCRIBED" } }),
        prisma.newsletterSubscriber.count(),
        prisma.newsletterSubscriber.count({ where: { status: "UNSUBSCRIBED" } }),
      ]);
      const sourceLabel = (v: string) => v === "footer"
        ? "Website footer"
        : v.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) || "Unknown";
      return { currentTotal: subscribed,
        newsletterTotals: { subscribed, total, unsubscribed },
        records: rows.map((r) => ({
          date: r.subscribedAt, group: sourceLabel(r.source) })) };
    }
    case "open-tickets":
    case "tickets-awaiting-response": {
      const open = await openTicketOverviewRecords();
      const rows = statistic === "open-tickets"
        ? open : open.filter((r) => r.awaitingResponse);
      return { currentTotal: rows.length,
        extraNote: statistic === "open-tickets"
          ? OPEN_TICKETS_DEFINITION
          : AWAITING_RESPONSE_DEFINITION,
        records: rows.map((r) => ({
          date: r.createdAt, group: ticketStatusLabel(r.status) })) };
    }
    case "deactivation-requests": {
      const [rows, currentTotal] = await Promise.all([
        prisma.deactivationRequest.findMany({
          where: { status: "PENDING" },
          select: { createdAt: true, status: true } }),
        prisma.deactivationRequest.count({ where: { status: "PENDING" } }),
      ]);
      return { currentTotal, records: rows.map((r) => ({
        date: r.createdAt, group: "Pending" })) };
    }
  }
}

export async function overviewTimeframeChartData(
  key: OverviewTimeframe,
  statistic: OverviewStatistic = "votes",
) {
  const meta = OVERVIEW_STATISTICS.find((s) => s.key === statistic)
    ?? OVERVIEW_STATISTICS[2];
  const future = statistic === "upcoming-meetings";
  const now = new Date();
  const buckets = overviewTimeframeBuckets(key, now, future);
  const { records: queried, currentTotal, newsletterTotals,
    extraNote: recordExtraNote } =
    await overviewStatRecords(statistic, now);
  /* Upcoming Meetings must not count a meeting earlier today that
     has already started (its query already starts at now). Every
     statistic then plots per-period counts: records dated inside
     each bucket, summing to the in-window count. */
  const records = future ? queried.filter((r) => r.date >= now) : queried;
  const dates = records.map((r) => r.date);
  const values = bucketize(dates, buckets);
  const total = values.reduce((a, b) => a + b, 0);
  const reconciliation = reconcileOverviewRecords(
    dates, buckets, currentTotal);
  const byGroup = new Map<string, number>();
  for (const r of records)
    byGroup.set(r.group, (byGroup.get(r.group) ?? 0) + 1);
  const groups = [...byGroup.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const series = { labels: buckets.map((b) => b.label), values, total,
    perPeriod: true };
  const breakdown = {
    title: meta.breakdownTitle,
    labels: groups.map((g) => g.name),
    values: groups.map((g) => g.count),
    total: groups.reduce((a, g) => a + g.count, 0),
  };
  return {
    timeframe: key,
    label: TIMEFRAME_META[key].label,
    subtitle: (future ? TIMEFRAME_META[key].futureSubtitle
      : TIMEFRAME_META[key].subtitle) +
      " · " + meta.detail + " in each period",
    windowLabel: future ? TIMEFRAME_META[key].futureWindow
      : TIMEFRAME_META[key].window,
    statistic,
    statisticLabel: meta.label,
    statisticDetail: meta.detail,
    statisticDetailSingular: meta.detailSingular,
    unit: meta.unit,
    /* Each period counts the records dated inside it (for Total
       Members, who joined in that period); the period values sum
       to reconciliation.inWindow. */
    perPeriod: true,
    reconciliation,
    currentTotal,
    /* Newsletter only: subscribed (the card) vs total list size. */
    newsletterTotals: newsletterTotals ?? null,
    extraNote: newsletterTotals
      ? newsletterTotals.total + " total on the email list (" +
        newsletterTotals.unsubscribed + " unsubscribed) — card counts " +
        "currently subscribed only"
      : recordExtraNote ?? null,
    series,
    breakdown,
    /* Back-compat aliases for the previous payload shape. */
    votes: statistic === "votes" ? series : null,
    petitionsByCategory: statistic === "active-petitions" ? breakdown : null,
  };
}

export async function adminChartData() {
  const buckets12 = monthBuckets(12);
  const buckets6 = monthBuckets(6);
  const since = buckets12[0].start;
  const [votes, petitions, users, petitionByStatus, projectByStatus, categories] =
    await Promise.all([
      prisma.vote.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.petition.findMany({
        select: { createdAt: true, updatedAt: true, status: true },
      }),
      prisma.user.findMany({
        where: { createdAt: { gte: since }, status: { not: "DEACTIVATED" } },
        select: { createdAt: true },
      }),
      prisma.petition.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.project.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.category.findMany({
        orderBy: { sortOrder: "asc" },
        include: { _count: { select: { petitions: true } } },
      }),
    ]);
  const petitionDates = petitions.map((p) => p.createdAt);
  const resolvedDates = petitions
    .filter((p) => ["APPROVED", "CLOSED", "REJECTED"].includes(p.status))
    .map((p) => p.updatedAt);
  const byCategory = categories
    .map((c) => ({ key: c.name, count: c._count.petitions }))
    .sort((a, b) => b.count - a.count);
  return {
    monthly: {
      votes: { labels: buckets12.map((b) => b.label), values: bucketize(votes.map((v) => v.createdAt), buckets12) },
      petitions: { labels: buckets12.map((b) => b.label), values: bucketize(petitionDates, buckets12) },
      members: { labels: buckets12.map((b) => b.label), values: bucketize(users.map((u) => u.createdAt), buckets12) },
    },
    activity6: {
      labels: buckets6.map((b) => b.label),
      created: bucketize(petitionDates, buckets6),
      resolved: bucketize(resolvedDates, buckets6),
      votes: bucketize(votes.map((v) => v.createdAt), buckets6),
      members: bucketize(users.map((u) => u.createdAt), buckets6),
    },
    doughnut: {
      "petitions-category": {
        labels: byCategory.map((c) => c.key),
        values: byCategory.map((c) => c.count),
        total: byCategory.reduce((a, c) => a + c.count, 0),
      },
      "petitions-status": grouped(
        petitionByStatus.map((r) => ({ key: r.status, count: r._count._all })),
        PETITION_LABEL,
      ),
      "projects-status": grouped(
        projectByStatus.map((r) => ({ key: r.status, count: r._count._all })),
        PROJECT_LABEL,
      ),
    },
  };
}
