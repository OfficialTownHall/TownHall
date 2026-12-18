import { prisma } from "@/lib/prisma";
import { handle, json, searchTerm } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";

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
  const url = new URL(req.url);
  // ?recent=1&limit=10 — lightweight feed for the admin topbar bell:
  // any admin-panel role (ADMIN/BOARD/MODERATOR), newest first, and
  // only actor name / action / target / time. Details, IP addresses
  // and actor emails are never included in this view; the full audit
  // log below still requires manage_settings.
  if (url.searchParams.get("recent")) {
    await requireAdmin(req);
    const rawLimit = Number(url.searchParams.get("limit"));
    const take = Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(20, Math.floor(rawLimit)) : 10;
    const audit = await prisma.auditLog.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      select: {
        id: true, action: true, target: true, createdAt: true,
        user: { select: { name: true } },
      },
    });
    return json({ audit });
  }
  await requireAdmin(req, "manage_settings");
  const q = url.searchParams.get("q")?.trim();
  const action = url.searchParams.get("action")?.trim();
  const where: Record<string, unknown> = {};
  if (action) where.action = { contains: searchTerm(action) };
  if (q) where.OR = [{ action: { contains: searchTerm(q) } }, { target: { contains: searchTerm(q) } }, { details: { contains: searchTerm(q) } }];
  const { limit, offset } = pageParams(req);
  const [audit, total] = await Promise.all([
    prisma.auditLog.findMany({
      where, include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "desc" }, ...pageArgs(limit, offset),
    }),
    prisma.auditLog.count({ where }),
  ]);
  return json({ audit, total, pagination: pageMeta(total, limit, offset) });
});
