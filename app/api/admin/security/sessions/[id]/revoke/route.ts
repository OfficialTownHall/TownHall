import { prisma } from "@/lib/prisma";
import { handle, json, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit, ADMIN_ROLES } from "@/lib/auth";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const session = await prisma.loginSession.findUnique({
    where: { id }, include: { user: { select: { id: true, role: true } } },
  });
  if (!session || session.revokedAt) throw new ApiError(404, "Session not found");
  if ((ADMIN_ROLES as readonly string[]).includes(session.user.role) &&
      me.role !== "ADMIN" && session.user.id !== me.id)
    throw new ApiError(403, "Only an admin can revoke another admin-panel account's session");
  const result = await prisma.loginSession.updateMany({
    where: { id, revokedAt: null }, data: { revokedAt: new Date() },
  });
  if (!result.count) throw new ApiError(404, "Session not found");
  await audit(me.id, "admin.session.revoke", `session:${id}`, undefined, req);
  return json({ ok: true });
});
