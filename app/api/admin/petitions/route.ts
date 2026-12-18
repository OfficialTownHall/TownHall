import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, date, ApiError, enumVal, searchTerm } from "@/lib/api";
import { requireAdmin, audit, siteSetting } from "@/lib/auth";
import { cleanWindowMinutes, DEFAULT_VOTING_WINDOW_MINUTES, VOTING_WINDOW_SETTING } from "@/lib/voting";
import { petitionOut, petitionInclude } from "@/lib/serialize";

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
  const me = await requireAdmin(req, "approve_petitions");
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const q = url.searchParams.get("q")?.trim();
  const where: Record<string, unknown> = {};
  if (status && status !== "all") where.status = status;
  if (q) where.OR = [{ title: { contains: searchTerm(q) } }, { description: { contains: searchTerm(q) } }];
  const { limit, offset } = pageParams(req);
  const [rows, total] = await Promise.all([
    prisma.petition.findMany({ where, include: petitionInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageArgs(limit, offset) }),
    prisma.petition.count({ where }),
  ]);
  return json({ petitions: rows.map((p) => petitionOut(p, me.id)), total, pagination: pageMeta(total, limit, offset) });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "approve_petitions");
  const body = await readBody(req);
  const title = str(body.title), description = str(body.description);
  if (!title || !description) throw new ApiError(400, "Title and description are required");
  let categoryId = num(body.categoryId);
  if (!categoryId && str(body.categorySlug)) {
    categoryId = (await prisma.category.findUnique({ where: { slug: str(body.categorySlug) } }))?.id;
  }
  if (!categoryId) throw new ApiError(400, "categoryId or categorySlug is required");
  const votingWindowMinutes = cleanWindowMinutes(body.votingWindowMinutes)
    ?? cleanWindowMinutes(await siteSetting(VOTING_WINDOW_SETTING))
    ?? DEFAULT_VOTING_WINDOW_MINUTES;
  const closeOverride = body.votingClosesAt ? date(body.votingClosesAt) : null;
  if (body.votingClosesAt && !closeOverride) throw new ApiError(400, "Invalid voting close time");
  const petition = await prisma.petition.create({
    data: {
      title, description, categoryId, authorId: num(body.authorId) ?? me.id,
      status: enumVal(body.status, ["PENDING","ACTIVE","APPROVED","FLAGGED","CLOSED","REJECTED"], "ACTIVE") as never,
      approvedAt: ["ACTIVE", "APPROVED"].includes((str(body.status) || "ACTIVE").toUpperCase()) ? new Date() : null,
      deadline: date(body.deadline), featured: body.featured === true,
      votingWindowMinutes, votingClosesAt: closeOverride,
    },
    include: petitionInclude,
  });
  await audit(me.id, "admin.petition.create", `petition:${petition.id}`, { title }, req);
  return json({ petition: petitionOut(petition, me.id) }, 201);
});
