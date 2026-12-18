import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, date, ApiError, enumVal, searchTerm } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { meetingOut } from "@/lib/serialize";
import { attemptZoomMeeting } from "@/lib/zoom-db";
import { manualZoomFrom, wantsZoom, applyZoomAttempt } from "@/lib/meeting-zoom";

/** ?limit=&offset= (aliases perPage/pageSize, or ?page= with limit). No limit = all rows. */
function pageParams(req: Request) {
  const url = new URL(req.url);
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("perPage") ?? url.searchParams.get("pageSize");
  const limitNum = rawLimit === null ? null : Number(rawLimit);
  const limit = limitNum !== null && Number.isFinite(limitNum)
    ? Math.min(500, Math.max(1, Math.floor(limitNum))) : null;
  const rawOffset = url.searchParams.get("offset");
  const rawPage = url.searchParams.get("page");
  let offset = rawOffset !== null && Number.isFinite(Number(rawOffset))
    ? Math.max(0, Math.floor(Number(rawOffset))) : 0;
  if (rawOffset === null && rawPage !== null && limit && Number.isFinite(Number(rawPage)))
    offset = Math.max(0, Math.floor(Number(rawPage)) - 1) * limit;
  return { url, limit, offset };
}
function pageArgs(limit: number | null, offset: number) {
  return { skip: offset, take: limit ?? 500 };
}
function pageMeta(total: number, limit: number | null, offset: number) {
  return {
    total, limit: limit ?? total, offset,
    page: limit ? Math.floor(offset / limit) + 1 : 1,
    totalPages: limit ? Math.max(1, Math.ceil(total / limit)) : 1,
  };
}

export const GET = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_meetings");
  const { url, limit, offset } = pageParams(req);
  const q = url.searchParams.get("q")?.trim();
  const status = url.searchParams.get("status")?.trim().toUpperCase();
  const where: Record<string, unknown> = {};
  if (q) where.OR = [{ title: { contains: searchTerm(q) } }, { location: { contains: searchTerm(q) } }];
  if (status && status !== "ALL") where.status = status;
  const [rows, total] = await Promise.all([
    prisma.meeting.findMany({ where, include: { rsvps: true }, orderBy: { startsAt: "desc" }, ...pageArgs(limit, offset) }),
    prisma.meeting.count({ where }),
  ]);
  return json({ meetings: rows.map((m) => meetingOut(m, me.id, { admin: true, host: true })), total, pagination: pageMeta(total, limit, offset) });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_meetings");
  const body = await readBody(req);
  const title = str(body.title);
  const startsAt = date(body.startsAt);
  if (!title || !startsAt) throw new ApiError(400, "Title and startsAt are required");
  const manualZoomJoinUrl = manualZoomFrom(body);
  let meeting = await prisma.meeting.create({
    data: {
      title, startsAt, endsAt: date(body.endsAt),
      location: str(body.location) || undefined,
      agenda: str(body.agenda) || undefined, minutes: str(body.minutes) || undefined,
      status: enumVal(body.status, ["SCHEDULED","COMPLETED","CANCELLED"], "SCHEDULED") as never,
      manualZoomJoinUrl: manualZoomJoinUrl ?? undefined,
    },
    include: { rsvps: true },
  });
  // Optional Zoom creation: the TownHall meeting is saved either way; the
  // response carries a clear zoom notice (created / skipped / failed).
  let zoom = null;
  if (wantsZoom(body)) {
    const attempt = await attemptZoomMeeting(meeting);
    const updated = await applyZoomAttempt(meeting.id, attempt);
    if (updated) meeting = updated;
    zoom = { status: attempt.status, message: attempt.message };
  }
  await audit(me.id, "admin.meeting.create", `meeting:${meeting.id}`,
    { title, zoom: zoom?.status ?? "not-requested" }, req);
  return json({ meeting: meetingOut(meeting, me.id, { admin: true, host: true }), zoom }, 201);
});
