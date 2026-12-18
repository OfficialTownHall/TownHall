import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, bool, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { adminForumData } from "../../route";
import { sanitizeBlogHtml, blogHtmlToText } from "@/lib/sanitize-html";

/** PATCH/DELETE /api/admin/forums/threads/:id — edit title/body, move to
 * another category, and moderate: pinned (leads its category publicly),
 * locked (no new replies), hidden (removed from the public forum).
 * DELETE removes the thread and its replies everywhere. */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) {
    const title = str(body.title);
    if (!title) throw new ApiError(400, "Thread title is required");
    data.title = title;
  }
  if (body.body !== undefined) {
    const text = sanitizeBlogHtml(str(body.body));
    if (!blogHtmlToText(text)) throw new ApiError(400, "Thread body is required");
    data.body = text;
  }
  if (body.categoryId !== undefined) {
    const categoryId = num(body.categoryId);
    if (!categoryId || !(await prisma.forumCategory.findUnique({ where: { id: categoryId } }))) {
      throw new ApiError(400, "Unknown category");
    }
    data.categoryId = categoryId;
  }
  for (const key of ["pinned", "locked", "hidden"] as const) {
    if (body[key] !== undefined) data[key] = bool(body[key]) ?? false;
  }
  if (!Object.keys(data).length) throw new ApiError(400, "Nothing to update");
  const thread = await prisma.forumThread
    .update({ where: { id }, data: data as never })
    .catch(() => { throw new ApiError(404, "Forum thread not found"); });
  await audit(me.id, "admin.forum_thread.update", `forum-thread:${id}`, data, req);
  return json({ thread: { id: thread.id, title: thread.title }, ...(await adminForumData()) });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  const thread = await prisma.forumThread
    .delete({ where: { id } })
    .catch(() => { throw new ApiError(404, "Forum thread not found"); });
  await audit(me.id, "admin.forum_thread.delete", `forum-thread:${id}`, { title: thread.title }, req);
  return json({ deleted: id, ...(await adminForumData()) });
});
