import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireActiveUser } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "rsvp", 120, 60 * 60_000, String(me.id));
  const id = idParam((await ctx.params).id);
  const status = str((await readBody(req)).status).toUpperCase() || "GOING";
  if (!["GOING", "NOT_GOING", "MAYBE"].includes(status)) throw new ApiError(400, "Invalid RSVP status");
  const meeting = await prisma.meeting.findUnique({ where: { id } });
  if (!meeting) throw new ApiError(404, "Meeting not found");
  if (meeting.status === "CANCELLED") throw new ApiError(409, "This meeting has been cancelled");
  if (meeting.status === "COMPLETED" ||
      (meeting.endsAt && meeting.endsAt.getTime() < Date.now()))
    throw new ApiError(409, "This meeting has already ended");
  await prisma.rsvp.upsert({
    where: { meetingId_userId: { meetingId: id, userId: me.id } },
    create: { meetingId: id, userId: me.id, status: status as never },
    update: { status: status as never },
  });
  const rsvpCount = await prisma.rsvp.count({ where: { meetingId: id, status: "GOING" } });
  return json({ ok: true, myRsvp: status, rsvpCount });
});
