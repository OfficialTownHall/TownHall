import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, date, ApiError, enumVal } from "@/lib/api";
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

/**
 * PMS collection. POST {type:"sprint"|"backlog"|"release", ...fields}
 * PATCH {type, id, ...fields}; DELETE {type, id} (JSON body).
 */
type Kind = "sprint" | "backlog" | "release";
function kind(v: unknown): Kind {
  const t = str(v).toLowerCase();
  if (t === "sprint" || t === "sprints") return "sprint";
  if (t === "backlog" || t === "backlogitem") return "backlog";
  if (t === "release" || t === "releases") return "release";
  throw new ApiError(400, 'type must be "sprint", "backlog" or "release"');
}

function dataFor(k: Kind, body: Record<string, unknown>, partial: boolean) {
  const data: Record<string, unknown> = {};
  const set = (key: string, value: unknown) => { if (value !== undefined) data[key] = value; };
  if (k === "sprint") {
    set("name", body.name !== undefined ? str(body.name) : undefined);
    set("goal", body.goal !== undefined ? str(body.goal) || null : undefined);
    set("status", body.status !== undefined ? enumVal(body.status, ["PLANNED","ACTIVE","COMPLETED"], "PLANNED") : undefined);
    set("startsAt", body.startsAt !== undefined ? date(body.startsAt) ?? null : undefined);
    set("endsAt", body.endsAt !== undefined ? date(body.endsAt) ?? null : undefined);
    if (!partial && !data.name) throw new ApiError(400, "Sprint name is required");
  } else if (k === "backlog") {
    set("title", body.title !== undefined ? str(body.title) : undefined);
    set("description", body.description !== undefined ? str(body.description) || null : undefined);
    set("status", body.status !== undefined ? enumVal(body.status, ["QUEUED","IN_SPRINT","DONE"], "QUEUED") : undefined);
    set("points", body.points !== undefined ? num(body.points) ?? null : undefined);
    set("priority", body.priority !== undefined ? num(body.priority) ?? 0 : undefined);
    set("projectId", body.projectId !== undefined ? num(body.projectId) ?? null : undefined);
    set("sprintId", body.sprintId !== undefined ? num(body.sprintId) ?? null : undefined);
    if (!partial && !data.title) throw new ApiError(400, "Backlog title is required");
  } else {
    set("name", body.name !== undefined ? str(body.name) : undefined);
    set("notes", body.notes !== undefined ? str(body.notes) || null : undefined);
    set("status", body.status !== undefined ? enumVal(body.status, ["PLANNED","RELEASED"], "PLANNED") : undefined);
    set("releasedAt", body.releasedAt !== undefined ? date(body.releasedAt) ?? null : undefined);
    if (!partial && !data.name) throw new ApiError(400, "Release name is required");
  }
  return data;
}

const model = (k: Kind) => (k === "sprint" ? prisma.sprint : k === "backlog" ? prisma.backlogItem : prisma.release) as never as {
  create: (a: unknown) => Promise<{ id: number }>;
  update: (a: unknown) => Promise<unknown>;
  delete: (a: unknown) => Promise<unknown>;
};

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_projects");
  const { limit, offset } = pageParams(req);
  const [sprints, backlog, releases, sprintsTotal, backlogTotal, releasesTotal] = await Promise.all([
    prisma.sprint.findMany({ orderBy: { startsAt: "asc" }, ...pageArgs(limit, offset) }),
    prisma.backlogItem.findMany({ orderBy: [{ priority: "desc" }, { createdAt: "asc" }], include: { project: { select: { id: true, name: true } }, sprint: { select: { id: true, name: true } } }, ...pageArgs(limit, offset) }),
    prisma.release.findMany({ orderBy: { releasedAt: "desc" }, ...pageArgs(limit, offset) }),
    prisma.sprint.count(), prisma.backlogItem.count(), prisma.release.count(),
  ]);
  return json({
    sprints,
    backlog: backlog.map((b) => ({ ...b, projectName: b.project?.name ?? null, sprintName: b.sprint?.name ?? null })),
    releases, sprintsTotal, backlogTotal, releasesTotal,
    pagination: {
      sprints: pageMeta(sprintsTotal, limit, offset),
      backlog: pageMeta(backlogTotal, limit, offset),
      releases: pageMeta(releasesTotal, limit, offset),
    },
  });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_projects");
  const body = await readBody(req);
  const k = kind(body.type);
  const item = await model(k).create({ data: dataFor(k, body, false) });
  await audit(me.id, `admin.pms.${k}.create`, `${k}:${item.id}`, undefined, req);
  return json({ [k]: item, item }, 201);
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_projects");
  const body = await readBody(req);
  const k = kind(body.type);
  const id = num(body.id);
  if (!id) throw new ApiError(400, "id is required");
  const item = await model(k).update({ where: { id }, data: dataFor(k, body, true) })
    .catch(() => { throw new ApiError(404, `${k} not found`); });
  await audit(me.id, `admin.pms.${k}.update`, `${k}:${id}`, Object.keys(body), req);
  return json({ [k]: item, item });
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_projects");
  const body = await readBody(req);
  const k = kind(body.type);
  const id = num(body.id);
  if (!id) throw new ApiError(400, "id is required");
  await model(k).delete({ where: { id } }).catch(() => { throw new ApiError(404, `${k} not found`); });
  await audit(me.id, `admin.pms.${k}.delete`, `${k}:${id}`, undefined, req);
  return json({ ok: true });
});
