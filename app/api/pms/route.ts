import { prisma } from "@/lib/prisma";
import { handle, json, searchTerm } from "@/lib/api";

/**
 * PMS board data: sprints, backlog, releases and status reports.
 * Backlog and releases can be paged independently (the board/backlog/
 * releases pages page through them); totals always describe the full
 * filtered set.
 *   ?backlogLimit=&backlogOffset=   page the backlog list
 *   ?releaseLimit=&releaseOffset=   page the releases list
 *   ?q=                             backlog title search
 *   ?sprintId=                      backlog items for one sprint ("none" = unassigned)
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const sprintRaw = url.searchParams.get("sprintId");
  const backlogWhere: Record<string, unknown> = {};
  if (q) backlogWhere.title = { contains: searchTerm(q) };
  if (sprintRaw === "none") backlogWhere.sprintId = null;
  else if (sprintRaw !== null && Number.isFinite(Number(sprintRaw)))
    backlogWhere.sprintId = Number(sprintRaw);

  function sliceParams(prefix: string) {
    const rawLimit = url.searchParams.get(prefix + "Limit");
    if (rawLimit === null) return null;
    const limit = Math.min(500, Math.max(1, Math.floor(Number(rawLimit)) || 10));
    const offset = Math.max(
      0,
      Math.floor(Number(url.searchParams.get(prefix + "Offset"))) || 0,
    );
    return { limit, offset };
  }
  const backlogPg = sliceParams("backlog");
  const releasePg = sliceParams("release");

  const [sprints, backlog, backlogTotal, releases, releaseTotal, tasks, projects] =
    await Promise.all([
      prisma.sprint.findMany({ orderBy: { startsAt: "asc" }, take: 500 }),
      prisma.backlogItem.findMany({
        where: backlogWhere,
        include: { project: { select: { id: true, name: true } }, sprint: { select: { id: true, name: true } } },
        orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
        ...(backlogPg ? { skip: backlogPg.offset, take: backlogPg.limit } : { skip: 0, take: 500 }),
      }),
      prisma.backlogItem.count({ where: backlogWhere }),
      prisma.release.findMany({
        orderBy: { releasedAt: "desc" },
        ...(releasePg ? { skip: releasePg.offset, take: releasePg.limit } : { skip: 0, take: 500 }),
      }),
      prisma.release.count(),
      prisma.task.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.project.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
  const byStatus = (rows: { status: string; _count: { _all: number } }[]) =>
    Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  return json({
    sprints,
    backlog: backlog.map((b) => ({
      ...b,
      projectName: b.project?.name ?? null,
      sprintName: b.sprint?.name ?? null,
    })),
    backlogTotal,
    ...(backlogPg
      ? {
          backlogPage: Math.floor(backlogPg.offset / backlogPg.limit) + 1,
          backlogPages: Math.max(1, Math.ceil(backlogTotal / backlogPg.limit)),
          backlogLimit: backlogPg.limit,
          backlogOffset: backlogPg.offset,
        }
      : {}),
    releases,
    releaseTotal,
    ...(releasePg
      ? {
          releasePage: Math.floor(releasePg.offset / releasePg.limit) + 1,
          releasePages: Math.max(1, Math.ceil(releaseTotal / releasePg.limit)),
          releaseLimit: releasePg.limit,
          releaseOffset: releasePg.offset,
        }
      : {}),
    reports: { tasksByStatus: byStatus(tasks), projectsByStatus: byStatus(projects) },
  });
});
