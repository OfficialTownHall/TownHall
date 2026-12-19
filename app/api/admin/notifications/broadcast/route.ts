import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { sendMail } from "@/lib/mail";
import { siteOrigin, siteUrl } from "@/lib/site-origin";

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  rateLimitIp(req, "broadcast", 20, 60*60_000, String(me.id));
  const body = await readBody(req);
  const title = str(body.title), text = str(body.body);
  if (!title || !text) throw new ApiError(400, "Title and body are required");
  if (title.length > 200 || text.length > 10000) throw new ApiError(400, "Broadcast title must be 200 characters or fewer and body 10,000 or fewer");
  const channels = Array.isArray(body.channels) ? body.channels.map(String) : ["In-app"];
  const inApp = channels.some((c) => /in-app/i.test(c));
  const byEmail = channels.some((c) => /email/i.test(c));
  if (!inApp && !byEmail) throw new ApiError(400, "Pick at least one channel (Email or In-app)");
  // Audience: ALL (default), BOARD, MODERATORS.
  const audienceRaw = `${str(body.audienceKey)} ${str(body.audience)}`;
  const roles = /moderator/i.test(audienceRaw)
    ? ["MODERATOR"]
    : /board/i.test(audienceRaw)
      ? ["BOARD"]
      : null;
  // Respect each member's Disable Notifications toggle.
  const members = await prisma.user.findMany({
    where: { status: "ACTIVE",
      ...(roles ? { role: { in: roles as never } } : {}),
      OR: [{ settings: null }, { settings: { emailNotifications: true } }] },
    select: { id: true, email: true },
  });
  const broadcast = await prisma.broadcast.create({
    data: { title, body: text, sentCount: inApp ? members.length : 0, createdById: me.id },
  });
  if (inApp && members.length) {
    await prisma.notification.createMany({
      data: members.map((m) => ({ userId: m.id, type: "broadcast", title, body: text })),
    });
  }
  // Email channel: actually send, from the system email configured in
  // Admin > Notifications (administrator fallback when blank;
  // same-domain disclosure there). HTML email
  // carries the settings logo at the top, centred (lib/mail.ts).
  let emailSent = 0, emailFailed = 0;
  let emailWarning: string | null = null;
  if (byEmail) {
    const origin = siteOrigin(req);
    const result = await sendMail({
      to: members.map((m) => m.email),
      subject: title,
      text,
      origin,
      linkUrl: siteUrl(req, "/notifications.html"),
      linkLabel: "View notifications",
    });
    emailSent = result.sent;
    emailFailed = result.failed;
    if (result.skipped) emailWarning = result.skipped;
    else if (result.failed) {
      emailWarning = `Email could not be sent to ${result.failed} member(s): ${result.errors[0] || "mail transport unavailable"}`;
    }
    if (emailSent) {
      await prisma.broadcast.update({
        where: { id: broadcast.id },
        data: { sentCount: (inApp ? members.length : 0) + emailSent },
      }).catch(() => undefined);
    }
  }
  await audit(me.id, "admin.broadcast.send", `broadcast:${broadcast.id}`,
    { title, sentCount: inApp ? members.length : 0, emailSent, emailFailed, channels }, req);
  return json({
    broadcast,
    sentCount: inApp ? members.length : emailSent,
    inAppSent: inApp ? members.length : 0,
    emailSent,
    emailFailed,
    ...(emailWarning ? { warning: emailWarning } : {}),
  }, 201);
});
