import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, num, idParam, ApiError } from "@/lib/api";
import { requireActiveUser, assertNotMaintenance, siteSettingOn } from "@/lib/auth";

/** POST /api/forum/threads/:id/replies {body, parentId?} (auth).
 * A reply with parentId nests under that comment; without one it is a
 * top-level comment on the thread. Moves the category's last-post info. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "forum-reply-create", 60, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  const { id } = await ctx.params;
  const threadId = idParam(id);
  const body = await readBody(req);
  const text = str(body.body);
  if (text.length > 10000) throw new ApiError(400, "Reply must be 10,000 characters or fewer");
  if (!text) throw new ApiError(400, "Please write a reply before posting.");
  const parentId = num(body.parentId);
  const thread = await prisma.forumThread.findUnique({
    where: { id: threadId },
    select: { id: true, categoryId: true, locked: true, hidden: true },
  });
  if (!thread || thread.hidden) throw new ApiError(404, "Thread not found");
  if (thread.locked) throw new ApiError(403, "This thread is locked by a moderator and takes no new replies.");
  if (parentId !== undefined) {
    const parent = await prisma.forumReply.findUnique({
      where: { id: parentId },
      select: { id: true, threadId: true, status: true },
    });
    if (!parent || parent.threadId !== threadId || parent.status !== "APPROVED") {
      throw new ApiError(400, "That comment is not part of this thread");
    }
  }
  const now = new Date();
  // Comment Moderation toggle applies to forum replies too.
  const moderated = await siteSettingOn("comment_moderation", true);
  const reply = await prisma.$transaction(async (tx) => {
    const created = await tx.forumReply.create({
      data: {
        body: text,
        threadId,
        authorId: me.id,
        parentId: parentId ?? null,
        status: moderated ? "PENDING" as const : "APPROVED" as const,
        createdAt: now,
      },
    });
    await tx.forumCategory.update({
      where: { id: thread.categoryId },
      data: { lastPostAuthorName: me.name, lastPostAt: now },
    });
    return created;
  });
  const commentCount = await prisma.forumReply.count({
    where: { threadId, status: "APPROVED" },
  });
  return json(
    {
      reply: {
        id: reply.id,
        body: reply.body,
        parentId: reply.parentId,
        authorId: me.id,
        authorName: me.name,
        createdAt: reply.createdAt.toISOString(),
      },
      commentCount,
    },
    201,
  );
});
