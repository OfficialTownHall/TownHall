import { prisma } from "@/lib/prisma";
import { handle, json, ApiError } from "@/lib/api";

/**
 * Roadmap items in rank order, each with its linked petition's live vote
 * total (petitionTotal) when one is linked.
 *   ?status=IN_PROGRESS  filter by status
 *   ?limit=&offset= (or ?page=&pageSize=) -> { items, total, page, pages, limit, offset }
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const status = (url.searchParams.get("status") ?? "").trim();
  const where: Record<string, unknown> = {};
  if (status) {
    if (!["BACKLOG","PLANNED","IN_PROGRESS","COMPLETED"].includes(status.toUpperCase())) throw new ApiError(400, "Invalid roadmap status");
    where.status = status.toUpperCase();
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

  const include = {
    petition: { select: { _count: { select: { votes: true } } } },
  } as const;
  const out = (rows: Awaited<ReturnType<typeof prisma.roadmapItem.findMany>>) =>
    rows.map((item) => {
      const { petition, ...rest } = item as typeof item & {
        petition?: { _count: { votes: number } } | null;
      };
      return { ...rest, petitionTotal: petition?._count.votes ?? null };
    });

  if (!paged) {
    const [items, total] = await Promise.all([
      prisma.roadmapItem.findMany({ where, include, orderBy: [{ rank: "asc" }, { id: "asc" }], take: 500 }),
      prisma.roadmapItem.count({ where }),
    ]);
    return json({ items: out(items), total });
  }
  const [total, items] = await Promise.all([
    prisma.roadmapItem.count({ where }),
    prisma.roadmapItem.findMany({
      where,
      include,
      orderBy: [{ rank: "asc" }, { id: "asc" }],
      skip: offset,
      take: limit,
    }),
  ]);
  return json({
    items: out(items),
    total,
    page: Math.floor(offset / limit) + 1,
    pages: Math.max(1, Math.ceil(total / limit)),
    limit,
    offset,
  });
});
