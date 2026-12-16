import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { adminForumData } from "../../route";

const STATUSES = ["APPROVED", "PENDING", "FLAGGED", "REJECTED"];

/** PATCH/DELETE /api/admin/forums/replies/:id — moderate a forum reply.
 * Only APPROVED replies show on the public thread page, so PENDING /
 * FLAGGED / REJECTED all hide it there; DELETE removes it outright. */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  if (body.status !== undefined) {
    const status = str(body.status).toUpperCase();
    if (!STATUSES.includes(status)) throw new ApiError(400, "Invalid reply status");
    data.status = status;
  }
  if (body.body !== undefined) {
    const text = str(body.body);
    if (!text) throw new ApiError(400, "Reply body is required");
    data.body = text;
  }
  if (!Object.keys(data).length) throw new ApiError(400, "Nothing to update");
  const reply = await prisma.forumReply
    .update({ where: { id }, data: data as never })
    .catch(() => { throw new ApiError(404, "Forum reply not found"); });
  await audit(me.id, "admin.forum_reply.update", `forum-reply:${id}`, data, req);
  return json({ reply: { id: reply.id, status: reply.status }, ...(await adminForumData()) });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  await prisma.forumReply
    .delete({ where: { id } })
    .catch(() => { throw new ApiError(404, "Forum reply not found"); });
  await audit(me.id, "admin.forum_reply.delete", `forum-reply:${id}`, {}, req);
  return json({ deleted: id, ...(await adminForumData()) });
});
