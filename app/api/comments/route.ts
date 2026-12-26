import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, num, ApiError } from "@/lib/api";
import { getSessionUser, requireActiveUser, notify, siteSettingOn, assertNotMaintenance, ADMIN_ROLES } from "@/lib/auth";
import { commentOut, commentInclude } from "@/lib/serialize";

/**
 * Approved comments for one petition / blog post / project (plus the
 * signed-in author's own pending comments), pinned first
 * then oldest first (the order the detail pages render).
 *   ?petitionId= | ?blogPostId= | ?projectId=
 *   ?limit=&offset= (or ?page=&pageSize=) -> { comments, total, page, pages, limit, offset }
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const petitionId = num(url.searchParams.get("petitionId") ?? undefined);
  const blogPostId = num(url.searchParams.get("blogPostId") ?? undefined);
  const projectId = num(url.searchParams.get("projectId") ?? undefined);
  if (!petitionId && !blogPostId && !projectId) {
    throw new ApiError(400, "petitionId, blogPostId or projectId is required");
  }
  /* Approved comments for everyone, plus the signed-in author's own
     PENDING comments (comment moderation) so a just-posted comment
     shows below the composer for its author instead of vanishing
     until approval. Other members never see pending comments. */
  const me = await getSessionUser(req).catch(() => null);
  const isAdmin = !!(me && (ADMIN_ROLES as readonly string[]).includes(me.role));
  // Hidden targets stay hidden: comments on pending/rejected/flagged
  // petitions or draft/scheduled/future blog posts are not readable
  // by id (mirrors the POST visibility checks).
  if (petitionId) {
    const p = await prisma.petition.findUnique({ where: { id: petitionId } });
    if (!p || (!isAdmin && me?.id !== p.authorId &&
        !["ACTIVE", "APPROVED", "CLOSED"].includes(p.status)))
      throw new ApiError(404, "Petition not found");
  } else if (blogPostId) {
    const p = await prisma.blogPost.findUnique({ where: { id: blogPostId } });
    if (!p || (!isAdmin && me?.id !== p.authorId &&
        (p.status !== "PUBLISHED" ||
          (p.publishedAt && p.publishedAt.getTime() > Date.now()))))
      throw new ApiError(404, "Blog post not found");
  }
  const where = {
    OR: [
      { status: "APPROVED" as const },
      ...(me ? [{ status: "PENDING" as const, authorId: me.id }] : []),
    ],
    ...(petitionId ? { petitionId } : {}),
    ...(blogPostId ? { blogPostId } : {}),
    ...(projectId ? { projectId } : {}),
  };
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("pageSize");
  const rawPage = url.searchParams.get("page");
  const paged = rawLimit !== null || rawPage !== null;
  const limit = Math.min(200, Math.max(1, Math.floor(Number(rawLimit)) || 10));
  const page = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const offset =
    url.searchParams.get("offset") !== null
      ? Math.max(0, Math.floor(Number(url.searchParams.get("offset"))) || 0)
      : (page - 1) * limit;
  const [total, comments] = await Promise.all([
    prisma.comment.count({ where }),
    prisma.comment.findMany({
      where,
      include: commentInclude,
      orderBy: [{ pinned: "desc" }, { createdAt: "asc" }, { id: "asc" }],
      skip: paged ? offset : 0, take: paged ? limit : 200,
    }),
  ]);
  return json({
    comments: comments.map(commentOut),
    total,
    ...(paged
      ? {
          page: Math.floor(offset / limit) + 1,
          pages: Math.max(1, Math.ceil(total / limit)),
          limit,
          offset,
        }
      : {}),
  });
});

export const POST = handle(async (req: Request) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "comment-create", 60, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  const body = await readBody(req);
  const text = str(body.body);
  if (!text) throw new ApiError(400, "Comment body is required");
  if (text.length > 10000) throw new ApiError(400, "Comment must be 10,000 characters or fewer");
  const petitionId = num(body.petitionId), blogPostId = num(body.blogPostId), projectId = num(body.projectId);
  if (!petitionId && !blogPostId && !projectId) {
    throw new ApiError(400, "petitionId, blogPostId or projectId is required");
  }
  if ([petitionId, blogPostId, projectId].filter(Boolean).length > 1) {
    throw new ApiError(400, "Comment on one petition, blog post or project at a time");
  }
  const isAdmin = (ADMIN_ROLES as readonly string[]).includes(me.role);
  let notifyUserId: number | undefined; let link: string | undefined;
  if (petitionId) {
    const p = await prisma.petition.findUnique({ where: { id: petitionId } });
    if (!p || (!isAdmin && me.id !== p.authorId && !["ACTIVE", "APPROVED"].includes(p.status))) throw new ApiError(404, "Petition not found");
    notifyUserId = p.authorId; link = `/individual-petition-page.html?id=${petitionId}`;
  } else if (blogPostId) {
    const p = await prisma.blogPost.findUnique({ where: { id: blogPostId } });
    if (!p || (!isAdmin && me.id !== p.authorId && (p.status !== "PUBLISHED" || (p.publishedAt && p.publishedAt > new Date())))) throw new ApiError(404, "Blog post not found");
    notifyUserId = p.authorId; link = `/blog-post.html?slug=${p.slug}`;
  } else if (projectId) {
    const p = await prisma.project.findUnique({ where: { id: projectId } });
    if (!p) throw new ApiError(404, "Project not found");
    notifyUserId = p.ownerId ?? undefined; link = `/project-management-individual-page.html?id=${projectId}`;
  }
  // Comment Moderation toggle (admin/settings.html): hold new comments
  // for review (PENDING, hidden publicly) while it is on.
  const parentId = num(body.parentId);
  if (parentId !== undefined) {
    const parent = await prisma.comment.findUnique({ where: { id: parentId } });
    if (!parent || parent.status !== "APPROVED" ||
        parent.petitionId !== (petitionId ?? null) ||
        parent.blogPostId !== (blogPostId ?? null) ||
        parent.projectId !== (projectId ?? null)) {
      throw new ApiError(400, "That comment is not part of this discussion");
    }
  }
  const moderated = await siteSettingOn("comment_moderation", true);
  const comment = await prisma.comment.create({
    data: { body: text, authorId: me.id, petitionId, blogPostId, projectId, parentId: parentId ?? null, status: moderated ? "PENDING" : "APPROVED" },
    include: commentInclude,
  });
  if (notifyUserId && notifyUserId !== me.id && comment.status === "APPROVED") {
    await notify(notifyUserId, "comment", "New comment", text.slice(0, 140), link);
  }
  return json({ comment: commentOut(comment) }, 201);
});
