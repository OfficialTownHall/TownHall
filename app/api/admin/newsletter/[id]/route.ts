import { handle, json, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { NEWSLETTER_PERMISSION } from "@/lib/newsletter";

/** Admin > Newsletter > View Email List: remove one address. */
export const DELETE = handle(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
    rateLimitIp(req, "admin-newsletter-delete", 120, 60 * 60_000, String(me.id));
    const id = idParam((await ctx.params).id);
    const row = await prisma.newsletterSubscriber
      .findUnique({ where: { id }, select: { id: true, email: true } })
      .catch(() => null);
    if (!row) throw new ApiError(404, "That email address is not on the list");
    await prisma.newsletterSubscriber.delete({ where: { id } });
    await audit(me.id, "admin.newsletter.delete", `newsletter:${id}`,
      { email: row.email }, req);
    return json({ ok: true, id, email: row.email });
  });
