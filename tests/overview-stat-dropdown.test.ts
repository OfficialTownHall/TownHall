import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  OVERVIEW_STATISTICS,
  parseOverviewStatistic,
  parseOverviewTimeframe,
} from "../lib/chart-data";

const read = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

/* The nine stat cards at the top of Admin Overview, in page order. */
const CARD_LABELS = [
  "Total Members",
  "Active Petitions",
  "Votes Cast",
  "Open Projects",
  "Blog Posts",
  "Upcoming Meetings",
  "Comments in Review",
  "Notifications Sent",
  "Deactivation Requests",
];

test("statistic list matches the nine Overview stat cards in order", () => {
  assert.deepEqual(
    OVERVIEW_STATISTICS.map((s) => s.label),
    CARD_LABELS,
  );
  for (const s of OVERVIEW_STATISTICS) {
    assert.ok(s.detail.length > 0, s.key);
    assert.ok(s.breakdownTitle.startsWith(s.label), s.key);
  }
});

test("statistic/timeframe parsing defaults to Votes Cast + Month", () => {
  assert.equal(parseOverviewStatistic(null), "votes");
  assert.equal(parseOverviewStatistic("nonsense"), "votes");
  assert.equal(parseOverviewStatistic("upcoming-meetings"),
    "upcoming-meetings");
  assert.equal(parseOverviewTimeframe(null), "month");
  assert.equal(parseOverviewTimeframe("pastyear"), "pastyear");
});

test("Overview template: Statistic dropdown above the graph title", () => {
  const html = read("templates/admin/index.html");
  const selectAt = html.indexOf('id="chart-statistic"');
  const titleAt = html.indexOf('id="chart-votes-title"');
  assert.ok(selectAt > 0 && titleAt > selectAt,
    "dropdown sits above the graph title");
  assert.match(html, />Statistic\s*<select id="chart-statistic"/);
  const options = [...html.matchAll(
    /<option value="([a-z-]+)"( selected)?>([^<]+)<\/option>/g)]
    .filter((m) => OVERVIEW_STATISTICS.some((s) => s.key === m[1]));
  assert.deepEqual(options.map((m) => m[3]), CARD_LABELS);
  assert.deepEqual(
    options.filter((m) => m[2]).map((m) => m[1]), ["votes"]);
  /* Timeframe default stays Month. */
  assert.match(html, /<option value="month" selected>Month<\/option>/);
});

test("wiring + API carry statistic through chart, XLS and print", () => {
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /getElementById\("chart-statistic"\)/);
  assert.match(wiring, /"&statistic=" \+ encodeURIComponent\(stat\)/);
  assert.match(wiring, /townhall-overview-" \+/);
  assert.match(wiring, /slug\(tf\.statistic/);
  const route = read("app/api/admin/overview/route.ts");
  assert.match(route, /parseOverviewStatistic\(params\.get\("statistic"\)\)/);
  assert.match(route, /overviewTimeframeChartData\(timeframe, statistic\)/);
  const chartData = read("lib/chart-data.ts");
  /* Every statistic queries its own records; upcoming is forward. */
  for (const model of ["user", "petition", "vote", "project", "blogPost",
    "meeting", "comment", "notification", "deactivationRequest"]) {
    assert.match(chartData, new RegExp(`prisma\\.${model}\\.findMany`), model);
  }
  assert.match(chartData, /future = statistic === "upcoming-meetings"/);
});

/* ---- Graph data correctness (Brian 2026-12-18: "the graphical
   data is not showing properly in the graph on the overview page").
   Root causes: rolling 24-hour buckets labelled today's records
   with yesterday's date and ended the Month axis yesterday;
   fractional y-axis ticks for whole-record counts; seeded
   projects/comments/notifications/deactivation/members carried
   no usable in-window dates (install-time stamp / 2024-25 joins),
   so most statistics plotted as one spike or nothing. ---- */
import {
  bucketizeOverviewRecords,
  overviewTimeframeBuckets,
} from "../lib/chart-data";

test("Week/Month buckets are calendar days ending today", () => {
  const now = new Date(2026, 11, 18, 12, 5); // Fri Dec 18 2026
  const month = overviewTimeframeBuckets("month", now);
  assert.equal(month.length, 30);
  assert.equal(month[0].label, "Nov 19");
  assert.equal(month[29].label, "Dec 18");
  /* A record this morning plots under today, not yesterday. */
  const values = bucketizeOverviewRecords(
    [new Date(2026, 11, 18, 9, 0), new Date(2026, 11, 2, 12, 0)],
    month,
  );
  assert.equal(values[29], 1);
  assert.equal(values[month.findIndex((b) => b.label === "Dec 2")], 1);
  const week = overviewTimeframeBuckets("week", now);
  assert.equal(week.length, 7);
  assert.match(week[6].label, /Dec 18/);
  assert.match(week[0].label, /Dec 12/);
  /* Upcoming Meetings runs forward from today. */
  const future = overviewTimeframeBuckets("month", now, true);
  assert.equal(future[0].label, "Dec 18");
  assert.equal(future[29].label, "Jan 16");
});

test("Hour/Day buckets are clock-aligned, current bucket last", () => {
  const now = new Date(2026, 11, 18, 12, 7);
  const hour = overviewTimeframeBuckets("hour", now);
  assert.equal(hour.length, 12);
  assert.equal(hour[11].start.getHours(), 12);
  assert.equal(hour[11].start.getMinutes(), 5);
  assert.equal(hour[0].start.getMinutes(), 10);
  const day = overviewTimeframeBuckets("day", now);
  assert.equal(day.length, 24);
  assert.equal(day[23].start.getHours(), 12);
  assert.equal(day[23].start.getMinutes(), 0);
  const six = overviewTimeframeBuckets("last6months", now);
  assert.deepEqual(six.map((b) => b.label),
    ["Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026"]);
  const year = overviewTimeframeBuckets("pastyear", now);
  assert.equal(year[0].label, "Jan 2026");
  assert.equal(year[11].label, "Dec 2026");
});

test("chart axis is whole-record counts, never fractional", () => {
  const adminJs = read("public/admin/js/admin.js");
  assert.match(adminJs, /precision: 0, maxTicksLimit: 6/);
  assert.match(adminJs, /suggestedMax = maxValue <= 1 \? 2/);
  const adminCss = read("public/admin/css/admin.css");
  assert.match(adminCss, /#chart-votes-empty, #chart-petitions-empty/);
});

test("seed gives every statistic usable in-window record dates", () => {
  const seed = read("prisma/seed.ts");
  /* Date-only values at noon UTC (not previous evening in the US). */
  assert.match(seed, /T12:00:00Z/);
  assert.match(seed, /projectCreatedAt/);
  assert.match(seed, /commentCreatedAt/);
  /* Members joined across 2026, latest inside the Month window. */
  const joined = [...seed.matchAll(/joined: "([\d-]+)"/g)].map((m) => m[1]);
  assert.equal(joined.length, 10);
  assert.ok(joined.every((j) => j.startsWith("2026-")), joined.join());
  assert.ok(joined.some((j) => j >= "2026-11-19"), joined.join());
  /* Notifications/deactivation are dated, not install-time stamps. */
  assert.match(seed, /type: "meeting"[^}]*createdAt: d\("2026-12-17"\)/);
  assert.match(seed, /status: "PENDING", createdAt: d\("2026-12-15"\)/);
  /* Votes stay unseeded: petitions start at 0 (Brian's rule), so
     Votes Cast honestly shows the empty state until members vote. */
  assert.match(seed, /No seeded votes/);
});

test('"?" tooltip buttons are a smaller 16px circle, 28px tap area', () => {
  for (const css of ["public/css/tailwind.css", "public/admin/css/admin.css"]) {
    const text = read(css);
    assert.match(text, /width: 1rem; height: 1rem|width: 1rem;\s*\n\s*height: 1rem/, css);
    assert.match(text, /font-size: 0\.875rem/, css);
    assert.match(text, /inset: -6px/, css);
    assert.doesNotMatch(text, /\.tip-btn \{[^}]*1\.25rem/, css);
  }
});

/* ---- Per-period semantics (Brian 2026-12-18: "the graph is
   showing incorrect data. Under total members it shows 10
   members every month instead of a total of 10 members and which
   month those members joined. This is a bug"). Every statistic
   counts the records dated inside each bucket; period values sum
   to the in-window count, and before/after/undated records
   reconcile that sum to the stat-card total. ---- */
import { reconcileOverviewRecords } from "../lib/chart-data";

test("fresh-seed Total Members + Past Year: joined per month, sum 10", () => {
  const seed = read("prisma/seed.ts");
  const joined = [...seed.matchAll(/joined: "([\d-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(joined, [
    "2026-01-15", "2026-02-10", "2026-03-05", "2026-04-20",
    "2026-05-12", "2026-06-18", "2026-08-02", "2026-09-22",
    "2026-11-09", "2026-12-10",
  ]);
  const now = new Date(2026, 11, 18, 12, 5);
  const buckets = overviewTimeframeBuckets("pastyear", now);
  const dates = joined.map((d) => new Date(d + "T12:00:00"));
  const values = bucketizeOverviewRecords(dates, buckets);
  assert.deepEqual(values, [1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1]);
  assert.equal(values.reduce((a, b) => a + b, 0), 10);
  assert.deepEqual(reconcileOverviewRecords(dates, buckets, 10), {
    inWindow: 10, beforeWindow: 0, afterWindow: 0, undated: 0,
    currentTotal: 10,
  });
});

test("members who joined before the window plot zero, reconciled", () => {
  const now = new Date(2026, 11, 18, 12, 5);
  /* Ten members who joined 2024-01..2025-07 (an existing database
     graphs its real join dates; no migration rewrites them). */
  const joined = [
    "2024-01-15", "2024-03-02", "2024-06-20", "2024-09-11",
    "2024-11-30", "2025-01-19", "2025-02-14", "2025-04-08",
    "2025-06-25", "2025-07-31",
  ].map((d) => new Date(d + "T12:00:00"));
  for (const tf of ["hour", "day", "week", "month",
    "last6months", "pastyear"] as const) {
    const buckets = overviewTimeframeBuckets(tf, now);
    const values = bucketizeOverviewRecords(joined, buckets);
    assert.ok(values.every((v) => v === 0), tf + " no joins in window");
    const rec = reconcileOverviewRecords(joined, buckets, 10);
    assert.equal(rec.inWindow, 0, tf);
    assert.equal(rec.beforeWindow, 10, tf);
    assert.equal(rec.inWindow + rec.beforeWindow + rec.afterWindow +
      rec.undated, rec.currentTotal, tf + " reconciles to card");
  }
});

test("another statistic: per-period counts + before/after/undated", () => {
  const now = new Date(2026, 11, 18, 12, 5);
  /* e.g. notifications: 3 in 2025, 1 in Mar 2026, 2 in Dec 2026,
     1 dated after the window, 1 with no date shown (card = 8). */
  const dates: Array<Date | null> = ["2025-05-01", "2025-08-01",
    "2025-12-01", "2026-03-10", "2026-12-02", "2026-12-17",
    "2027-02-01"].map((d) => new Date(d + "T12:00:00"));
  dates.push(null);
  const year = overviewTimeframeBuckets("pastyear", now);
  const dated = dates.filter((d): d is Date => d !== null);
  const values = bucketizeOverviewRecords(dated, year);
  assert.deepEqual(values, [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
  assert.equal(values.reduce((a, b) => a + b, 0), 3, "sum = in-window");
  assert.deepEqual(reconcileOverviewRecords(dates, year, 8), {
    inWindow: 3, beforeWindow: 3, afterWindow: 1, undated: 1,
    currentTotal: 8,
  });
  /* Empty only in-window; reconciliation still reaches the card. */
  assert.ok(bucketizeOverviewRecords([], year).every((v) => v === 0));
});

test("upcoming meetings stay per-future-bucket counts", () => {
  const now = new Date(2026, 11, 18, 12, 5);
  const buckets = overviewTimeframeBuckets("month", now, true);
  const dates = [new Date(2026, 11, 20, 10, 0),
    new Date(2026, 11, 20, 15, 0), new Date(2027, 0, 5, 10, 0),
    new Date(2027, 3, 1, 10, 0)];
  const values = bucketizeOverviewRecords(dates, buckets);
  assert.equal(values[2], 2);
  assert.equal(values.reduce((a, b) => a + b, 0), 3);
  assert.equal(values[values.length - 1], 0, "per-period, not running");
  assert.deepEqual(reconcileOverviewRecords(dates, buckets, 4), {
    inWindow: 3, beforeWindow: 0, afterWindow: 1, undated: 0,
    currentTotal: 4,
  });
});

test("every statistic detail is a per-period count label", () => {
  const details = Object.fromEntries(
    OVERVIEW_STATISTICS.map((s) => [s.key, s.detail]));
  assert.deepEqual(details, {
    "members": "members joined",
    "active-petitions": "currently active petitions created",
    "votes": "votes cast",
    "open-projects": "currently open projects created",
    "blog-posts": "blog posts published",
    "upcoming-meetings": "meetings scheduled",
    "comments-in-review": "comments in review created",
    "notifications-sent": "notifications sent",
    "deactivation-requests": "pending deactivation requests received",
  });
});

test("API + wiring + docs carry per-period meaning and reconciliation", () => {
  const chartData = read("lib/chart-data.ts");
  /* All records behind the card are queried (no window date
     filter), bucketized per period, and reconciled. */
  assert.doesNotMatch(chartData, /const range =/);
  assert.match(chartData, /const values = bucketize\(dates, buckets\)/);
  assert.match(chartData,
    /const total = values\.reduce\(\(a, b\) => a \+ b, 0\)/);
  assert.match(chartData, /perPeriod: true/);
  assert.match(chartData, /reconcileOverviewRecords\(/);
  assert.match(chartData, /meta\.detail \+ " in each period"/);
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /per-period counts: /);
  assert.match(wiring, /in the selected timeframe/);
  assert.match(wiring, /before this timeframe/);
  assert.match(wiring, /after this timeframe/);
  assert.match(wiring, /with no date shown/);
  assert.match(wiring,
    /outside the selected timeframe or /);
  assert.match(wiring,
    /Total in selected timeframe \(sum of periods\)/);
  assert.match(wiring, /Reconciled total \(stat card total\)/);
  assert.match(wiring, /series\.total,\n\s+"Total in selected timeframe/);
  const docs = read("templates/admin/documentation.html");
  assert.match(docs, /how many members joined in that month/);
  assert.match(docs, /in-timeframe \+ before \+ after \+ no date shown/);
  for (const rel of ["lib/chart-data.ts", "public/js/admin-wiring.js",
    "templates/admin/index.html", "templates/admin/documentation.html",
    "docs/USER-GUIDE.md", "docs/USER-GUIDE.html"]) {
    const text = read(rel).toLowerCase();
    assert.ok(!text.includes("cumula" + "tive"), rel);
    assert.ok(!text.includes("period " + "end"), rel);
    assert.ok(!text.includes("do not " + "sum"), rel);
    assert.ok(!text.includes("not " + "summed"), rel);
  }
});
