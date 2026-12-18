import { prisma } from "@/lib/prisma";
import { handle, json, ApiError, searchTerm } from "@/lib/api";
import { projectOut, projectInclude } from "@/lib/serialize";

/**
 * Public project list, most recently updated first.
 *   ?q=       name/description search
 *   ?status=  filter by project status
 *   ?limit=&offset= (or ?page=&pageSize=) -> { projects, total, page, pages, limit, offset }
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const status = (url.searchParams.get("status") ?? "").trim();
  const where: Record<string, unknown> = {};
  if (status) {
    if (!["PLANNING","IN_PROGRESS","ON_TRACK","AT_RISK","BACKLOG","COMPLETED","ARCHIVED"].includes(status.toUpperCase())) throw new ApiError(400, "Invalid project status");
    where.status = status.toUpperCase();
  }
  if (q) where.OR = [{ name: { contains: searchTerm(q) } }, { description: { contains: searchTerm(q) } }];
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("pageSize");
  const rawPage = url.searchParams.get("page");
  const paged = rawLimit !== null || rawPage !== null;
  const limit = Math.min(200, Math.max(1, Math.floor(Number(rawLimit)) || 10));
  const page = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const offset =
    url.searchParams.get("offset") !== null
      ? Math.max(0, Math.floor(Number(url.searchParams.get("offset"))) || 0)
      : (page - 1) * limit;

  if (!paged) {
    const [rows, total] = await Promise.all([
      prisma.project.findMany({ where, include: projectInclude, orderBy: { updatedAt: "desc" }, take: 500 }),
      prisma.project.count({ where }),
    ]);
    return json({ projects: rows.map(projectOut), total });
  }
  const [total, rows] = await Promise.all([
    prisma.project.count({ where }),
    prisma.project.findMany({
      where,
      include: projectInclude,
      orderBy: { updatedAt: "desc" },
      skip: offset,
      take: limit,
    }),
  ]);
  return json({
    projects: rows.map(projectOut),
    total,
    page: Math.floor(offset / limit) + 1,
    pages: Math.max(1, Math.ceil(total / limit)),
    limit,
    offset,
  });
});
