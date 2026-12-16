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
  const [templates, broadcasts, total, unread, templatesTotal, broadcastsTotal] = await Promise.all([
    prisma.notificationTemplate.findMany({ orderBy: { id: "asc" }, ...pageArgs(limit, offset) }),
    prisma.broadcast.findMany({ orderBy: { createdAt: "desc" }, ...pageArgs(limit, offset) }),
    prisma.notification.count(),
    prisma.notification.count({ where: { readAt: null } }),
    prisma.notificationTemplate.count(),
    prisma.broadcast.count(),
  ]);
  return json({
    templates, broadcasts, templatesTotal, broadcastsTotal,
    pagination: {
      templates: pageMeta(templatesTotal, limit, offset),
      broadcasts: pageMeta(broadcastsTotal, limit, offset),
    },
    stats: { total, unread, activeTemplates: templates.filter((t) => t.enabled).length, templateCount: templates.length },
  });
});
