import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  rateLimitIp(req, "broadcast", 20, 60*60_000, String(me.id));
  const body = await readBody(req);
  const title = str(body.title), text = str(body.body);
  if (!title || !text) throw new ApiError(400, "Title and body are required");
  const channels = Array.isArray(body.channels) ? body.channels.map(String) : ["In-app"];
  const inApp = channels.some((c) => /in-app/i.test(c));
  // Respect each member's Disable Notifications toggle.
  const members = inApp ? await prisma.user.findMany({
    where: { status: "ACTIVE",
      OR: [{ settings: null }, { settings: { emailNotifications: true } }] },
    select: { id: true },
  }) : [];
  const broadcast = await prisma.broadcast.create({
    data: { title, body: text, sentCount: members.length, createdById: me.id },
  });
  if (members.length) {
    await prisma.notification.createMany({
      data: members.map((m) => ({ userId: m.id, type: "broadcast", title, body: text })),
    });
  }
  await audit(me.id, "admin.broadcast.send", `broadcast:${broadcast.id}`, { title, sentCount: members.length }, req);
  return json({ broadcast, sentCount: members.length }, 201);
});
