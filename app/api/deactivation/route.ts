import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str } from "@/lib/api";
import { requireUser, notifyAdmins, audit } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const me = await requireUser(req);
  const reason = str((await readBody(req)).reason);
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
