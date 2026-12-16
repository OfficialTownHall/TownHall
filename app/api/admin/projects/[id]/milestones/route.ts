import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, date, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const projectId = idParam((await ctx.params).id);
  const body = await readBody(req);
  if (!str(body.title)) throw new ApiError(400, "Milestone title is required");
  if (!(await prisma.project.findUnique({ where: { id: projectId } }))) {
    throw new ApiError(404, "Project not found");
  }
  const milestone = await prisma.milestone.create({
    data: {
      projectId, title: str(body.title), description: str(body.description) || undefined,
      dueAt: date(body.dueAt), completedAt: date(body.completedAt),
    },
  });
  await audit(me.id, "admin.milestone.create", `project:${projectId}`, { title: milestone.title }, req);
  return json({ milestone }, 201);
});

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const projectId = idParam((await ctx.params).id);
  const body = await readBody(req);
  const milestoneId = num(body.id ?? body.milestoneId);
  if (!milestoneId) throw new ApiError(400, "Milestone id is required");
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) data.title = str(body.title);
  if (body.dueAt !== undefined) data.dueAt = date(body.dueAt) ?? null;
  if (body.completedAt !== undefined) data.completedAt = date(body.completedAt) ?? null;
  if (body.completed === true) data.completedAt = new Date();
  const result = await prisma.milestone.updateMany({ where: { id: milestoneId, projectId }, data });
  if (!result.count) throw new ApiError(404, "Milestone not found");
  await audit(me.id, "admin.milestone.update", `milestone:${milestoneId}`, Object.keys(data), req);
  return json({ milestone: await prisma.milestone.findUnique({ where: { id: milestoneId } }) });
});
