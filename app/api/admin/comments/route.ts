import { prisma } from "@/lib/prisma";
import { handle, json, searchTerm } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { commentOut, commentInclude } from "@/lib/serialize";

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
  await requireAdmin(req, "moderate_comments");
  const { url, limit, offset } = pageParams(req);
  const statusParam = url.searchParams.get("status");
  const q = url.searchParams.get("q")?.trim();
  const statuses = statusParam ? statusParam.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) : null;
  const where: Record<string, unknown> = {};
  if (statuses) where.status = { in: statuses };
  if (q) where.body = { contains: searchTerm(q) };
  const [rows, total] = await Promise.all([
    prisma.comment.findMany({
    where,
    include: {
      ...commentInclude,
      petition: { select: { id: true, title: true } },
      blogPost: { select: { id: true, title: true, slug: true } },
      project: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" }, ...pageArgs(limit, offset),
    }),
    prisma.comment.count({ where }),
  ]);
  return json({
    comments: rows.map((c) => ({
      ...commentOut(c),
      petition: c.petition, blogPost: c.blogPost, project: c.project,
    })),
    total, pagination: pageMeta(total, limit, offset),
  });
});
