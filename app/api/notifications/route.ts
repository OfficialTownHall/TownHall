import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";

/**
 * The signed-in member's notifications, newest first. `unread` always
 * counts every unread notification, not just the returned page.
 *   ?limit=&offset= (or ?page=&pageSize=) -> { notifications, unread, total, page, pages, limit, offset }
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const me = await requireUser(req);
  const where = { userId: me.id };
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("pageSize");
  const rawPage = url.searchParams.get("page");
  const paged = rawLimit !== null || rawPage !== null;
  const limit = Math.min(200, Math.max(1, Math.floor(Number(rawLimit)) || 10));
  const page = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const offset =
    url.searchParams.get("offset") !== null
      ? Math.max(0, Math.floor(Number(url.searchParams.get("offset"))) || 0)
      : (page - 1) * limit;

  const [total, unread, notifications] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { ...where, readAt: null } }),
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: paged ? offset : 0,
      take: paged ? limit : 100,
    }),
  ]);
  return json({
    notifications,
    unread,
    total,
    ...(paged
      ? {
          page: Math.floor(offset / limit) + 1,
          pages: Math.max(1, Math.ceil(total / limit)),
          limit,
          offset,
        }
      : {}),
  });
});
