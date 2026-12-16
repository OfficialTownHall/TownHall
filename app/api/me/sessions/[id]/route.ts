import { prisma } from "@/lib/prisma";
import { handle, json, idParam, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireUser(req);
  const id = idParam((await ctx.params).id);
  const result = await prisma.loginSession.updateMany({
    where: { id, userId: me.id, revokedAt: null }, data: { revokedAt: new Date() },
  });
  if (!result.count) throw new ApiError(404, "Session not found");
  return json({ ok: true });
});
