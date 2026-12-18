import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, ApiError, enumVal, searchTerm } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { projectOut, projectInclude } from "@/lib/serialize";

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
  if (q) where.OR = [{ name: { contains: searchTerm(q) } }, { description: { contains: searchTerm(q) } }];
  if (status && status !== "ALL") where.status = status;
  const [rows, total] = await Promise.all([
    prisma.project.findMany({ where, include: projectInclude, orderBy: { updatedAt: "desc" }, ...pageArgs(limit, offset) }),
    prisma.project.count({ where }),
  ]);
  return json({ projects: rows.map(projectOut), total, pagination: pageMeta(total, limit, offset) });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_projects");
  const body = await readBody(req);
  const name = str(body.name);
  if (!name) throw new ApiError(400, "Name is required");
  const project = await prisma.project.create({
    data: {
      name, description: str(body.description) || undefined,
      status: enumVal(body.status, ["PLANNING","IN_PROGRESS","ON_TRACK","AT_RISK","BACKLOG","COMPLETED","ARCHIVED"], "PLANNING") as never,
      progress: Math.min(100, Math.max(0, num(body.progress) ?? 0)),
      ownerId: num(body.ownerId), ownerLabel: str(body.ownerLabel || body.owner) || undefined,
      sprintId: num(body.sprintId),
    },
    include: projectInclude,
  });
  await audit(me.id, "admin.project.create", `project:${project.id}`, { name }, req);
  return json({ project: projectOut(project) }, 201);
});
