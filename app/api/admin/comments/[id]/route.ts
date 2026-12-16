import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { commentOut, commentInclude } from "@/lib/serialize";

const STATUSES = ["APPROVED", "PENDING", "FLAGGED", "REJECTED"];

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  const action = str(body.action);
  if (action === "approve") data.status = "APPROVED";
  if (action === "flag") data.status = "FLAGGED";
  if (action === "reject" || action === "remove") data.status = "REJECTED";
  if (action === "pin") data.pinned = true;
  if (action === "unpin") data.pinned = false;
  if (body.status !== undefined) {
    const status = str(body.status).toUpperCase();
    if (!STATUSES.includes(status)) throw new ApiError(400, "Invalid comment status");
    data.status = status;
  }
  if (body.pinned !== undefined) data.pinned = body.pinned === true;
  if (body.body !== undefined) data.body = str(body.body);
  const comment = await prisma.comment.update({ where: { id }, data, include: commentInclude })
    .catch(() => { throw new ApiError(404, "Comment not found"); });
  await audit(me.id, "admin.comment.update", `comment:${id}`, data, req);
  return json({ comment: commentOut(comment) });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  await prisma.comment.delete({ where: { id } }).catch(() => { throw new ApiError(404, "Comment not found"); });
  await audit(me.id, "admin.comment.delete", `comment:${id}`, undefined, req);
  return json({ ok: true });
});
