import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, searchTerm, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  requireActiveUser, audit, assertNotMaintenance,
} from "@/lib/auth";
import {
  MEMBER_TICKET_INCLUDE, TICKET_CATEGORIES, TICKET_PRIORITIES,
  TICKET_STATUSES, createTicket, getTicketSettings, memberTicketWhere,
  serializeMemberTicket,
} from "@/lib/tickets";

/**
 * Client side > My Tickets (Brian 2026-12-19): the signed-in
 * member's OWN tickets only — linked to their account or submitted
 * with their account email. Internal notes are never included
 * (serializeMemberTicket). Same-origin CSRF via handle().
 */

export const GET = handle(async (req: Request) => {
  const me = await requireActiveUser(req);
  await assertNotMaintenance(me);
  const settings = await getTicketSettings();
  const url = new URL(req.url);
  const q = searchTerm(url.searchParams.get("q"));
  const status = str(url.searchParams.get("status")).toUpperCase();
  const sort = str(url.searchParams.get("sort")) || "updated";
  const pageSizeRaw = Number(url.searchParams.get("pageSize"));
  const pageSize = [5, 10, 20, 50].includes(pageSizeRaw) ? pageSizeRaw : 10;
  const pageRaw = Number(url.searchParams.get("page"));
  const requestedPage = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const own = memberTicketWhere(me);
  const where: Record<string, unknown> = { ...own };
  const and: Record<string, unknown>[] = [];
  if ((TICKET_STATUSES as readonly string[]).includes(status)) {
    and.push({ status });
  } else if (status === "ACTIVE") {
    and.push({ status: { in: ["OPEN", "IN_PROGRESS", "WAITING_ON_REQUESTER"] } });
  }
  if (q) {
    and.push({
      OR: [
        { reference: { contains: q } },
        { subject: { contains: q } },
        { description: { contains: q } },
        { department: { contains: q } },
        { category: { contains: q } },
      ],
    });
  }
  if (and.length) where.AND = and;
  const orderBy = sort === "oldest" ? { createdAt: "asc" as const }
    : sort === "newest" ? { createdAt: "desc" as const }
    : { updatedAt: "desc" as const };
  const matching = await prisma.supportTicket.count({ where: where as never });
  const pages = Math.max(1, Math.ceil(matching / pageSize));
  const page = Math.min(requestedPage, pages);
  const [tickets, byStatus] = await Promise.all([
    prisma.supportTicket.findMany({
      where: where as never, orderBy: orderBy as never,
      skip: (page - 1) * pageSize, take: pageSize,
      include: MEMBER_TICKET_INCLUDE,
    }),
    prisma.supportTicket.groupBy({
      by: ["status"], where: own as never, _count: { _all: true },
    }),
  ]);
  const counts: Record<string, number> = {};
  for (const row of byStatus) counts[row.status] = row._count._all;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return json({
    tickets: tickets.map((t) => serializeMemberTicket(t as never)),
    pagination: {
      page, pageSize, pages, total: matching,
      from: matching === 0 ? 0 : (page - 1) * pageSize + 1,
      to: (page - 1) * pageSize + tickets.length,
    },
    stats: {
      total,
      open: counts.OPEN ?? 0,
      inProgress: counts.IN_PROGRESS ?? 0,
      waiting: counts.WAITING_ON_REQUESTER ?? 0,
      resolved: counts.RESOLVED ?? 0,
      closed: counts.CLOSED ?? 0,
      active: (counts.OPEN ?? 0) + (counts.IN_PROGRESS ?? 0) +
        (counts.WAITING_ON_REQUESTER ?? 0),
    },
    departments: settings.departments,
    categories: TICKET_CATEGORIES,
    statuses: TICKET_STATUSES,
    priorities: TICKET_PRIORITIES,
    settings: {
      enabled: settings.enabled,
      clientFormIntegration: settings.clientFormIntegration,
      defaultDepartment: settings.defaultDepartment,
      defaultPriority: settings.defaultPriority,
    },
  });
});

/** Create a new ticket from My Tickets. Identity is forced to the
 *  signed-in member (no spoofing); the usual member confirmation +
 *  admin notification emails go out per Ticket System Settings. */
export const POST = handle(async (req: Request) => {
  const me = await requireActiveUser(req);
  await assertNotMaintenance(me);
  rateLimitIp(req, "my-ticket-create", 10, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  if (str(body.website) || str(body.company_website)) {
    return json({ ok: true, reference: null }, 201); // honeypot
  }
  const settings = await getTicketSettings();
  if (!settings.enabled) {
    throw new ApiError(503,
      "The support ticket system is currently switched off");
  }
  const { ticket, mail } = await createTicket({
    body: {
      ...body,
      requesterName: me.name,
      requesterEmail: me.email,
      requesterPhone: str(body.requesterPhone ?? body.phone) ||
        me.phone || "",
      source: "support-page",
      pageUrl: "/my-tickets.html",
    },
    settings, staff: false, requesterUserId: me.id, req,
  });
  await audit(me.id, "ticket.create", `ticket:${ticket.id}`,
    { reference: ticket.reference, source: "my-tickets",
      mailProblems: mail.problems }, req);
  return json({
    ok: true,
    ticket: serializeMemberTicket(ticket as never),
    reference: ticket.reference,
    email: {
      memberSent: Boolean(mail.requester?.sent),
      adminSent: Boolean(mail.admin?.sent),
      problems: mail.problems.length ? ["Email could not be sent. Your submission was saved."] : [],
    },
  }, 201);
});
