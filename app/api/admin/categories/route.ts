import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, slugify, ApiError, searchTerm } from "@/lib/api";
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

async function list(limit: number | null = null, offset = 0, q?: string) {
  const rows = await prisma.category.findMany({
    where: q ? { OR: [{ name: { contains: searchTerm(q) } }, { description: { contains: searchTerm(q) } }] } : undefined,
    orderBy: { sortOrder: "asc" }, include: { _count: { select: { petitions: true } } },
    ...pageArgs(limit, offset),
  });
  return rows.map((c) => ({
    id: c.id, name: c.name, slug: c.slug, description: c.description,
    sortOrder: c.sortOrder, enabled: c.enabled, petitionCount: c._count.petitions,
  }));
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  const { url, limit, offset } = pageParams(req);
  const q = url.searchParams.get("q")?.trim() || undefined;
  const where = q ? { OR: [{ name: { contains: searchTerm(q) } }, { description: { contains: searchTerm(q) } }] } : undefined;
  const [categories, total] = await Promise.all([
    list(limit, offset, q), prisma.category.count({ where }),
  ]);
  return json({ categories, total, pagination: pageMeta(total, limit, offset) });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const name = str(body.name);
  if (!name) throw new ApiError(400, "Name is required");
  const slug = str(body.slug) || slugify(name);
  if (await prisma.category.findFirst({ where: { OR: [{ name }, { slug }] } })) {
    throw new ApiError(409, "A category with that name or slug already exists");
  }
  const last = await prisma.category.findFirst({ orderBy: { sortOrder: "desc" } });
  const category = await prisma.category.create({
    data: { name, slug, description: str(body.description) || undefined, sortOrder: (last?.sortOrder ?? -1) + 1 },
  });
  await audit(me.id, "admin.category.create", `category:${category.id}`, { name }, req);
  return json({ category }, 201);
});

/** PATCH {order:[ids]} reorders; PATCH {id,...} updates one. */
export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  if (Array.isArray(body.order)) {
    const ids = body.order.map(Number).filter(Number.isInteger);
    await prisma.$transaction(ids.map((id, i) =>
      prisma.category.update({ where: { id }, data: { sortOrder: i } })));
    await audit(me.id, "admin.category.reorder", "category", { order: ids }, req);
    return json({ categories: await list() });
  }
  throw new ApiError(400, "Provide {order:[ids]} to reorder, or PATCH /api/admin/categories/:id");
});
