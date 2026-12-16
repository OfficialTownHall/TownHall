import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

const STATUSES = ["OPEN", "REVIEWED", "DISMISSED"];

/** PATCH /api/admin/forum-reports/:id {status} — mark a Report Abuse
 * submission reviewed or dismissed (moderation queue actions). */
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "moderate_comments");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const status = str(body.status).toUpperCase();
  if (!STATUSES.includes(status)) throw new ApiError(400, "Invalid report status");
  const report = await prisma.forumReport
    .update({ where: { id }, data: { status: status as never } })
    .catch(() => { throw new ApiError(404, "Report not found"); });
  await audit(me.id, "admin.forum_report.update", `forum-report:${id}`, { status }, req);
  return json({ report: { id: report.id, status: report.status } });
});
