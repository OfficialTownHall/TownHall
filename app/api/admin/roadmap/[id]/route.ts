import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  for (const k of ["title", "description", "timeframe", "status"] as const) {
    if (body[k] !== undefined) data[k] = str(body[k]) || null;
  }
  for (const k of ["rank", "votes", "petitionId", "projectId"] as const) {
    if (body[k] !== undefined) data[k] = num(body[k]) ?? null;
  }
  const item = await prisma.roadmapItem.update({ where: { id }, data })
    .catch(() => { throw new ApiError(404, "Roadmap item not found"); });
  await audit(me.id, "admin.roadmap.update", `roadmap:${id}`, data, req);
  return json({ item });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const id = idParam((await ctx.params).id);
  await prisma.roadmapItem.delete({ where: { id } }).catch(() => { throw new ApiError(404, "Roadmap item not found"); });
  await audit(me.id, "admin.roadmap.delete", `roadmap:${id}`, undefined, req);
  return json({ ok: true });
});
