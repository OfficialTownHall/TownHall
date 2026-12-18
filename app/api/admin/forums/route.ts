import { prisma } from "@/lib/prisma";
import { sanitizeBlogHtml, blogHtmlToText } from "@/lib/sanitize-html";
import { handle, json, readBody, str, num, bool, slugify, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { FORUM_SECTIONS } from "@/lib/forum";

/**
 * Admin Forums management (admin/forums.html).
 *   GET  /api/admin/forums -> { categories, threads, replies, reports, totals }
 *   POST /api/admin/forums {kind:"category", name, description?, section?}
 *   POST /api/admin/forums {kind:"thread", categoryId, title, body, pinned?, locked?}
 * Category/thread/reply update+delete live under
 * /api/admin/forums/{categories,threads,replies}/:id. Everything here is
 * the same data the public forum.html / forum-thread.html read, so admin
 * edits, pins, locks, hides and deletions reflect publicly at once.
 * Gated on the moderate_comments permission (admins always pass).
 */

export async function adminForumData() {
  const [categories, threads, replies, reports] = await Promise.all([
    prisma.forumCategory.findMany({
      orderBy: [{ section: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
      include: { _count: { select: { threads: true } } },
    }),
    prisma.forumThread.findMany({
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      include: {
        category: { select: { id: true, name: true, slug: true } },
        author: { select: { id: true, name: true, avatar: true } },
        _count: { select: { replies: true, reports: true } },
      },
    }),
    prisma.forumReply.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
      include: {
        author: { select: { id: true, name: true } },
        thread: { select: { id: true, title: true, categoryId: true } },
      },
    }),
    prisma.forumReport.findMany({
      where: { status: "OPEN" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
        reporter: { select: { name: true } },
        thread: { select: { id: true, title: true } },
        reply: { select: { id: true, thread: { select: { id: true, title: true } } } },
      },
    }),
  ]);
  return {
    categories: categories.map((c) => ({
      id: c.id, name: c.name, slug: c.slug, description: c.description,
      section: c.section, sortOrder: c.sortOrder,
      threadCount: c._count.threads,
      displayThreadCount: c.baseThreadCount + threads.filter((t) => t.categoryId === c.id && !t.hidden).length,
      lastPostAuthorName: c.lastPostAuthorName,
      lastPostAt: c.lastPostAt?.toISOString() ?? null,
    })),
    threads: threads.map((t) => ({
      id: t.id, title: t.title, body: t.body,
      categoryId: t.categoryId, categoryName: t.category.name, categorySlug: t.category.slug,
      authorId: t.authorId, authorName: t.author.name, authorAvatar: t.author.avatar,
      pinned: t.pinned, locked: t.locked, hidden: t.hidden,
      replyCount: t._count.replies, reportCount: t._count.reports,
      createdAt: t.createdAt.toISOString(),
    })),
    replies: replies.map((r) => ({
      id: r.id, body: r.body, status: r.status,
      threadId: r.threadId, threadTitle: r.thread.title, categoryId: r.thread.categoryId,
      authorId: r.authorId, authorName: r.author?.name ?? r.authorName ?? "Member",
      createdAt: r.createdAt.toISOString(),
    })),
    reports: reports.map((r) => ({
      id: r.id, reason: r.reason, status: r.status,
      reporterName: r.reporter.name,
      threadId: r.threadId ?? r.reply?.thread.id ?? null,
      threadTitle: r.thread?.title ?? r.reply?.thread.title ?? null,
      replyId: r.replyId,
      createdAt: r.createdAt.toISOString(),
    })),
    totals: {
      categories: categories.length,
      threads: threads.length,
      visibleThreads: threads.filter((t) => !t.hidden).length,
      replies: replies.length,
      openReports: reports.length,
    },
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "moderate_comments");
  return json(await adminForumData());
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "moderate_comments");
  const body = await readBody(req);
  const kind = str(body.kind) || (body.categoryId !== undefined ? "thread" : "category");
  if (kind === "category") {
    const name = str(body.name || body.title);
    if (!name) throw new ApiError(400, "Category name is required");
    const section = str(body.section) || "announcements";
    if (!(FORUM_SECTIONS as readonly string[]).includes(section)) {
      throw new ApiError(400, "Unknown forum section");
    }
    const base = slugify(name);
    let slug = base;
    for (let n = 2; await prisma.forumCategory.findUnique({ where: { slug } }); n++) {
      slug = `${base}-${n}`;
    }
    const last = await prisma.forumCategory.findFirst({
      where: { section }, orderBy: [{ sortOrder: "desc" }, { id: "desc" }],
    });
    const category = await prisma.forumCategory.create({
      data: {
        name, slug, description: str(body.description) || null, section,
        sortOrder: num(body.sortOrder) ?? (last?.sortOrder ?? -1) + 1,
        lastPostAuthorName: me.name, lastPostAt: new Date(), createdById: me.id,
      },
    });
    await audit(me.id, "admin.forum_category.create", `forum-category:${category.id}`, { name, section }, req);
    return json({ category: { id: category.id, name: category.name, slug: category.slug }, ...(await adminForumData()) }, 201);
  }
  if (kind === "thread") {
    const title = str(body.title);
    const text = sanitizeBlogHtml(str(body.body));
    const categoryId = num(body.categoryId);
    if (!title || !blogHtmlToText(text)) throw new ApiError(400, "Thread title and body are required");
    if (!categoryId) throw new ApiError(400, "Category is required");
    const category = await prisma.forumCategory.findUnique({ where: { id: categoryId } });
    if (!category) throw new ApiError(400, "Unknown category");
    const now = new Date();
    const thread = await prisma.$transaction(async (tx) => {
      const created = await tx.forumThread.create({
        data: {
          title, body: text, categoryId, authorId: me.id, createdAt: now,
          pinned: bool(body.pinned) ?? false, locked: bool(body.locked) ?? false,
          hidden: bool(body.hidden) ?? false,
        },
      });
      await tx.forumCategory.update({
        where: { id: categoryId }, data: { lastPostAuthorName: me.name, lastPostAt: now },
      });
      return created;
    });
    await audit(me.id, "admin.forum_thread.create", `forum-thread:${thread.id}`, { title, categoryId }, req);
    return json({ thread: { id: thread.id, title: thread.title }, ...(await adminForumData()) }, 201);
  }
  throw new ApiError(400, 'kind must be "category" or "thread"');
});
