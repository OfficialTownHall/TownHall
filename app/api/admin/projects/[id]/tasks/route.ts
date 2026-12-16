import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, idParam, ApiError, enumVal } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const projectId = idParam((await ctx.params).id);
  const body = await readBody(req);
  if (!str(body.title)) throw new ApiError(400, "Task title is required");
  if (!(await prisma.project.findUnique({ where: { id: projectId } }))) {
    throw new ApiError(404, "Project not found");
  }
  const task = await prisma.task.create({
    data: {
      projectId, title: str(body.title), description: str(body.description) || undefined,
      status: enumVal(body.status, ["TODO","IN_PROGRESS","IN_REVIEW","DONE"], "TODO") as never, points: num(body.points),
      assigneeId: num(body.assigneeId), sprintId: num(body.sprintId),
    },
  });
  await audit(me.id, "admin.task.create", `project:${projectId}`, { title: task.title }, req);
  return json({ task }, 201);
});

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_projects");
  const projectId = idParam((await ctx.params).id);
  const body = await readBody(req);
  const taskId = num(body.id ?? body.taskId);
  if (!taskId) throw new ApiError(400, "Task id is required");
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) data.title = str(body.title);
  if (body.status !== undefined) data.status = enumVal(body.status, ["TODO","IN_PROGRESS","IN_REVIEW","DONE"], "TODO");
  if (body.points !== undefined) data.points = num(body.points) ?? null;
  if (body.assigneeId !== undefined) data.assigneeId = num(body.assigneeId) ?? null;
  const result = await prisma.task.updateMany({ where: { id: taskId, projectId }, data });
  if (!result.count) throw new ApiError(404, "Task not found");
  await audit(me.id, "admin.task.update", `task:${taskId}`, data, req);
  return json({ task: await prisma.task.findUnique({ where: { id: taskId } }) });
});
