import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";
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
  await requireAdmin(req, "manage_settings");
  const { limit, offset } = pageParams(req);
  const sessionWhere = { revokedAt: null, expiresAt: { gt: new Date() } };
  const [sessions, deactivations, audit, sessionsTotal, deactivationsTotal, auditTotal] = await Promise.all([
    prisma.loginSession.findMany({
      where: sessionWhere,
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
      orderBy: { lastSeenAt: "desc" }, ...pageArgs(limit, offset),
    }),
    prisma.deactivationRequest.findMany({
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "desc" }, ...pageArgs(limit, offset),
    }),
    prisma.auditLog.findMany({
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" }, ...pageArgs(limit, offset),
    }),
    prisma.loginSession.count({ where: sessionWhere }),
    prisma.deactivationRequest.count(),
    prisma.auditLog.count(),
  ]);
  return json({
    sessionsTotal, deactivationsTotal, auditTotal, total: auditTotal,
    pagination: {
      sessions: pageMeta(sessionsTotal, limit, offset),
      deactivations: pageMeta(deactivationsTotal, limit, offset),
      audit: pageMeta(auditTotal, limit, offset),
    },
    sessions: sessions.map((s) => ({
      id: s.id, user: s.user, userAgent: s.userAgent, ipAddress: s.ipAddress,
      createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, expiresAt: s.expiresAt,
    })),
    deactivations, audit,
  });
});
