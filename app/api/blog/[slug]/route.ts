import { prisma } from "@/lib/prisma";
import { handle, json, ApiError } from "@/lib/api";
import { blogOut, commentOut, commentInclude } from "@/lib/serialize";
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";

export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const numeric = /^\d+$/.test(slug) ? Number(slug) : undefined;
  const post = await prisma.blogPost.findFirst({
    where: { status: "PUBLISHED", AND: [{ OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] }], OR: [{ slug }, ...(numeric ? [{ id: numeric }] : [])] },
    include: { author: { select: { id: true, name: true, avatar: true, username: true, profileUrl: true, settings: { select: { showRealName: true } } } } },
  });
  if (!post) throw new ApiError(404, "Blog post not found");
  // View-count integrity: at most ~30 counted views/IP/hour/post;
  // reading itself is never blocked.
  const counted = checkRateLimit(
    `blog-view:${post.id}:${clientIp(req)}`, 30, 60 * 60_000).allowed;
  const updated = counted ? await prisma.blogPost.update({
    where: { id: post.id }, data: { views: { increment: 1 } },
    include: { author: { select: { id: true, name: true, avatar: true, username: true, profileUrl: true, settings: { select: { showRealName: true } } } } },
  }) : post;
  const me = await getSessionUser(req).catch(() => null);
  const comments = await prisma.comment.findMany({
    where: {
      blogPostId: post.id,
      OR: [
        { status: "APPROVED" },
        ...(me ? [{ status: "PENDING" as const, authorId: me.id }] : []),
      ],
    },
    include: commentInclude, orderBy: [{ pinned: "desc" }, { createdAt: "asc" }], take: 500,
  });
  return json({ post: blogOut(updated, true), comments: comments.map(commentOut) });
});
