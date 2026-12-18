import { prisma } from "@/lib/prisma";
import { handle, json, readBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  const body = await readBody(req);
  const ids = Array.isArray(body.ids) ? body.ids.slice(0, 500).map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  const where = body.all === true || ids.length === 0
    ? { userId: me.id, readAt: null }
    : { userId: me.id, readAt: null, id: { in: ids } };
  const result = await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
  return json({ ok: true, updated: result.count });
});
