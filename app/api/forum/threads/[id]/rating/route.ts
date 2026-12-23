import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, num, idParam, ApiError } from "@/lib/api";
import { requireActiveUser, assertNotMaintenance } from "@/lib/auth";
import { ratingSummary } from "@/lib/forum";

/** POST /api/forum/threads/:id/rating {value: 1-5} (auth).
 * One rating per member per thread; re-rating updates it. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "forum-rating", 240, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  const { id } = await ctx.params;
  const threadId = idParam(id);
  const body = await readBody(req);
  const value = num(body.value);
  if (!value || !Number.isInteger(value) || value < 1 || value > 5) {
    throw new ApiError(400, "Rating must be a whole number from 1 to 5");
  }
  const thread = await prisma.forumThread.findUnique({ where: { id: threadId }, select: { id: true, hidden: true, locked: true, authorId: true } });
  if (!thread || thread.hidden) throw new ApiError(404, "Thread not found");
  if (thread.locked) throw new ApiError(403, "This thread is locked by a moderator.");
  if (thread.authorId === me.id) throw new ApiError(400, "You cannot rate or mark your own thread helpful.");
  await prisma.forumThreadRating.upsert({
    where: { threadId_userId: { threadId, userId: me.id } },
    create: { threadId, userId: me.id, value },
    update: { value },
  });
  return json({ rating: await ratingSummary(threadId, me.id) });
});
