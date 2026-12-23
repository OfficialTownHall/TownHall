import { prisma } from "@/lib/prisma";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { requireUser } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "notifications-read", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const ids = Array.isArray(body.ids) ? body.ids.slice(0, 500).map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  if (body.all !== true && ids.length === 0)
    throw new ApiError(400, "Provide notification ids, or all: true to mark every notification read");
  const where = body.all === true
    ? { userId: me.id, readAt: null }
    : { userId: me.id, readAt: null, id: { in: ids } };
  const result = await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
  return json({ ok: true, updated: result.count });
});
