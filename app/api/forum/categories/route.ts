import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, slugify, ApiError } from "@/lib/api";
import { requireActiveUser, assertNotMaintenance, hasPermission } from "@/lib/auth";
import { FORUM_SECTIONS, STATISTICS_THREAD, forumCategoryById } from "@/lib/forum";

/** POST /api/forum/categories {name|title, description?, section?}.
 * Only users with the moderate permission (moderate_comments in the
 * role matrix) and admins may add a category; everyone else gets 403
 * and the Add a New Category link is hidden from them on forum.html.
 * New categories land at the end of their section (default
 * "announcements", where the Add a New Category modal puts them) with
 * zero base counts and the creator as last poster, plus Brian's
 * forum-thread2.pdf thread (with John Smith's reply) so the category
 * title opens a populated thread page — never placeholder content. */
export const POST = handle(async (req: Request) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "forum-category-create", 20, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  if (!(await hasPermission(me, "moderate_comments"))) {
    throw new ApiError(403, "Only members with the moderate permission (and admins) can add a forum category");
  }
  const body = await readBody(req);
  const name = str(body.name || body.title);
  const description = str(body.description);
  const section = str(body.section) || "announcements";
  if (!name) throw new ApiError(400, "Category title is required");
  if (name.length > 191 || description.length > 1000)
    throw new ApiError(400, "Category title must be 191 characters or fewer and description 1,000 or fewer");
  if (!(FORUM_SECTIONS as readonly string[]).includes(section)) {
    throw new ApiError(400, "Unknown forum section");
  }
  // Unique slug: suffix -2, -3, ... if the name is already taken.
  const base = slugify(name);
  let slug = base;
  for (let n = 2; n < 100 && await prisma.forumCategory.findUnique({ where: { slug } }); n++) {
    slug = `${base}-${n}`.slice(0, 191);
  }
  const last = await prisma.forumCategory.findFirst({
    where: { section },
    orderBy: [{ sortOrder: "desc" }, { id: "desc" }],
  });
  const now = new Date();
  const category = await prisma.$transaction(async (tx) => {
    const created = await tx.forumCategory.create({
      data: {
        name,
        slug,
        description: description || null,
        section,
        sortOrder: (last?.sortOrder ?? -1) + 1,
        baseThreadCount: 0,
        basePostCount: 0,
        lastPostAuthorName: me.name,
        lastPostAt: now,
        createdById: me.id,
      },
    });
    // PDF thread so the category title always opens a populated
    // thread page (forum-thread.html?id=<latest>).
    const thread = await tx.forumThread.create({
      data: {
        title: STATISTICS_THREAD.title,
        body: STATISTICS_THREAD.body,
        categoryId: created.id,
        authorId: me.id,
        baseHelpfulCount: STATISTICS_THREAD.baseHelpfulCount,
        createdAt: STATISTICS_THREAD.createdAt,
      },
    });
    await tx.forumReply.create({
      data: {
        body: STATISTICS_THREAD.reply.body,
        threadId: thread.id,
        authorName: STATISTICS_THREAD.reply.authorName,
        createdAt: STATISTICS_THREAD.reply.createdAt,
      },
    });
    return created;
  });
  return json({ category: await forumCategoryById(category.id) }, 201);
});
