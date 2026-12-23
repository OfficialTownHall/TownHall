import { prisma } from "@/lib/prisma";
import { handle, json, idParam, ApiError } from "@/lib/api";
import { getSessionUser, ADMIN_ROLES } from "@/lib/auth";
import { petitionOut, petitionInclude, commentOut, commentInclude } from "@/lib/serialize";

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = idParam((await ctx.params).id);
  const me = await getSessionUser(req);
  const p = await prisma.petition.findUnique({ where: { id }, include: petitionInclude });
  if (!p) throw new ApiError(404, "Petition not found");
  const privileged = me && (me.id === p.authorId || (ADMIN_ROLES as readonly string[]).includes(me.role));
  if ((p.status === "PENDING" || p.status === "REJECTED" || p.status === "FLAGGED") && !privileged) {
    throw new ApiError(404, "Petition not found");
  }
  const comments = await prisma.comment.findMany({
    where: { petitionId: id, status: "APPROVED" },
    include: commentInclude, orderBy: [{ pinned: "desc" }, { createdAt: "asc" }], take: 500,
  });
  return json({ petition: petitionOut(p, me?.id), comments: comments.map(commentOut) });
});
