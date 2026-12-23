import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, bool, idParam, ApiError } from "@/lib/api";
import { requireActiveUser, assertNotMaintenance } from "@/lib/auth";

/** POST /api/forum/threads/:id/helpful {helpful?: boolean} (auth).
 * Sets the member's Helpful vote (toggles when no value is sent).
 * Display count = baseHelpfulCount (mockup) + actual votes. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "forum-helpful", 240, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  const { id } = await ctx.params;
  const threadId = idParam(id);
  const body = await readBody(req);
  const thread = await prisma.forumThread.findUnique({
    where: { id: threadId },
    select: { id: true, baseHelpfulCount: true, hidden: true, locked: true, authorId: true },
  });
  if (!thread || thread.hidden) throw new ApiError(404, "Thread not found");
  if (thread.locked) throw new ApiError(403, "This thread is locked by a moderator.");
  if (thread.authorId === me.id) throw new ApiError(400, "You cannot rate or mark your own thread helpful.");
  const existing = await prisma.forumHelpfulVote.findUnique({
    where: { threadId_userId: { threadId, userId: me.id } },
  });
  const want = bool(body.helpful) ?? !existing;
  if (want && !existing) {
    await prisma.forumHelpfulVote.create({ data: { threadId, userId: me.id } });
  } else if (!want && existing) {
    await prisma.forumHelpfulVote.delete({ where: { id: existing.id } });
  }
  const votes = await prisma.forumHelpfulVote.count({ where: { threadId } });
  return json({ helpfulCount: thread.baseHelpfulCount + votes, myHelpful: want });
});
