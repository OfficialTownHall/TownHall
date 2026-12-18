import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireActiveUser, assertNotMaintenance } from "@/lib/auth";
import { isVotingOpen, votingClosesAt } from "@/lib/voting";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "petition-vote", 120, 60 * 60_000, String(me.id)); // 401 unauthenticated, 403 suspended
  await assertNotMaintenance(me);
  const id = idParam((await ctx.params).id);
  const choice = str((await readBody(req)).choice).toUpperCase();
  if (choice !== "YES" && choice !== "NO") throw new ApiError(400, 'choice must be "YES" or "NO"');
  const petition = await prisma.petition.findUnique({ where: { id }, include: { category: true } });
  if (!petition) throw new ApiError(404, "Petition not found");
  if (!petition.category.enabled) throw new ApiError(409, "Voting is closed for this category");
  if (petition.status !== "ACTIVE" && petition.status !== "APPROVED") {
    throw new ApiError(409, "Voting is not open on this petition");
  }
  // Per-member countdown, enforced server-side: a first vote is
  // always allowed on an open petition and starts this member's
  // hour; changing it is allowed only inside that hour, after
  // which their vote is CLOSED and locked. Other members who have
  // not voted yet can still vote.
  const existing = await prisma.vote.findUnique({
    where: { petitionId_userId: { petitionId: id, userId: me.id } },
    select: { createdAt: true },
  });
  if (existing && !isVotingOpen(petition, existing.createdAt)) {
    throw new ApiError(409, "Voting is CLOSED for you: your countdown ended, so your vote can no longer be changed.");
  }
  const vote = await prisma.vote.upsert({
    where: { petitionId_userId: { petitionId: id, userId: me.id } },
    create: { petitionId: id, userId: me.id, choice },
    update: { choice },
    select: { createdAt: true },
  });
  const groups = await prisma.vote.groupBy({
    by: ["choice"], where: { petitionId: id }, _count: { _all: true },
  });
  const yes = groups.find((g) => g.choice === "YES")?._count._all ?? 0;
  const no = groups.find((g) => g.choice === "NO")?._count._all ?? 0;
  return json({ yes, no, total: yes + no, myVote: choice, myVoteAt: vote.createdAt, voteStatus: "COMPLETE", votingOpen: true, votingClosesAt: votingClosesAt(petition, vote.createdAt)?.toISOString() ?? null });
});
