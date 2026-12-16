import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, date, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit, notify, siteSetting } from "@/lib/auth";
import { cleanWindowMinutes, DEFAULT_VOTING_WINDOW_MINUTES, VOTING_WINDOW_SETTING } from "@/lib/voting";
import { petitionOut, petitionInclude } from "@/lib/serialize";

const STATUSES = ["PENDING", "ACTIVE", "APPROVED", "FLAGGED", "CLOSED", "REJECTED"];

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "approve_petitions");
  const id = idParam((await ctx.params).id);
  const p = await prisma.petition.findUnique({ where: { id }, include: petitionInclude });
  if (!p) throw new ApiError(404, "Petition not found");
  return json({ petition: petitionOut(p, me.id) });
});

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "approve_petitions");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) data.title = str(body.title);
  if (body.description !== undefined) data.description = str(body.description);
  if (body.categoryId !== undefined) data.categoryId = num(body.categoryId);
  if (body.deadline !== undefined) data.deadline = date(body.deadline) ?? null;
  if (body.featured !== undefined) data.featured = body.featured === true;
  if (body.votingWindowMinutes !== undefined) {
    const minutes = cleanWindowMinutes(body.votingWindowMinutes);
    if (minutes === null) throw new ApiError(400, "Voting duration must be between 1 minute and 365 days");
    data.votingWindowMinutes = minutes;
  }
  if (body.votingClosesAt !== undefined) {
    // Explicit close time, or null/"" to clear back to the duration.
    if (body.votingClosesAt === null || body.votingClosesAt === "") data.votingClosesAt = null;
    else {
      const closes = date(body.votingClosesAt);
      if (!closes) throw new ApiError(400, "Invalid voting close time");
      data.votingClosesAt = closes;
    }
  }
  if (body.status !== undefined) {
    const status = str(body.status).toUpperCase();
    if (!STATUSES.includes(status)) throw new ApiError(400, "Invalid petition status");
    data.status = status;
  }
  const existing = await prisma.petition.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, "Petition not found");
  // Approving (or otherwise opening) a petition that was not open
  // records the opening and copies the default per-member countdown
  // duration. The countdown itself starts per user when they vote.
  const OPEN = ["ACTIVE", "APPROVED"];
  if (typeof data.status === "string" && OPEN.includes(data.status) && !OPEN.includes(existing.status)) {
    data.approvedAt = new Date();
    if (data.votingWindowMinutes === undefined) {
      data.votingWindowMinutes = cleanWindowMinutes(await siteSetting(VOTING_WINDOW_SETTING))
        ?? DEFAULT_VOTING_WINDOW_MINUTES;
    }
    if (data.votingClosesAt === undefined) data.votingClosesAt = null;
  }
  const petition = await prisma.petition.update({ where: { id }, data, include: petitionInclude });
  await audit(me.id, "admin.petition.update", `petition:${id}`, data, req);
  if (data.status && data.status !== existing.status && existing.authorId !== me.id) {
    await notify(existing.authorId, "petition_status", "Petition status updated",
      `"${existing.title}" is now ${String(data.status).toLowerCase()}.`,
      `/individual-petition-page.html?id=${id}`);
  }
  return json({ petition: petitionOut(petition, me.id) });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "approve_petitions");
  const id = idParam((await ctx.params).id);
  const existing = await prisma.petition.findUnique({ where: { id }, select: { title: true } });
  if (!existing) throw new ApiError(404, "Petition not found");
  // Delete the whole entry everywhere, no placeholder row: votes and
  // comments cascade in the schema, roadmap items are unlinked, and
  // notifications pointing at the petition are removed. The audit
  // log entry below is the only trace kept.
  await prisma.$transaction([
    prisma.roadmapItem.updateMany({ where: { petitionId: id }, data: { petitionId: null } }),
    prisma.notification.deleteMany({
      where: { link: { contains: `individual-petition-page.html?id=${id}` } },
    }),
    prisma.petition.delete({ where: { id } }),
  ]);
  await audit(me.id, "admin.petition.delete", `petition:${id}`, { title: existing.title }, req);
  return json({ ok: true, deleted: true, id });
});
