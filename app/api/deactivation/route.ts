import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { requireUser, notifyAdmins, audit } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "deactivation", 10, 60 * 60_000, String(me.id));
  const reason = str((await readBody(req)).reason);
  if (reason.length > 2000) throw new ApiError(400, "Reason must be 2,000 characters or fewer");
  const existing = await prisma.deactivationRequest.findFirst({
    where: { userId: me.id, status: "PENDING" },
  });
  if (existing) return json({ request: existing });
  const request = await prisma.deactivationRequest.create({
    data: { userId: me.id, reason: reason || undefined },
  });
  await notifyAdmins("deactivation", "Account deactivation requested", me.email, "/admin/security.html");
  await audit(me.id, "deactivation.request", `user:${me.id}`, reason, req);
  return json({ request }, 201);
});

/** Turning the Temporarily Deactivate toggle off cancels a pending request. */
export const DELETE = handle(async (req: Request) => {
  const me = await requireUser(req);
  const cancelled = await prisma.deactivationRequest.updateMany({
    where: { userId: me.id, status: "PENDING" },
    data: { status: "REJECTED", reason: "Cancelled by member" },
  });
  await audit(me.id, "deactivation.cancel", `user:${me.id}`, undefined, req);
  return json({ cancelled: cancelled.count });
});
