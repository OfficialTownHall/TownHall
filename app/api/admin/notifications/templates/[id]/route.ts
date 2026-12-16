import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  if (body.enabled !== undefined) data.enabled = body.enabled === true;
  for (const k of ["name", "channel", "trigger", "subject", "body"] as const) {
    if (body[k] !== undefined) data[k] = str(body[k]) || null;
  }
  const template = await prisma.notificationTemplate.update({ where: { id }, data })
    .catch(() => { throw new ApiError(404, "Template not found"); });
  await audit(me.id, "admin.notification_template.update", `template:${id}`, data, req);
  return json({ template });
});
