import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, date, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { meetingOut } from "@/lib/serialize";
import { attemptZoomMeeting } from "@/lib/zoom-db";
import { manualZoomFrom, wantsZoom, applyZoomAttempt } from "@/lib/meeting-zoom";

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_meetings");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  for (const k of ["title", "location", "agenda", "minutes", "status"] as const) {
    if (body[k] !== undefined) data[k] = str(body[k]) || null;
  }
  if (body.startsAt !== undefined) data.startsAt = date(body.startsAt);
  if (body.endsAt !== undefined) data.endsAt = date(body.endsAt) ?? null;
  const manualZoomJoinUrl = manualZoomFrom(body);
  if (manualZoomJoinUrl !== undefined) data.manualZoomJoinUrl = manualZoomJoinUrl;
  let meeting = await prisma.meeting.update({ where: { id }, data, include: { rsvps: true } })
    .catch(() => { throw new ApiError(404, "Meeting not found"); });
  // createZoom on edit = create/retry the Zoom meeting (skipped if one
  // already exists, so edits never spawn duplicate Zoom meetings).
  let zoom = null;
  if (wantsZoom(body)) {
    if (meeting.zoomJoinUrl) {
      zoom = { status: "skipped", message: "This meeting already has a Zoom meeting — keeping the existing join link." };
    } else {
      const attempt = await attemptZoomMeeting(meeting);
      const updated = await applyZoomAttempt(meeting.id, attempt);
      if (updated) meeting = updated;
      zoom = { status: attempt.status, message: attempt.message };
    }
  }
  await audit(me.id, "admin.meeting.update", `meeting:${id}`,
    { fields: Object.keys(data), zoom: zoom?.status ?? "not-requested" }, req);
  return json({ meeting: meetingOut(meeting, me.id, { admin: true, host: true }), zoom });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_meetings");
  const id = idParam((await ctx.params).id);
  await prisma.meeting.delete({ where: { id } }).catch(() => { throw new ApiError(404, "Meeting not found"); });
  await audit(me.id, "admin.meeting.delete", `meeting:${id}`, undefined, req);
  return json({ ok: true });
});
