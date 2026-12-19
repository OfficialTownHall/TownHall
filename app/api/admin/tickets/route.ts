import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, searchTerm } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  TICKET_CATEGORIES, TICKET_INCLUDE, TICKET_PERMISSION,
  TICKET_PRIORITIES, TICKET_STATUSES, createTicket, getTicketSettings,
  openTicketOverviewRecords, serializeTicket,
} from "@/lib/tickets";

/**
 * Admin > Support > List Tickets / Create Ticket.
 * Gated by the "manage_tickets" role-permission (ADMIN always;
 * BOARD/MODERATOR by default — see Admin > Roles & Permissions).
 */

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, TICKET_PERMISSION);
  const settings = await getTicketSettings();
  const url = new URL(req.url);
  const q = searchTerm(url.searchParams.get("q"));
  const status = str(url.searchParams.get("status")).toUpperCase();
  const priority = str(url.searchParams.get("priority")).toUpperCase();
  const department = str(url.searchParams.get("department"));
  const source = str(url.searchParams.get("source"));
  const assignee = str(url.searchParams.get("assignee"));
  const sort = str(url.searchParams.get("sort")) || "newest";
  const pageSizeRaw = Number(url.searchParams.get("pageSize"));
  const pageSize = [5, 10, 20, 50].includes(pageSizeRaw) ? pageSizeRaw : 10;
  const pageRaw = Number(url.searchParams.get("page"));
  const requestedPage = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const where: Record<string, unknown> = {};
  if ((TICKET_STATUSES as readonly string[]).includes(status)) {
    where.status = status;
  } else if (status === "ACTIVE") {
    /* The Overview "Open Tickets" card filter: status is not
       Resolved or Closed. */
    where.status = { in: ["OPEN", "IN_PROGRESS", "WAITING_ON_REQUESTER"] };
  }
  /* The Overview "Tickets Awaiting Response" card filter (Brian
     2026-12-19): open tickets whose last public reply is from the
     Member, or with no staff public reply yet; internal notes do
     not count (lib/tickets.ts — same definition as the card). */
  const openRecords = await openTicketOverviewRecords();
  const awaitingIds = openRecords.filter((t) => t.awaitingResponse)
    .map((t) => t.id);
  if (status === "AWAITING_RESPONSE") where.id = { in: awaitingIds };
  if ((TICKET_PRIORITIES as readonly string[]).includes(priority)) {
    where.priority = priority;
  }
  if (department && department !== "all") where.department = department;
  if (source && source !== "all") where.source = source;
  if (assignee === "unassigned") where.assigneeId = null;
  else if (/^\d+$/.test(assignee)) where.assigneeId = Number(assignee);
  if (q) {
    where.OR = [
      { reference: { contains: q } },
      { subject: { contains: q } },
      { description: { contains: q } },
      { requesterName: { contains: q } },
      { requesterEmail: { contains: q } },
    ];
  }
  const orderBy = sort === "oldest" ? { createdAt: "asc" as const }
    : sort === "updated" ? { updatedAt: "desc" as const }
    : sort === "priority" ? [{ priority: "desc" as const }, { createdAt: "desc" as const }]
    : { createdAt: "desc" as const };
  const matching = await prisma.supportTicket.count({ where: where as never });
  const pages = Math.max(1, Math.ceil(matching / pageSize));
  const page = Math.min(requestedPage, pages);
  const [tickets, byStatus, assignees] = await Promise.all([
    prisma.supportTicket.findMany({
      where: where as never, orderBy: orderBy as never,
      skip: (page - 1) * pageSize, take: pageSize, include: TICKET_INCLUDE,
    }),
    prisma.supportTicket.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.user.findMany({
      where: { role: { in: ["ADMIN", "BOARD", "MODERATOR"] }, status: "ACTIVE" },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const counts: Record<string, number> = {};
  for (const row of byStatus) counts[row.status] = row._count._all;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return json({
    tickets: tickets.map((t) => serializeTicket(t as never, settings)),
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
      openTickets: openRecords.length,
      awaitingResponse: awaitingIds.length,
    },
    assignees,
    departments: settings.departments,
    categories: TICKET_CATEGORIES,
    statuses: TICKET_STATUSES,
    priorities: TICKET_PRIORITIES,
    settings: {
      enabled: settings.enabled,
      defaultDepartment: settings.defaultDepartment,
      defaultPriority: settings.defaultPriority,
      defaultStatus: settings.defaultStatus,
      referencePrefix: settings.referencePrefix,
      slaFirstResponseHours: settings.slaFirstResponseHours,
      slaResolutionHours: settings.slaResolutionHours,
    },
  });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "admin-ticket-create", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const { ticket, mail } = await createTicket({
    body: { ...body, source: "admin" }, staff: true,
    createdById: me.id, createdByName: me.name, req,
  });
  await audit(me.id, "admin.ticket.create", `ticket:${ticket.id}`,
    { reference: ticket.reference, mailProblems: mail.problems }, req);
  const settings = await getTicketSettings();
  return json({
    ticket: serializeTicket(ticket as never, settings),
    reference: ticket.reference,
    email: {
      requesterSent: Boolean(mail.requester?.sent),
      adminSent: Boolean(mail.admin?.sent),
      adminEmail: mail.adminEmail,
      problems: mail.problems,
    },
  }, 201);
});
