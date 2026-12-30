import { prisma } from "./prisma";

/** Forums page (forum.html) helpers. Display counts are the mockup base
 * counts plus actual ForumThread rows (each thread is also a post) plus
 * ForumReply rows. Each category also exposes its latest thread id so
 * the category title can link to forum-thread.html?id=<latest>. */
export const FORUM_SECTIONS = ["announcements", "services"] as const;

/** Brian's forum-thread2.pdf thread, used as the populated thread for
 * every forum category (2026-12-13: no placeholder welcome content). */
export const STATISTICS_THREAD = {
  title: "Should Website Statistics Be Added To The Homepage?",
  body: "Adding website statistics to the homepage of a web hosting control panel is a great way to give customers immediate access to important information about their websites without requiring them to navigate through multiple sections. When customers log in, they should be able to quickly see how their websites are performing, including visitor traffic, page views, bandwidth usage, storage consumption, and other important metrics. Displaying this information directly on the homepage creates a more convenient and user-friendly experience while helping customers stay informed about their website activity.\n\nWebsite statistics also help customers make better decisions about managing and improving their websites. By providing a quick overview of traffic trends, visitor activity, and resource consumption, customers can identify potential problems, recognize growth opportunities, and determine whether they need to upgrade their hosting resources. For example, an increase in traffic could indicate growing popularity, while unusually high bandwidth or storage usage could alert customers to potential hosting limitations.\n\nUltimately, incorporating website statistics into the homepage makes the control panel more informative, transparent, and valuable. Rather than simply serving as a place to manage hosting accounts, the homepage becomes a central dashboard where customers can monitor website performance, understand their hosting usage, and make informed decisions. It also encourages customers to engage with their websites more frequently because the information they need is immediately visi-",
  baseHelpfulCount: 11,
  createdAt: new Date("2009-06-15T12:00:00Z"),
  reply: {
    authorName: "John Smith",
    body: "I think adding website statistics to the homepage is an excellent idea. When members log into their hosting control panel, they should immediately be able to see how their websites are performing without having to navigate through several different sections. Having visitor traffic, page views, bandwidth usage, and storage statistics readily available would make the control panel much more useful and convenient.\n\nIt would also give members greater insight into their website's growth and help them identify potential issues before they become problems. Website statistics are valuable information, and making them accessible directly from the homepage would improve the overall user experience. I believe the homepage should serve as a central dashboard that provides members with the most important information about their hosting accounts at a glance.",
    createdAt: new Date("2003-06-15T12:00:00Z"),
  },
};

export type ForumCategoryRow = {
  id: number; name: string; slug: string; description: string | null;
  section: string; sortOrder: number; baseThreadCount: number;
  basePostCount: number; lastPostAuthorName: string | null;
  lastPostAt: Date | null; createdAt: Date;
  _count: { threads: number };
  threads: { id: number; title: string; pinned: boolean; locked: boolean; createdAt: Date; author: { name: string; settings?: { showRealName: boolean } | null }; _count: { replies: number } }[];
};

// Public listing: hidden (moderated-away) threads never count or show;
// pinned threads lead their category, then newest first. Only approved
// replies count toward the displayed post totals.
// Cap the expanded thread list per category (2026-12-30 audit):
// the forums page renders these as plain links, and an unbounded
// include let one category return every thread ever posted.
// Counts stay exact: threadCount uses _count, postCount uses a
// separate approved-reply aggregate (see listForumCategories).
export const FORUM_CATEGORY_THREAD_CAP = 200;
const categoryInclude = {
  _count: { select: { threads: { where: { hidden: false } } } },
  threads: {
    where: { hidden: false },
    take: FORUM_CATEGORY_THREAD_CAP,
    select: { id: true, title: true, pinned: true, locked: true, createdAt: true, author: { select: { name: true, settings: { select: { showRealName: true } } } }, _count: { select: { replies: { where: { status: "APPROVED" as const } } } } },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }, { id: "desc" }] as never,
  },
};

export function forumCategoryOut(
  c: ForumCategoryRow, approvedReplyCount?: number,
) {
  const replyCount = approvedReplyCount ??
    c.threads.reduce((n, t) => n + t._count.replies, 0);
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    section: c.section,
    sortOrder: c.sortOrder,
    threadCount: c.baseThreadCount + c._count.threads,
    postCount: c.basePostCount + c._count.threads + replyCount,
    latestThreadId: c.threads.length ? c.threads[0].id : null,
    threads: c.threads.map((t) => ({ id: t.id, title: t.title })),
    latestThread: c.threads.length ? {
      id: c.threads[0].id, title: c.threads[0].title,
      authorName: c.threads[0].author.settings?.showRealName === false ? "TownHall Member" : c.threads[0].author.name,
      replies: c.threads[0]._count.replies,
      pinned: c.threads[0].pinned,
      locked: c.threads[0].locked,
      createdAt: c.threads[0].createdAt.toISOString(),
    } : null,
    lastPostAuthorName: c.threads.length ? (c.threads[0].author.settings?.showRealName === false ? "TownHall Member" : c.threads[0].author.name) : c.lastPostAuthorName,
    lastPostAt: c.lastPostAt ? c.lastPostAt.toISOString() : null,
    createdAt: c.createdAt.toISOString(),
  };
}

async function approvedReplyCount(categoryId: number): Promise<number> {
  return prisma.forumReply.count({
    where: {
      status: "APPROVED",
      thread: { categoryId, hidden: false },
    },
  }).catch(() => 0);
}

export async function listForumCategories() {
  const rows = await prisma.forumCategory.findMany({
    include: categoryInclude,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const replyCounts = await Promise.all(
    rows.map((r) => approvedReplyCount(r.id)));
  const rank = (s: string) => {
    const i = (FORUM_SECTIONS as readonly string[]).indexOf(s);
    return i === -1 ? FORUM_SECTIONS.length : i;
  };
  return rows
    .map((c, i) => ({ c, replies: replyCounts[i] }))
    .sort((a, b) => rank(a.c.section) - rank(b.c.section) ||
      a.c.sortOrder - b.c.sortOrder || a.c.id - b.c.id)
    .map(({ c, replies }) =>
      forumCategoryOut(c as ForumCategoryRow, replies));
}

export async function forumCategoryById(id: number) {
  const row = await prisma.forumCategory.findUnique({
    where: { id },
    include: categoryInclude,
  });
  return row
    ? forumCategoryOut(row as ForumCategoryRow,
        await approvedReplyCount(row.id))
    : null;
}

/** Forum thread page (forum-thread.html) detail. Replies are returned
 * flat (oldest first) with parentId; the wiring nests them. Rating and
 * helpful summaries include the signed-in member's own values. */
export async function forumThreadDetail(threadId: number, userId: number | null) {
  const thread = await prisma.forumThread.findUnique({
    where: { id: threadId },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      author: { select: { id: true, name: true, avatar: true, settings: { select: { showRealName: true } } } },
      replies: {
        where: { status: "APPROVED" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: { author: { select: { id: true, name: true, avatar: true, settings: { select: { showRealName: true } } } } },
      },
      ratings: { select: { userId: true, value: true } },
      helpfulVotes: { select: { userId: true } },
    },
  });
  if (!thread || thread.hidden) return null;
  const ratingCount = thread.ratings.length;
  const ratingAverage = ratingCount
    ? Math.round((thread.ratings.reduce((n, r) => n + r.value, 0) / ratingCount) * 10) / 10
    : null;
  const myRating = userId
    ? (thread.ratings.find((r) => r.userId === userId)?.value ?? null)
    : null;
  return {
    thread: {
      id: thread.id,
      title: thread.title,
      body: thread.body,
      categoryId: thread.categoryId,
      categoryName: thread.category.name,
      categorySlug: thread.category.slug,
      authorId: thread.authorId,
      authorName: thread.author.settings?.showRealName === false ? "TownHall Member" : thread.author.name,
      authorAvatar: thread.author.avatar ?? null,
      createdAt: thread.createdAt.toISOString(),
      pinned: thread.pinned,
      locked: thread.locked,
      commentCount: thread.replies.length,
      helpfulCount: thread.baseHelpfulCount + thread.helpfulVotes.length,
      myHelpful: userId ? thread.helpfulVotes.some((v) => v.userId === userId) : false,
      rating: { average: ratingAverage, count: ratingCount, myRating },
    },
    replies: thread.replies.map((r) => ({
      id: r.id,
      body: r.body,
      parentId: r.parentId,
      authorId: r.authorId,
      authorName: r.author ? (r.author.settings?.showRealName === false ? "TownHall Member" : r.author.name) : (r.authorName ?? "Member"),
      authorAvatar: r.author?.avatar ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function ratingSummary(threadId: number, userId: number) {
  const ratings = await prisma.forumThreadRating.findMany({
    where: { threadId },
    select: { userId: true, value: true },
  });
  return {
    average: ratings.length
      ? Math.round((ratings.reduce((n, r) => n + r.value, 0) / ratings.length) * 10) / 10
      : null,
    count: ratings.length,
    myRating: ratings.find((r) => r.userId === userId)?.value ?? null,
  };
}
