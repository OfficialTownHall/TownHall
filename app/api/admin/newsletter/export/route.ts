import { handle } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import {
  NEWSLETTER_PERMISSION, SUBSCRIBER_INCLUDE, newsletterWhere,
  subscribersToCsv,
} from "@/lib/newsletter";

/**
 * Admin > Newsletter > View Email List > Export CSV. Exports the
 * rows matching the current search/status filter (all of them, not
 * just the visible page), formula-safe (lib/newsletter.ts csvCell).
 */
export const GET = handle(async (req: Request) => {
  const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
  rateLimitIp(req, "admin-newsletter-export", 60, 60 * 60_000, String(me.id));
  const url = new URL(req.url);
  const { where, status, q } = newsletterWhere(url);
  const rows = await prisma.newsletterSubscriber.findMany({
    where,
    include: SUBSCRIBER_INCLUDE,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100000,
  });
  await audit(me.id, "admin.newsletter.export", "newsletter",
    { count: rows.length, status, q }, req);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(subscribersToCsv(rows as never), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        `attachment; filename="newsletter-email-list-${date}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
