import { prisma } from "@/lib/prisma";
import { handle, json, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const result = await prisma.loginSession.updateMany({
    where: { id, revokedAt: null }, data: { revokedAt: new Date() },
  });
  if (!result.count) throw new ApiError(404, "Session not found");
  await audit(me.id, "admin.session.revoke", `session:${id}`, undefined, req);
  return json({ ok: true });
});
