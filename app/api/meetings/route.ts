import { prisma } from "@/lib/prisma";
import { handle, json, searchTerm } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { meetingOut } from "@/lib/serialize";

/**
 * Meetings list, soonest first.
 *   ?date=MM-DD  only meetings starting on that month/day (date picker)
 *   ?q=          title/agenda/location search
 *   ?limit=&offset= (or ?page=&pageSize=) -> { meetings, total, page, pages, limit, offset }
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const me = await getSessionUser(req);
  const q = (url.searchParams.get("q") ?? "").trim();
  const date = (url.searchParams.get("date") ?? "").trim();
  const where: Record<string, unknown> = {};
  if (q) {
    where.OR = [
      { title: { contains: searchTerm(q) } },
      { agenda: { contains: searchTerm(q) } },
      { location: { contains: searchTerm(q) } },
    ];
  }
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("pageSize");
  const rawPage = url.searchParams.get("page");
  const paged = rawLimit !== null || rawPage !== null;
  const limit = Math.min(200, Math.max(1, Math.floor(Number(rawLimit)) || 10));
  const page = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const offset =
    url.searchParams.get("offset") !== null
      ? Math.max(0, Math.floor(Number(url.searchParams.get("offset"))) || 0)
      : (page - 1) * limit;

  // A month/day filter cannot be expressed as a plain Prisma range, so it
  // is applied to the matching rows before slicing; otherwise paging is
  // done in the database with skip/take + count.
  if (date) {
    const rows = await prisma.meeting.findMany({
      where,
      include: { rsvps: true },
      orderBy: { startsAt: "asc" }, take: 500,
    });
    const filtered = rows.filter((m) => {
      const d = new Date(m.startsAt);
      const md =
        String(d.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(d.getDate()).padStart(2, "0");
      return md === date;
    });
    const slice = paged ? filtered.slice(offset, offset + limit) : filtered;
    return json({
      meetings: slice.map((m) => meetingOut(m, me?.id, { viewerVerified: Boolean(me?.emailVerifiedAt) })),
      total: filtered.length,
      ...(paged
        ? {
            page: Math.floor(offset / limit) + 1,
            pages: Math.max(1, Math.ceil(filtered.length / limit)),
            limit,
            offset,
          }
        : {}),
    });
  }
  if (!paged) {
    const [rows, total] = await Promise.all([
      prisma.meeting.findMany({ where, include: { rsvps: true }, orderBy: { startsAt: "asc" }, take: 500 }),
      prisma.meeting.count({ where }),
    ]);
    return json({ meetings: rows.map((m) => meetingOut(m, me?.id, { viewerVerified: Boolean(me?.emailVerifiedAt) })), total });
  }
  const [total, rows] = await Promise.all([
    prisma.meeting.count({ where }),
    prisma.meeting.findMany({
      where,
      include: { rsvps: true },
      orderBy: { startsAt: "asc" },
      skip: offset,
      take: limit,
    }),
  ]);
  return json({
    meetings: rows.map((m) => meetingOut(m, me?.id, { viewerVerified: Boolean(me?.emailVerifiedAt) })),
    total,
    page: Math.floor(offset / limit) + 1,
    pages: Math.max(1, Math.ceil(total / limit)),
    limit,
    offset,
  });
});
