import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { FORUM_SECTIONS } from "@/lib/forum";
import { adminForumData } from "../../route";

/** PATCH/DELETE /api/admin/forums/categories/:id — rename, re-describe,
 * move between sections, reorder, or delete (threads cascade). Public
 * forum.html reads the same rows, so changes show there immediately. */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  if (body.name !== undefined || body.title !== undefined) {
    const name = str(body.name || body.title);
    if (!name) throw new ApiError(400, "Category name is required");
    data.name = name;
  }
  if (body.description !== undefined) data.description = str(body.description) || null;
  if (body.section !== undefined) {
    const section = str(body.section);
    if (!(FORUM_SECTIONS as readonly string[]).includes(section)) {
      throw new ApiError(400, "Unknown forum section");
    }
    data.section = section;
  }
  if (body.sortOrder !== undefined) data.sortOrder = num(body.sortOrder) ?? 0;
  if (!Object.keys(data).length) throw new ApiError(400, "Nothing to update");
  const category = await prisma.forumCategory
    .update({ where: { id }, data: data as never })
    .catch(() => { throw new ApiError(404, "Forum category not found"); });
  await audit(me.id, "admin.forum_category.update", `forum-category:${id}`, data, req);
  return json({ category: { id: category.id, name: category.name }, ...(await adminForumData()) });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  const category = await prisma.forumCategory
    .delete({ where: { id } })
    .catch(() => { throw new ApiError(404, "Forum category not found"); });
  await audit(me.id, "admin.forum_category.delete", `forum-category:${id}`, { name: category.name }, req);
  return json({ deleted: id, ...(await adminForumData()) });
});
