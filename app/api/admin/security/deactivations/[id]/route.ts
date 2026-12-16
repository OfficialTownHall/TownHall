import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

const STATUSES = ["PENDING", "APPROVED", "REJECTED", "COMPLETED"];

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const status = str((await readBody(req)).status).toUpperCase();
  if (!STATUSES.includes(status)) throw new ApiError(400, "Invalid deactivation status");
  const request = await prisma.deactivationRequest.update({ where: { id }, data: { status: status as never } })
    .catch(() => { throw new ApiError(404, "Deactivation request not found"); });
  if (status === "APPROVED" || status === "COMPLETED") {
    await prisma.user.update({ where: { id: request.userId }, data: { status: "DEACTIVATED" } });
    await prisma.loginSession.updateMany({
      where: { userId: request.userId, revokedAt: null }, data: { revokedAt: new Date() },
    });
  }
  await audit(me.id, "admin.deactivation.update", `deactivation:${id}`, { status }, req);
  return json({ request });
});
