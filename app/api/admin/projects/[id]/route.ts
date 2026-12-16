import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, date, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { projectOut, projectInclude } from "@/lib/serialize";

/**
 * PATCH updates fields; optional tasks[] / milestones[] arrays replace the
 * project's tasks/milestones wholesale (items: {title,status?,points?,
 * assigneeId?} / {title,dueAt?,completedAt?}).
 */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, "Project not found");
  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = str(body.name);
  if (body.description !== undefined) data.description = str(body.description) || null;
  if (body.status !== undefined) data.status = str(body.status).toUpperCase();
  if (body.progress !== undefined) data.progress = Math.min(100, Math.max(0, num(body.progress) ?? 0));
  if (body.ownerId !== undefined) data.ownerId = num(body.ownerId) ?? null;
  if (body.ownerLabel !== undefined || body.owner !== undefined) data.ownerLabel = str(body.ownerLabel || body.owner) || null;
  if (body.sprintId !== undefined) data.sprintId = num(body.sprintId) ?? null;
  const action = str(body.action);
  if (action === "archive") data.status = "ARCHIVED";
  if (action === "complete") { data.status = "COMPLETED"; data.progress = 100; }

  await prisma.$transaction(async (tx) => {
    if (Object.keys(data).length) await tx.project.update({ where: { id }, data });
    if (Array.isArray(body.tasks)) {
      await tx.task.deleteMany({ where: { projectId: id } });
      for (const [i, t] of (body.tasks as Record<string, unknown>[]).entries()) {
        if (!str(t.title)) continue;
        await tx.task.create({
          data: {
            projectId: id, title: str(t.title), description: str(t.description) || undefined,
            status: (str(t.status) || "TODO") as never, points: num(t.points),
            assigneeId: num(t.assigneeId), sortOrder: i,
          },
        });
      }
    }
    if (Array.isArray(body.milestones)) {
      await tx.milestone.deleteMany({ where: { projectId: id } });
      for (const [i, m] of (body.milestones as Record<string, unknown>[]).entries()) {
        if (!str(m.title)) continue;
        await tx.milestone.create({
          data: {
            projectId: id, title: str(m.title), description: str(m.description) || undefined,
            dueAt: date(m.dueAt), completedAt: date(m.completedAt), sortOrder: i,
          },
        });
      }
    }
  });
  const project = await prisma.project.findUnique({ where: { id }, include: projectInclude });
  await audit(me.id, "admin.project.update", `project:${id}`, Object.keys(body), req);
  return json({ project: projectOut(project) });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const id = idParam((await ctx.params).id);
  await prisma.project.delete({ where: { id } }).catch(() => { throw new ApiError(404, "Project not found"); });
  await audit(me.id, "admin.project.delete", `project:${id}`, undefined, req);
  return json({ ok: true });
});
