import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, ApiError, enumVal, searchTerm } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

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
  await requireAdmin(req, "manage_projects");
  const { url, limit, offset } = pageParams(req);
  const q = url.searchParams.get("q")?.trim();
  const status = url.searchParams.get("status")?.trim().toUpperCase();
  const where: Record<string, unknown> = {};
  if (q) where.OR = [{ title: { contains: searchTerm(q) } }, { description: { contains: searchTerm(q) } }];
  if (status && status !== "ALL") where.status = status;
  const [items, total] = await Promise.all([
    prisma.roadmapItem.findMany({ where, orderBy: { rank: "asc" }, ...pageArgs(limit, offset) }),
    prisma.roadmapItem.count({ where }),
  ]);
  return json({ items, total, pagination: pageMeta(total, limit, offset) });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_projects");
  const body = await readBody(req);
  const title = str(body.title);
  if (!title) throw new ApiError(400, "Title is required");
  const last = await prisma.roadmapItem.findFirst({ orderBy: { rank: "desc" } });
  const item = await prisma.roadmapItem.create({
    data: {
      title, description: str(body.description) || undefined,
      status: enumVal(body.status, ["BACKLOG","PLANNED","IN_PROGRESS","COMPLETED"], "BACKLOG") as never,
      timeframe: str(body.timeframe) || undefined,
      rank: num(body.rank) ?? (last?.rank ?? 0) + 1,
      petitionId: num(body.petitionId), projectId: num(body.projectId),
      votes: num(body.votes) ?? 0,
    },
  });
  await audit(me.id, "admin.roadmap.create", `roadmap:${item.id}`, { title }, req);
  return json({ item }, 201);
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_projects");
  const body = await readBody(req);
  if (!Array.isArray(body.order)) throw new ApiError(400, "Provide {order:[ids]} to reorder");
  const ids = body.order.map(Number).filter(Number.isInteger);
  await prisma.$transaction(ids.map((id, i) =>
    prisma.roadmapItem.update({ where: { id }, data: { rank: i + 1 } })));
  await audit(me.id, "admin.roadmap.reorder", "roadmap", { order: ids }, req);
  return json({ items: await prisma.roadmapItem.findMany({ orderBy: { rank: "asc" } }) });
});
