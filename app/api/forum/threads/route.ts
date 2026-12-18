import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireActiveUser, assertNotMaintenance } from "@/lib/auth";
import { forumCategoryById } from "@/lib/forum";
import { sanitizeBlogHtml, blogHtmlToText } from "@/lib/sanitize-html";

/** POST /api/forum/threads {title, body, categorySlug|category} (auth).
 * Body is rich text from the TinyMCE Add Thread editor: allowlist-
 * sanitized server-side (plain text becomes paragraph HTML), and a
 * body with no visible text is rejected.
 * Creates the thread and moves the category's last-post info to the
 * author / now. Returns the thread plus the category with updated
 * thread/post counts. */
export const POST = handle(async (req: Request) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "forum-thread-create", 30, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  const body = await readBody(req);
  const title = str(body.title);
  const text = sanitizeBlogHtml(str(body.body));
  const categorySlug = str(body.categorySlug || body.category);
  if (title.length > 300 || text.length > 20000) throw new ApiError(400, "Thread title must be 300 characters or fewer and body 20,000 or fewer");
  if (!title || !blogHtmlToText(text)) throw new ApiError(400, "Thread title and body are required");
  if (!categorySlug) throw new ApiError(400, "Category is required");
  const category = await prisma.forumCategory.findUnique({ where: { slug: categorySlug } });
  if (!category) throw new ApiError(400, "Unknown category");
  const now = new Date();
  const thread = await prisma.$transaction(async (tx) => {
    const created = await tx.forumThread.create({
      data: { title, body: text, categoryId: category.id, authorId: me.id, createdAt: now },
    });
    await tx.forumCategory.update({
      where: { id: category.id },
      data: { lastPostAuthorName: me.name, lastPostAt: now },
    });
    return created;
  });
  return json(
    {
      thread: {
        id: thread.id,
        title: thread.title,
        body: thread.body,
        categoryId: thread.categoryId,
        categorySlug: category.slug,
        categoryName: category.name,
        authorId: thread.authorId,
        authorName: me.name,
        createdAt: thread.createdAt.toISOString(),
      },
      category: await forumCategoryById(category.id),
    },
    201,
  );
});
