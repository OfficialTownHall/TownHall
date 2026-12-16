import { prisma } from "@/lib/prisma";
import { handle, json, ApiError } from "@/lib/api";
import { blogOut, commentOut, commentInclude } from "@/lib/serialize";
import { getSessionUser } from "@/lib/auth";

export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const numeric = /^\d+$/.test(slug) ? Number(slug) : undefined;
  const post = await prisma.blogPost.findFirst({
    where: { status: "PUBLISHED", OR: [{ slug }, ...(numeric ? [{ id: numeric }] : [])] },
    include: { author: { select: { id: true, name: true, avatar: true } } },
  });
  if (!post) throw new ApiError(404, "Blog post not found");
  const updated = await prisma.blogPost.update({
    where: { id: post.id }, data: { views: { increment: 1 } },
    include: { author: { select: { id: true, name: true, avatar: true } } },
  });
  const me = await getSessionUser(req).catch(() => null);
  const comments = await prisma.comment.findMany({
    where: {
      blogPostId: post.id,
      OR: [
        { status: "APPROVED" },
        ...(me ? [{ status: "PENDING" as const, authorId: me.id }] : []),
      ],
    },
    include: commentInclude, orderBy: [{ pinned: "desc" }, { createdAt: "asc" }],
  });
  return json({ post: blogOut(updated, true), comments: comments.map(commentOut) });
});
