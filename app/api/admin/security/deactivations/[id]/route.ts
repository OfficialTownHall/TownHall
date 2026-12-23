import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit, ADMIN_ROLES } from "@/lib/auth";

const STATUSES = ["PENDING", "APPROVED", "REJECTED", "COMPLETED"];

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const status = str((await readBody(req)).status).toUpperCase();
  if (!STATUSES.includes(status)) throw new ApiError(400, "Invalid deactivation status");
  const existing = await prisma.deactivationRequest.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, "Deactivation request not found");
  if (status === "APPROVED" || status === "COMPLETED") {
    const target = await prisma.user.findUnique({ where: { id: existing.userId } });
    if (target && (ADMIN_ROLES as readonly string[]).includes(target.role) &&
        me.role !== "ADMIN" && target.id !== me.id)
      throw new ApiError(403, "Only an admin can deactivate another admin-panel account");
    if (target?.role === "ADMIN" && target.status === "ACTIVE") {
      const admins = await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
      if (admins <= 1) throw new ApiError(400, "Cannot deactivate the last admin");
    }
  }
  const request = await prisma.deactivationRequest.update({ where: { id }, data: { status: status as never } });
  if (status === "APPROVED" || status === "COMPLETED") {
    await prisma.user.update({ where: { id: request.userId }, data: { status: "DEACTIVATED" } });
    await prisma.loginSession.updateMany({
      where: { userId: request.userId, revokedAt: null }, data: { revokedAt: new Date() },
    });
  }
  await audit(me.id, "admin.deactivation.update", `deactivation:${id}`, { status }, req);
  return json({ request });
});
