import { prisma } from "@/lib/prisma";
import { handle, json, idParam, ApiError } from "@/lib/api";
import { projectOut, projectInclude, commentOut, commentInclude } from "@/lib/serialize";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = idParam((await ctx.params).id);
  const project = await prisma.project.findUnique({ where: { id }, include: projectInclude });
  if (!project) throw new ApiError(404, "Project not found");
  const comments = await prisma.comment.findMany({
    where: { projectId: id, status: "APPROVED" },
    include: commentInclude, orderBy: [{ pinned: "desc" }, { createdAt: "asc" }], take: 500,
  });
  return json({ project: projectOut(project), comments: comments.map(commentOut) });
});
