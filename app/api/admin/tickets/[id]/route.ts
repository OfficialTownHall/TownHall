import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  handle, json, readBody, str, idParam, ApiError, enumVal,
} from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  TICKET_DETAIL_INCLUDE, TICKET_PERMISSION, TICKET_PRIORITIES, TICKET_STATUSES,
  cleanTicketText, emailTicketAssignment, emailTicketStatusChange,
  getTicketSettings, serializeTicket,
} from "@/lib/tickets";
import { isValidEmail } from "@/lib/mail";

async function loadTicket(id: number) {
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: TICKET_DETAIL_INCLUDE,
  });
  if (!ticket) throw new ApiError(404, "Ticket not found");
  return ticket;
}

export const GET = handle(async (
  req: Request, ctx: { params: Promise<{ id: string }> },
) => {
  await requireAdmin(req, TICKET_PERMISSION);
  const { id } = await ctx.params;
  const [ticket, settings, assignees] = await Promise.all([
    loadTicket(idParam(id)),
    getTicketSettings(),
    prisma.user.findMany({
      where: { role: { in: ["ADMIN", "BOARD", "MODERATOR"] }, status: "ACTIVE" },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return json({
    ticket: serializeTicket(ticket as never, settings),
    assignees,
    departments: settings.departments,
  });
});

/** Edit fields / assign / close / reopen (status transitions stamp
 *  resolvedAt/closedAt; reopening clears them). */
export const PATCH = handle(async (
  req: Request, ctx: { params: Promise<{ id: string }> },
) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "admin-ticket-update", 240, 60 * 60_000, String(me.id));
  const { id } = await ctx.params;
  const ticketId = idParam(id);
  const existing = await loadTicket(ticketId);
  const body = await readBody(req);
  const settings = await getTicketSettings();
  const data: Record<string, unknown> = {};

  if (body.subject !== undefined) {
    const subject = str(body.subject).slice(0, 191);
    if (!subject) throw new ApiError(400, "A subject is required");
    data.subject = subject;
  }
  if (body.description !== undefined) {
    const description = cleanTicketText(body.description);
    if (!description) throw new ApiError(400, "A description is required");
    data.description = description;
  }
  if (body.requesterName !== undefined) {
    const name = str(body.requesterName).slice(0, 120);
    if (!name) throw new ApiError(400, "Member name is required");
    data.requesterName = name;
  }
  if (body.requesterEmail !== undefined) {
    const email = str(body.requesterEmail).toLowerCase();
    if (!isValidEmail(email)) {
      throw new ApiError(400, "A valid member email is required");
    }
    data.requesterEmail = email;
  }
  if (body.requesterPhone !== undefined) {
    data.requesterPhone = str(body.requesterPhone).slice(0, 40) || null;
  }
  if (body.department !== undefined) {
    const department = settings.departments.find(
      (d) => d.toLowerCase() === str(body.department).toLowerCase());
    if (!department) throw new ApiError(400, "Unknown department");
    data.department = department;
  }
  if (body.category !== undefined) {
    data.category = str(body.category).slice(0, 80) || existing.category;
  }
  if (body.priority !== undefined) {
    data.priority = enumVal(body.priority, TICKET_PRIORITIES,
      existing.priority, "priority");
  }
  /* Assign / change assignment / unassign (Brian 2026-12-19, the
     List Tickets button): only an ACTIVE admin/board/moderator
     account may be assigned — the same people the picker lists.
     Members, suspended accounts and unknown ids are refused. */
  let newAssignee: { id: number; name: string; email: string } | null = null;
  let assignmentChanged = false;
  const previousAssigneeId = existing.assigneeId ?? null;
  const previousAssigneeName = existing.assignee?.name ?? null;
  if (body.assigneeId !== undefined) {
    if (body.assigneeId === null || body.assigneeId === "") {
      data.assigneeId = null;
    } else {
      const assigneeId = Number(body.assigneeId);
      const assignee = Number.isInteger(assigneeId) && assigneeId > 0
        ? await prisma.user.findUnique({
            where: { id: assigneeId },
            select: { id: true, name: true, email: true, role: true, status: true },
          }).catch(() => null)
        : null;
      if (!assignee || assignee.status !== "ACTIVE" ||
          !["ADMIN", "BOARD", "MODERATOR"].includes(assignee.role)) {
        throw new ApiError(400,
          "Assignee must be an active admin, board member or moderator");
      }
      data.assigneeId = assigneeId;
      newAssignee = assignee;
    }
    assignmentChanged =
      (data.assigneeId as number | null) !== previousAssigneeId;
    if (!assignmentChanged) delete data.assigneeId;
  }
  let statusNote: string | null = null;
  const assignmentNote = assignmentChanged
    ? newAssignee
      ? `Assigned to ${newAssignee.name} by ${me.name}` +
        (previousAssigneeName ? ` (was ${previousAssigneeName})` : "") + "."
      : `Assignment removed (was ${previousAssigneeName ?? "Unassigned"}) by ${me.name}.`
    : null;
  if (body.status !== undefined) {
    const status = enumVal(body.status, TICKET_STATUSES,
      existing.status, "status");
    if (status !== existing.status) {
      const now = new Date();
      data.status = status;
      data.resolvedAt = status === "RESOLVED" ? now
        : status === "CLOSED" ? existing.resolvedAt : null;
      data.closedAt = status === "CLOSED" ? now : null;
      statusNote = `Status changed from ${existing.status} to ${status} by ${me.name}.`;
    }
  }
  if (!Object.keys(data).length) {
    return json({ ticket: serializeTicket(existing as never, settings) });
  }
  const ticket = await prisma.$transaction(async (tx) => {
    const updated = await tx.supportTicket.update({
      where: { id: ticketId }, data: data as never,
      include: TICKET_DETAIL_INCLUDE,
    });
    const notes = [assignmentNote, statusNote].filter(Boolean) as string[];
    if (notes.length) {
      for (const note of notes) {
        await tx.ticketMessage.create({
          data: {
            ticketId, kind: "SYSTEM", authorId: me.id,
            authorName: me.name, body: note,
          },
        });
      }
      return tx.supportTicket.findUniqueOrThrow({
        where: { id: ticketId },
        include: TICKET_DETAIL_INCLUDE,
      });
    }
    return updated;
  });
  await audit(me.id, "admin.ticket.update", `ticket:${ticketId}`,
    {
      fields: Object.keys(data),
      ...(assignmentChanged ? {
        assignment: {
          from: previousAssigneeId,
          to: (data.assigneeId as number | null) ?? null,
          assigneeName: newAssignee?.name ?? null,
        },
      } : {}),
    }, req);
  // Status-change email to the member (its own editable
  // template); ticket is saved first, mail failure is surfaced.
  let email: { sent: boolean; problems: string[] } | null = null;
  if (data.status && data.status !== existing.status) {
    const result = await emailTicketStatusChange(
      ticket as never, existing.status, settings, req);
    email = {
      sent: Boolean(result?.sent),
      problems: result && !result.sent
        ? [result.skipped || result.errors.join("; ") ||
           "The status-change email was not sent"]
        : settings.emailTemplates.statusChange.enabled ? []
        : ["Status-change emails are switched off in Ticket System Settings"],
    };
  }
  /* Assignment email to the new assignee's own account address
     (adminAssignment template in Ticket System Settings); the
     ticket is saved first and any mail problem is surfaced, never
     fatal. Unassigning and re-assigning to the same admin send
     nothing. */
  let assignmentEmail: { sent: boolean; problems: string[] } | null = null;
  if (assignmentChanged && newAssignee) {
    const result = await emailTicketAssignment(
      ticket as never, newAssignee, me.name, settings, req);
    assignmentEmail = {
      sent: Boolean(result.result?.sent),
      problems: result.problems.length ? result.problems
        : settings.emailTemplates.adminAssignment.enabled ? []
        : ["Assignment emails are switched off in Ticket System Settings"],
    };
  }
  return json({
    ticket: serializeTicket(ticket as never, settings), email,
    assignmentEmail,
  });
});

export const DELETE = handle(async (
  req: Request, ctx: { params: Promise<{ id: string }> },
) => {
  const me = await requireAdmin(req, TICKET_PERMISSION);
  rateLimitIp(req, "admin-ticket-delete", 60, 60 * 60_000, String(me.id));
  const { id } = await ctx.params;
  const ticketId = idParam(id);
  const existing = await loadTicket(ticketId);
  await prisma.supportTicket.delete({ where: { id: ticketId } });
  await audit(me.id, "admin.ticket.delete", `ticket:${ticketId}`,
    { reference: existing.reference }, req);
  return json({ ok: true, deleted: ticketId, reference: existing.reference });
});
