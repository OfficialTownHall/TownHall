import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { clientIp } from "@/lib/rate-limit";
import {
  getNotificationFrom, isValidEmail, sendMail,
  type NotificationFrom, type SendResult,
} from "@/lib/mail";
import { siteUrl } from "@/lib/site-origin";
import { BASE_PATH } from "@/lib/base-path";
import { sanitizeBlogHtml, blogHtmlToText } from "@/lib/sanitize-html";
import { savedProfilePhoto } from "@/lib/profile-photo";

/**
 * Support ticket system (Admin > SUPPORT, 2026-12-19).
 *
 * Tickets are created three ways, all through createTicket():
 *   1. Admin > Support > Create Ticket (staff, on someone's behalf).
 *   2. The public support form (support.html "Still stuck?").
 *   3. The other request/message forms on the client site — Report
 *      Abuse and the account-deactivation / deletion requests keep
 *      their original records (ForumReport / DeactivationRequest)
 *      and ALSO open a ticket here, so every request lands in one
 *      queue. Transactional forms (sign in, register, vote, comment,
 *      petition, profile/settings saves…) do not create tickets.
 *
 * Every new ticket emails BOTH the person who submitted it and the
 * admin notification email from Ticket System Settings, with the
 * submitted form data, through the existing notification mail system
 * (From = Admin > Notifications > Notification Email). The ticket is
 * saved first; a mail failure never loses it — the result is
 * returned to the caller and written to the audit log.
 *
 * Settings live in SiteSetting "ticket_system_settings" as JSON.
 */

export const TICKET_SETTINGS_KEY = "ticket_system_settings";
export const TICKET_PERMISSION = "manage_tickets";

export const TICKET_STATUSES = [
  "OPEN", "IN_PROGRESS", "WAITING_ON_REQUESTER", "RESOLVED", "CLOSED",
] as const;
export const TICKET_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const TICKET_CATEGORIES = [
  "General Question", "Bug Report", "Account Help", "Billing Question",
  "Feature Request", "Abuse Report", "Account Deactivation",
  "Newsletter Signup",
  "Delete Personal Information", "Permanent Account Deletion", "Other",
] as const;
/** Sources a public/member form may claim; staff creation is "admin". */
export const TICKET_SOURCES = [
  "support-page", "report-abuse", "account-deactivation", "admin",
  "contact-form", "newsletter", "other",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

/* Overview ticket stats (Brian 2026-12-19): the ONE definition used
   by the Admin Overview cards/graph, the overview API and the List
   Tickets filters, so the numbers always agree.
   - Open Tickets: status is not Resolved or Closed (Open, In
     Progress or Waiting on Member).
   - Tickets Awaiting Response: open tickets where the last public
     reply is from the Member, or there is no staff public reply yet
     (new/waiting, needing staff). Internal notes (and system
     messages) are not a response and never count. */
export const OPEN_TICKET_STATUSES = [
  "OPEN", "IN_PROGRESS", "WAITING_ON_REQUESTER",
] as const;
export const OPEN_TICKETS_DEFINITION =
  "Open = status is not Resolved or Closed";
export const AWAITING_RESPONSE_DEFINITION =
  "Awaiting Response = open tickets where the last public reply is " +
  "from the Member, or no staff public reply yet (new/waiting, " +
  "needing staff). Internal notes do not count as a response.";

export function isOpenTicketStatus(status: string): boolean {
  return (OPEN_TICKET_STATUSES as readonly string[]).includes(status);
}

/** True when an open ticket is waiting on staff: its latest public
 *  message (member message or staff public reply — internal notes
 *  and system messages ignored) is from the member, or it has no
 *  public message at all yet. Messages may be in any order. */
export function ticketAwaitingResponse(
  ticket: { status: string },
  messages: { kind: string; createdAt?: Date | string; id?: number }[],
): boolean {
  if (!isOpenTicketStatus(ticket.status)) return false;
  const publicMessages = messages
    .filter((m) => m.kind === "REQUESTER_MESSAGE" ||
      m.kind === "PUBLIC_REPLY")
    .sort((a, b) => {
      const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return at - bt || (a.id ?? 0) - (b.id ?? 0);
    });
  const last = publicMessages[publicMessages.length - 1];
  return !last || last.kind === "REQUESTER_MESSAGE";
}

/** Every currently-open ticket with the fields the Overview cards,
 *  graph and doughnut need, plus whether it awaits a staff response.
 *  One query: each ticket's latest public message only (internal
 *  notes excluded in the query itself). */
export async function openTicketOverviewRecords(): Promise<{
  id: number; status: string; createdAt: Date; awaitingResponse: boolean;
}[]> {
  const rows = await prisma.supportTicket.findMany({
    where: { status: { in: [...OPEN_TICKET_STATUSES] } },
    select: {
      id: true, status: true, createdAt: true,
      messages: {
        where: { kind: { in: ["REQUESTER_MESSAGE", "PUBLIC_REPLY"] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { kind: true, createdAt: true, id: true },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id, status: r.status, createdAt: r.createdAt,
    awaitingResponse: ticketAwaitingResponse(r, r.messages),
  }));
}

export interface TicketSettings {
  enabled: boolean;
  /** Client Form Integration (checked by default): client-side
   *  website forms create tickets + ticket emails. Off: those forms
   *  still do their own job but create no ticket; staff Create
   *  Ticket still works. enabled=false refuses every new ticket. */
  clientFormIntegration: boolean;
  /** Where new-ticket / reply alerts for staff are sent. Empty =
   *  fall back to the earliest ADMIN account's email (see
   *  effectiveAdminEmail) so notifications still go out. */
  adminNotificationEmail: string;
  /** From address for ticket/form emails. Empty = use the shared
   *  Admin > Notifications > Notification Email From. A saved
   *  address here overrides it for ticket mail only. */
  fromEmail: string;
  fromName: string;
  /** Email logo: "default" = site logo (Template > Logo, else the
   *  shipped TownHall logo); "custom" = uploaded ticket email logo. */
  emailLogoMode: "default" | "custom";
  emailLogoUrl: string;
  /** Email signature (sanitized HTML, variables allowed), appended
   *  to every ticket/form email, HTML and plain-text alike. */
  signature: string;
  notifyAdminOnCreate: boolean;
  notifyRequesterOnCreate: boolean;
  notifyRequesterOnReply: boolean;
  autoReplyEnabled: boolean;
  allowPublicSubmissions: boolean;
  referencePrefix: string;
  departments: string[];
  defaultDepartment: string;
  defaultPriority: TicketPriority;
  defaultStatus: TicketStatus;
  slaFirstResponseHours: number;
  slaResolutionHours: number;
  autoReplySubject: string;
  autoReplyBody: string;
  adminNotificationSubject: string;
  requesterConfirmationSubject: string;
  replyNotificationSubject: string;
  /** Editable subject+body+toggle for EVERY ticket email type
   *  (Ticket System Settings > Email Templates, TinyMCE bodies).
   *  The legacy fields above are kept in sync with these. */
  emailTemplates: Record<TicketEmailType, TicketEmailTemplate>;
}

export const TICKET_EMAIL_TYPES = [
  "adminNewTicket", "requesterConfirmation", "requesterReply",
  "statusChange", "adminRequesterReply", "adminAssignment",
] as const;
export type TicketEmailType = (typeof TICKET_EMAIL_TYPES)[number];
export interface TicketEmailTemplate {
  enabled: boolean;
  subject: string;
  /** Sanitized HTML (TinyMCE). Plain-text fallback is derived. */
  body: string;
}

export const DEFAULT_TICKET_SETTINGS: TicketSettings = {
  enabled: true,
  clientFormIntegration: true,
  adminNotificationEmail: "",
  fromEmail: "",
  fromName: "",
  emailLogoMode: "default",
  emailLogoUrl: "",
  signature: "<p>Thank you,<br>{site_name} Support</p>",
  notifyAdminOnCreate: true,
  notifyRequesterOnCreate: true,
  notifyRequesterOnReply: true,
  autoReplyEnabled: true,
  allowPublicSubmissions: true,
  referencePrefix: "TH-",
  departments: [
    "General Support", "Account Help", "Technical Support",
    "Billing", "Moderation",
  ],
  defaultDepartment: "General Support",
  defaultPriority: "NORMAL",
  defaultStatus: "OPEN",
  slaFirstResponseHours: 24,
  slaResolutionHours: 72,
  autoReplySubject: "We received your request [{ticket_reference}]",
  autoReplyBody:
    "Hello {requester_name},\n\nThank you for contacting us. Your support ticket " +
    "{ticket_reference} has been created and our team will reply as soon as " +
    "possible. Please keep your reference number for your records.\n\n" +
    "Subject: {subject}\nDepartment: {department}\nPriority: {priority}",
  adminNotificationSubject: "New support ticket [{ticket_reference}] {subject}",
  requesterConfirmationSubject: "Your support ticket [{ticket_reference}] {subject}",
  replyNotificationSubject: "Reply to your support ticket [{ticket_reference}] {subject}",
  emailTemplates: {
    adminNewTicket: {
      enabled: true,
      subject: "New support ticket [{ticket_reference}] {subject}",
      body: "<p>A new support ticket was submitted through <strong>{form_name}</strong> on {site_name}.</p>" +
        "<p>{form_data}</p>" +
        '<p><a href="{ticket_url}">Open this ticket in List Tickets</a></p>' +
        "<p>Replying to this email replies to {requester_name} &lt;{requester_email}&gt;.</p>",
    },
    requesterConfirmation: {
      enabled: true,
      subject: "We received your request [{ticket_reference}]",
      body: "<p>Hello {requester_name},</p>" +
        "<p>Thank you for contacting {site_name}. Your support ticket <strong>{ticket_reference}</strong> has been created and our team will reply as soon as possible. Please keep your reference number for your records.</p>" +
        "<p>{form_data}</p>",
    },
    requesterReply: {
      enabled: true,
      subject: "Reply to your support ticket [{ticket_reference}] {subject}",
      body: "<p>Hello {requester_name},</p>" +
        "<p>There is a reply to your support ticket <strong>{ticket_reference}</strong> ({subject}). Its status is now <strong>{status}</strong>.</p>" +
        "<blockquote>{message}</blockquote>" +
        "<p>To reply, use the reply form on the support page with your reference number and email address, or reply to this email.</p>",
    },
    statusChange: {
      enabled: true,
      subject: "Your support ticket [{ticket_reference}] is now {status}",
      body: "<p>Hello {requester_name},</p>" +
        "<p>The status of your support ticket <strong>{ticket_reference}</strong> ({subject}) changed from <strong>{previous_status}</strong> to <strong>{status}</strong>.</p>" +
        "<p>{form_data}</p>",
    },
    adminRequesterReply: {
      enabled: true,
      subject: "Member reply on ticket [{ticket_reference}] {subject}",
      body: "<p>{requester_name} &lt;{requester_email}&gt; replied to support ticket <strong>{ticket_reference}</strong> ({subject}), now <strong>{status}</strong>.</p>" +
        "<blockquote>{message}</blockquote>" +
        '<p><a href="{ticket_url}">Open this ticket in List Tickets</a></p>',
    },
    adminAssignment: {
      enabled: true,
      subject: "Ticket assigned to you [{ticket_reference}] {subject}",
      body: "<p>Hello {assignee},</p>" +
        "<p>{assigned_by} assigned support ticket <strong>{ticket_reference}</strong> ({subject}) to you on {site_name}.</p>" +
        "<p><strong>Member:</strong> {requester_name} &lt;{requester_email}&gt;<br>" +
        "<strong>Department:</strong> {department} &middot; <strong>Category:</strong> {category}<br>" +
        "<strong>Priority:</strong> {priority} &middot; <strong>Status:</strong> {status}</p>" +
        '<p><a href="{ticket_url}">Open this ticket in List Tickets</a></p>',
    },
  },
};

const cleanLine = (v: unknown, max: number): string =>
  (typeof v === "string" ? v : "")
    .replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Plain-text body: strip markup and control characters, cap length. */
export function cleanTicketText(v: unknown, max = 10000): string {
  return (typeof v === "string" ? v : "")
    .replace(/<[^>]*>/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n")
    .trim().slice(0, max);
}

function boolOr(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (v === "true" || v === "1" || v === "on") return true;
  if (v === "false" || v === "0" || v === "off") return false;
  return fallback;
}

function enumOr<T extends string>(
  v: unknown, allowed: readonly T[], fallback: T,
): T {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  return (allowed as readonly string[]).includes(s) ? (s as T) : fallback;
}

function hoursOr(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 && n <= 24 * 365
    ? Math.round(n) : fallback;
}

export function sanitizeDepartments(v: unknown): string[] {
  const raw = Array.isArray(v)
    ? v
    : typeof v === "string" ? v.split(/[\n,]/) : [];
  const out: string[] = [];
  for (const item of raw) {
    const name = cleanLine(item, 80);
    if (name && !out.some((d) => d.toLowerCase() === name.toLowerCase())) {
      out.push(name);
    }
    if (out.length >= 24) break;
  }
  return out.length ? out : [...DEFAULT_TICKET_SETTINGS.departments];
}

/** Merge stored/admin-supplied settings over the defaults, safely. */
export function sanitizeTicketSettings(
  input: unknown,
  base: TicketSettings = DEFAULT_TICKET_SETTINGS,
): TicketSettings {
  const x = (input && typeof input === "object" && !Array.isArray(input))
    ? input as Record<string, unknown> : {};
  const departments = x.departments === undefined
    ? [...base.departments] : sanitizeDepartments(x.departments);
  const defaultDepartmentRaw = cleanLine(
    x.defaultDepartment ?? base.defaultDepartment, 80);
  const defaultDepartment = departments.find(
    (d) => d.toLowerCase() === defaultDepartmentRaw.toLowerCase(),
  ) ?? departments[0];
  const prefixRaw = cleanLine(x.referencePrefix ?? base.referencePrefix, 12)
    .replace(/[^A-Za-z0-9_-]/g, "");
  const adminEmail = cleanLine(
    x.adminNotificationEmail ?? base.adminNotificationEmail, 254).toLowerCase();
  const fromEmailRaw = cleanLine(
    x.fromEmail ?? base.fromEmail, 254).toLowerCase();
  const fromName = cleanLine(x.fromName ?? base.fromName, 80)
    .replace(/[<>"]/g, "");
  const template = (v: unknown, fallback: string, max: number) => {
    const t = cleanTicketText(v, max);
    return t || fallback;
  };
  /* Email templates: new shape wins; legacy subject/body/toggle
     fields (pre-2026-12-19 settings) are migrated into it. Bodies
     are TinyMCE HTML, allowlist-sanitized server-side here so a
     crafted settings payload can never store scripts/handlers. */
  const rawTemplates = (x.emailTemplates && typeof x.emailTemplates === "object" &&
      !Array.isArray(x.emailTemplates))
    ? x.emailTemplates as Record<string, unknown> : {};
  const legacyBody = (v: unknown, fallback: string) => {
    const raw = typeof v === "string" ? v.slice(0, 20000) : "";
    return raw.trim() ? sanitizeBlogHtml(raw) : fallback;
  };
  const emailTemplates = {} as Record<TicketEmailType, TicketEmailTemplate>;
  for (const type of TICKET_EMAIL_TYPES) {
    const baseT = base.emailTemplates[type];
    const raw = (rawTemplates[type] && typeof rawTemplates[type] === "object")
      ? rawTemplates[type] as Record<string, unknown> : {};
    emailTemplates[type] = {
      enabled: boolOr(raw.enabled, baseT.enabled),
      subject: template(raw.subject, baseT.subject, 200),
      body: legacyBody(raw.body, baseT.body),
    };
  }
  /* Brian 2026-12-19 ("Requester" -> "Member" on ticket pages): a
     saved copy of the exact former default admin-reply subject is
     renamed with the default; a customised subject is left alone. */
  if (emailTemplates.adminRequesterReply.subject ===
      "Requester reply on ticket [{ticket_reference}] {subject}") {
    emailTemplates.adminRequesterReply.subject =
      DEFAULT_TICKET_SETTINGS.emailTemplates.adminRequesterReply.subject;
  }
  if (!Object.keys(rawTemplates).length) {
    // Migrate legacy fields when no template object was supplied.
    emailTemplates.adminNewTicket.enabled = boolOr(
      x.notifyAdminOnCreate, emailTemplates.adminNewTicket.enabled);
    emailTemplates.adminNewTicket.subject = template(
      x.adminNotificationSubject, emailTemplates.adminNewTicket.subject, 200);
    emailTemplates.requesterConfirmation.enabled = boolOr(
      x.notifyRequesterOnCreate ?? x.autoReplyEnabled,
      emailTemplates.requesterConfirmation.enabled);
    emailTemplates.requesterConfirmation.subject = template(
      x.autoReplySubject ?? x.requesterConfirmationSubject,
      emailTemplates.requesterConfirmation.subject, 200);
    if (typeof x.autoReplyBody === "string" && x.autoReplyBody.trim()) {
      emailTemplates.requesterConfirmation.body =
        legacyBody(x.autoReplyBody, emailTemplates.requesterConfirmation.body);
    }
    emailTemplates.requesterReply.enabled = boolOr(
      x.notifyRequesterOnReply, emailTemplates.requesterReply.enabled);
    emailTemplates.requesterReply.subject = template(
      x.replyNotificationSubject, emailTemplates.requesterReply.subject, 200);
  }
  return {
    enabled: boolOr(x.enabled, base.enabled),
    clientFormIntegration: boolOr(
      x.clientFormIntegration, base.clientFormIntegration),
    adminNotificationEmail: adminEmail && isValidEmail(adminEmail)
      ? adminEmail : "",
    fromEmail: fromEmailRaw && isValidEmail(fromEmailRaw) ? fromEmailRaw : "",
    fromName,
    emailLogoMode:
      (x.emailLogoMode ?? base.emailLogoMode) === "custom" &&
      /^\/uploads\/ticket-logo\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(
        cleanLine(x.emailLogoUrl ?? base.emailLogoUrl, 300))
        ? "custom" : "default",
    emailLogoUrl: /^\/uploads\/ticket-logo\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(
      cleanLine(x.emailLogoUrl ?? base.emailLogoUrl, 300))
      ? cleanLine(x.emailLogoUrl ?? base.emailLogoUrl, 300) : "",
    signature: sanitizeBlogHtml(
      String(x.signature ?? base.signature ?? "").slice(0, 10000)),
    notifyAdminOnCreate: emailTemplates.adminNewTicket.enabled,
    notifyRequesterOnCreate: emailTemplates.requesterConfirmation.enabled,
    notifyRequesterOnReply: emailTemplates.requesterReply.enabled,
    autoReplyEnabled: emailTemplates.requesterConfirmation.enabled,
    allowPublicSubmissions: boolOr(
      x.allowPublicSubmissions, base.allowPublicSubmissions),
    referencePrefix: prefixRaw || DEFAULT_TICKET_SETTINGS.referencePrefix,
    departments,
    defaultDepartment,
    defaultPriority: enumOr(
      x.defaultPriority ?? base.defaultPriority,
      TICKET_PRIORITIES, base.defaultPriority),
    defaultStatus: enumOr(
      x.defaultStatus ?? base.defaultStatus,
      TICKET_STATUSES, base.defaultStatus),
    slaFirstResponseHours: hoursOr(
      x.slaFirstResponseHours ?? base.slaFirstResponseHours,
      base.slaFirstResponseHours),
    slaResolutionHours: hoursOr(
      x.slaResolutionHours ?? base.slaResolutionHours,
      base.slaResolutionHours),
    autoReplySubject: emailTemplates.requesterConfirmation.subject,
    autoReplyBody: emailTemplates.requesterConfirmation.body,
    adminNotificationSubject: emailTemplates.adminNewTicket.subject,
    requesterConfirmationSubject: emailTemplates.requesterConfirmation.subject,
    replyNotificationSubject: emailTemplates.requesterReply.subject,
    emailTemplates,
  };
}

export async function getTicketSettings(): Promise<TicketSettings> {
  const row = await prisma.siteSetting
    .findUnique({ where: { key: TICKET_SETTINGS_KEY } }).catch(() => null);
  if (!row) return { ...DEFAULT_TICKET_SETTINGS };
  try {
    return sanitizeTicketSettings(JSON.parse(row.value));
  } catch {
    return { ...DEFAULT_TICKET_SETTINGS };
  }
}

export async function saveTicketSettings(
  settings: TicketSettings,
): Promise<TicketSettings> {
  const clean = sanitizeTicketSettings(settings);
  await prisma.siteSetting.upsert({
    where: { key: TICKET_SETTINGS_KEY },
    create: { key: TICKET_SETTINGS_KEY, value: JSON.stringify(clean) },
    update: { value: JSON.stringify(clean) },
  });
  return clean;
}

/**
 * The admin email ticket notifications actually go to: the address in
 * Ticket System Settings, or — until one is saved — the earliest
 * active ADMIN account, so a fresh install still notifies somebody.
 */
export async function effectiveAdminEmail(
  settings: TicketSettings,
): Promise<{ email: string; isFallback: boolean }> {
  if (settings.adminNotificationEmail) {
    return { email: settings.adminNotificationEmail, isFallback: false };
  }
  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN", status: "ACTIVE" },
    orderBy: { id: "asc" }, select: { email: true },
  }).catch(() => null);
  return {
    email: admin && isValidEmail(admin.email) ? admin.email.toLowerCase() : "",
    isFallback: true,
  };
}

/**
 * The From address ticket/form emails actually go out from
 * (Brian 2026-12-19 system-email default): the Ticket System
 * Settings From email when a valid one is saved (ticket/form mail
 * and the newsletter reply only), otherwise the system email from
 * Admin > Notifications (then MAIL_FROM, then the
 * installer/administrator email — see lib/mail.ts getSystemFrom).
 * A blank or invalid ticket From therefore falls back to the
 * system email; null only when no usable address exists at all.
 */
export async function effectiveTicketFrom(
  settings: TicketSettings,
): Promise<{ from: NotificationFrom | null; isOverride: boolean }> {
  if (settings.fromEmail && isValidEmail(settings.fromEmail)) {
    return {
      from: {
        email: settings.fromEmail.trim().toLowerCase(),
        name: settings.fromName || "TownHall",
        source: "ticket-settings" as const,
      },
      isOverride: true,
    };
  }
  return { from: await getNotificationFrom().catch(() => null), isOverride: false };
}

/** TH-0001 style reference from the configured prefix + ticket id. */
export function ticketReference(prefix: string, id: number): string {
  return `${prefix}${String(id).padStart(4, "0")}`;
}

/**
 * Anonymous ticket-reply token (security audit 2026-12-22). The
 * reference is sequential and the requester email is often known,
 * so reference+email alone let anyone inject replies impersonating
 * the requester. Each ticket now carries an unguessable token
 * (sha256 at rest) delivered in the requester emails; the public
 * reply form requires it. Signed-in owners reply via My Tickets
 * and do not need it. Staff replies/status emails rotate it, which
 * also gives legacy tickets (null hash) a token.
 */
export function newTicketReplyToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: createHash("sha256").update(token).digest("hex") };
}

export function ticketReplyTokenMatches(
  storedHash: string | null | undefined, presented: string,
): boolean {
  if (!storedHash || !presented || presented.length > 200) return false;
  const hash = createHash("sha256").update(presented).digest("hex");
  const a = Buffer.from(hash), b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function rotateTicketReplyToken(ticketId: number): Promise<string> {
  const { token, hash } = newTicketReplyToken();
  await prisma.supportTicket.update({
    where: { id: ticketId }, data: { replyTokenHash: hash } as never,
  }).catch(() => undefined);
  return token;
}

export function ticketReplyUrl(
  req: Request | null | undefined, reference: string, token: string,
): string {
  const path = `/support.html#ticket-reply&reference=${encodeURIComponent(reference)}&token=${encodeURIComponent(token)}`;
  return siteUrl(req ?? null, path) || `${BASE_PATH}${path}`;
}

export interface TicketInput {
  requesterName: string;
  requesterEmail: string;
  requesterPhone?: string;
  subject: string;
  description: string;
  department?: string;
  category?: string;
  priority?: string;
  status?: string;
  source?: string;
  assigneeId?: number | null;
  internalNote?: string;
  formData?: Record<string, string>;
  pageUrl?: string;
}

/** Validate + normalise a create-ticket payload. Throws ApiError(400). */
export function validateTicketInput(
  body: Record<string, unknown>,
  settings: TicketSettings,
  opts: { staff?: boolean } = {},
): Required<Omit<TicketInput, "assigneeId" | "formData" | "pageUrl">> & {
  assigneeId: number | null;
  formData: Record<string, string>;
  pageUrl: string;
} {
  const requesterName = cleanLine(body.requesterName ?? body.name, 120);
  const requesterEmail = cleanLine(
    body.requesterEmail ?? body.email, 191).toLowerCase();
  const subject = cleanLine(body.subject, 191);
  const description = cleanTicketText(body.description ?? body.message);
  if (!requesterName) throw new ApiError(400, "Your name is required");
  if (!isValidEmail(requesterEmail)) {
    throw new ApiError(400, "A valid email address is required");
  }
  if (!subject) throw new ApiError(400, "A subject is required");
  if (!description) throw new ApiError(400, "Please describe your request");
  const departmentRaw = cleanLine(body.department, 80);
  const department = settings.departments.find(
    (d) => d.toLowerCase() === departmentRaw.toLowerCase(),
  ) ?? settings.defaultDepartment;
  const categoryRaw = cleanLine(body.category, 80);
  const category = (TICKET_CATEGORIES as readonly string[]).find(
    (c) => c.toLowerCase() === categoryRaw.toLowerCase(),
  ) ?? "General Question";
  const sourceRaw = cleanLine(body.source, 40).toLowerCase();
  const source = (TICKET_SOURCES as readonly string[]).includes(sourceRaw)
    ? sourceRaw : "support-page";
  if (!opts.staff && source === "admin") {
    throw new ApiError(400, "Invalid source");
  }
  const formData: Record<string, string> = {};
  if (body.formData && typeof body.formData === "object" &&
      !Array.isArray(body.formData)) {
    for (const [k, v] of Object.entries(
      body.formData as Record<string, unknown>).slice(0, 20)) {
      const label = cleanLine(k, 80);
      const value = cleanTicketText(v, 1000);
      if (label && value) formData[label] = value;
    }
  }
  const assigneeRaw = Number(body.assigneeId);
  return {
    requesterName,
    requesterEmail,
    requesterPhone: cleanLine(body.requesterPhone ?? body.phone, 40),
    subject,
    description,
    department,
    category,
    priority: enumOr(body.priority, TICKET_PRIORITIES, settings.defaultPriority),
    status: opts.staff
      ? enumOr(body.status, TICKET_STATUSES, settings.defaultStatus)
      : settings.defaultStatus,
    source,
    assigneeId: opts.staff && Number.isInteger(assigneeRaw) && assigneeRaw > 0
      ? assigneeRaw : null,
    internalNote: opts.staff ? cleanTicketText(body.internalNote, 4000) : "",
    formData,
    pageUrl: cleanLine(body.pageUrl, 500),
  };
}

export interface TicketMailOutcome {
  requester: SendResult | null;
  admin: SendResult | null;
  adminEmail: string;
  /** Human-readable problems (no From set, no admin email, SMTP
   *  failure…) — surfaced to staff / logged; never fatal. */
  problems: string[];
}

type TicketRow = {
  id: number; reference: string; subject: string; description: string;
  status: string; priority: string; department: string; category: string;
  source: string; requesterName: string; requesterEmail: string;
  requesterPhone: string | null; formData: unknown; pageUrl: string | null;
  createdAt: Date;
};

export function titleCase(v: string): string {
  return String(v || "").replace(/_/g, " ").toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Display label for a stored ticket status. The enum value stays
 *  WAITING_ON_REQUESTER (existing rows/filters unchanged); only the
 *  label shown to people reads "Waiting on Member" (Brian
 *  2026-12-19: "Requester" -> "Member" on ticket pages). */
export function ticketStatusLabel(v: string): string {
  return v === "WAITING_ON_REQUESTER" ? "Waiting on Member" : titleCase(v);
}

/** The submitted form data, as labelled lines for the emails. */
export function ticketFormLines(ticket: TicketRow): string[] {
  const lines = [
    `Reference: ${ticket.reference}`,
    `Name: ${ticket.requesterName}`,
    `Email: ${ticket.requesterEmail}`,
  ];
  if (ticket.requesterPhone) lines.push(`Phone: ${ticket.requesterPhone}`);
  lines.push(
    `Subject: ${ticket.subject}`,
    `Department: ${ticket.department}`,
    `Category: ${ticket.category}`,
    `Priority: ${titleCase(ticket.priority)}`,
    `Status: ${ticketStatusLabel(ticket.status)}`,
    `Source: ${ticket.source}`,
  );
  if (ticket.formData && typeof ticket.formData === "object" &&
      !Array.isArray(ticket.formData)) {
    for (const [k, v] of Object.entries(ticket.formData as Record<string, unknown>)) {
      lines.push(`${k}: ${String(v)}`);
    }
  }
  if (ticket.pageUrl) lines.push(`Page: ${ticket.pageUrl}`);
  lines.push("", "Message:", ticket.description);
  return lines;
}

export const TICKET_FORM_NAMES: Record<string, string> = {
  "support-page": "Support page form",
  "report-abuse": "Report Abuse form",
  "account-deactivation": "Account deactivation / deletion form",
  admin: "Admin panel (Create Ticket)",
  "contact-form": "Contact form",
  newsletter: "Newsletter signup form (website footer)",
  other: "Website form",
};

export type TicketTemplateVars = Record<string, string>;

/** Variables available in every ticket email template. */
export function ticketTemplateVars(
  ticket: TicketRow,
  opts: {
    siteName?: string; ticketUrl?: string; message?: string;
    previousStatus?: string; assigneeName?: string; assignedBy?: string;
    replyToken?: string; replyUrl?: string;
  } = {},
): TicketTemplateVars {
  const formData = ticketFormLines(ticket).join("\n");
  return {
    ticket_reference: ticket.reference,
    reference: ticket.reference,
    requester_name: ticket.requesterName,
    name: ticket.requesterName,
    requester_email: ticket.requesterEmail,
    email: ticket.requesterEmail,
    subject: ticket.subject,
    form_name: TICKET_FORM_NAMES[ticket.source] || ticket.source,
    form_data: formData,
    status: ticketStatusLabel(ticket.status),
    new_status: ticketStatusLabel(ticket.status),
    previous_status: opts.previousStatus
      ? ticketStatusLabel(opts.previousStatus)
      : ticketStatusLabel(ticket.status),
    priority: titleCase(ticket.priority),
    ticket_url: opts.ticketUrl || "",
    site_name: opts.siteName || "TownHall",
    department: ticket.department,
    category: ticket.category,
    source: ticket.source,
    message: opts.message ?? ticket.description,
    reply: opts.message ?? "",
    assignee: opts.assigneeName ?? "",
    assigned_by: opts.assignedBy ?? "",
    reply_token: opts.replyToken ?? "",
    reply_url: opts.replyUrl ?? "",
  };
}

const escapeHtmlValue = (v: string): string => v
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * Render one editable email template. The template HTML is
 * allowlist-sanitized; every substituted form value is escaped in
 * the HTML version (so a submitter can never inject markup through
 * a form field) and inserted raw in the plain-text fallback, which
 * is derived from the same template body.
 */
export function renderTicketTemplate(
  template: TicketEmailTemplate,
  vars: TicketTemplateVars,
): { subject: string; html: string; text: string } {
  const substitute = (input: string, html: boolean): string =>
    input.replace(/\{(\w+)\}/g, (m, key: string) => {
      if (vars[key] === undefined) return m;
      if (!html) return vars[key];
      const escaped = escapeHtmlValue(vars[key]);
      // Multi-line values (form data, message) keep their breaks.
      return key === "form_data" || key === "message" || key === "reply"
        ? escaped.replace(/\n/g, "<br>") : escaped;
    });
  const cleanBody = sanitizeBlogHtml(template.body.slice(0, 20000));
  return {
    subject: substitute(cleanTicketText(template.subject, 200), false)
      .replace(/[\r\n]+/g, " ").trim(),
    // Sanitize AGAIN after substitution: an escaped value is safe as
    // text, but a value substituted into an attribute the admin
    // template authored (e.g. href="{subject}") could otherwise
    // become a javascript:/data: link in the sent email.
    html: sanitizeBlogHtml(substitute(cleanBody, true)),
    text: substitute(blogHtmlToText(cleanBody), false),
  };
}

export async function ticketSiteName(): Promise<string> {
  const row = await prisma.siteSetting
    .findUnique({ where: { key: "site_name" } }).catch(() => null);
  return row?.value?.trim() || "TownHall";
}

const TICKET_FOOTER =
  "This email was sent by the TownHall support ticket system. " +
  "Please keep your ticket reference number for your records.";

/**
 * Absolute URL of the custom ticket email logo, or null to use the
 * default site logo. Built from the trusted origin (APP_URL /
 * verified host), never from request input.
 */
export function ticketLogoUrl(
  settings: TicketSettings, origin?: string | null,
): string | null {
  if (settings.emailLogoMode !== "custom" || !settings.emailLogoUrl) return null;
  const base = (origin || process.env.APP_URL || process.env.SITE_URL || "")
    .replace(/\/$/, "");
  return base ? `${base}${settings.emailLogoUrl}` : settings.emailLogoUrl;
}

/** Append the signature (variables substituted, values escaped) to a
 *  rendered template, HTML and plain-text alike. */
export function appendTicketSignature(
  rendered: { subject: string; html: string; text: string },
  settings: TicketSettings,
  vars: Record<string, string>,
): { subject: string; html: string; text: string } {
  if (!settings.signature || !blogHtmlToText(settings.signature).trim()) {
    return rendered;
  }
  const sig = renderTicketTemplate(
    { enabled: true, subject: "", body: settings.signature }, vars);
  return {
    subject: rendered.subject,
    html: `${rendered.html}\n${sig.html}`,
    text: `${rendered.text}\n\n${sig.text.trim()}`,
  };
}

async function sendTicketTemplateEmail(opts: {
  type: TicketEmailType;
  ticket: TicketRow;
  settings: TicketSettings;
  to: string;
  replyTo?: string | null;
  req?: Request | null;
  ticketUrl: string;
  message?: string;
  previousStatus?: string;
  assigneeName?: string;
  assignedBy?: string;
  linkLabel?: string;
  replyToken?: string;
}): Promise<SendResult | null> {
  const template = opts.settings.emailTemplates[opts.type];
  if (!template.enabled) return null;
  const vars = ticketTemplateVars(opts.ticket, {
    siteName: await ticketSiteName(),
    ticketUrl: opts.ticketUrl,
    message: opts.message,
    previousStatus: opts.previousStatus,
    assigneeName: opts.assigneeName,
    assignedBy: opts.assignedBy,
    replyToken: opts.replyToken,
    replyUrl: opts.replyToken
      ? ticketReplyUrl(opts.req, opts.ticket.reference, opts.replyToken)
      : undefined,
  });
  let rendered = appendTicketSignature(
    renderTicketTemplate(template, vars), opts.settings, vars);
  if (opts.replyToken && vars.reply_url &&
      !rendered.text.includes(opts.replyToken)) {
    // Always deliver the reply link to the requester, even when an
    // admin-edited template does not use {reply_url}.
    rendered = {
      ...rendered,
      text: `${rendered.text}\n\nTo reply to this ticket, use this private link (keep it to yourself): ${vars.reply_url}`,
      html: `${rendered.html}<p>To reply to this ticket, use this private link (keep it to yourself): <a href="${vars.reply_url}">${vars.reply_url}</a></p>`,
    };
  }
  const { from } = await effectiveTicketFrom(opts.settings);
  if (!from) {
    return {
      sent: 0, failed: 0, transport: null,
      skipped: "No system email is set in Admin > Notifications and no " +
        "administrator account email is available, so no email was sent.",
      errors: [],
    };
  }
  return sendMail({
    from,
    to: [opts.to],
    subject: rendered.subject,
    text: rendered.text,
    bodyHtml: rendered.html,
    replyTo: opts.replyTo || null,
    origin: opts.req ? siteUrl(opts.req, "/")?.replace(/\/$/, "") : null,
    logoUrl: ticketLogoUrl(opts.settings,
      opts.req ? siteUrl(opts.req, "/")?.replace(/\/$/, "") : null),
    linkUrl: /^https?:\/\//i.test(opts.ticketUrl) ? opts.ticketUrl : null,
    linkLabel: opts.linkLabel || "Open Ticket",
    footerText: TICKET_FOOTER,
  });
}

function adminTicketUrl(ticket: TicketRow, req?: Request | null): string {
  return siteUrl(req ?? null, `/admin/tickets.html?ticket=${ticket.id}`) ||
    `${BASE_PATH}/admin/tickets.html?ticket=${ticket.id}`;
}
function requesterTicketUrl(req?: Request | null): string {
  return siteUrl(req ?? null, "/support.html#support-contact") ||
    `${BASE_PATH}/support.html#support-contact`;
}

/**
 * Email a new ticket to BOTH the submitter (requesterConfirmation
 * template) and the admin address in Ticket System Settings
 * (adminNewTicket template), each with the form data; Reply-To
 * points at the other party. Never throws.
 */
export async function emailNewTicket(
  ticket: TicketRow,
  settings: TicketSettings,
  req?: Request | null,
  opts: { emailRequester?: boolean; replyToken?: string } = {},
): Promise<TicketMailOutcome> {
  const problems: string[] = [];
  const { email: adminEmail } = await effectiveAdminEmail(settings);
  let requester: SendResult | null = null;
  let admin: SendResult | null = null;

  // Newsletter signups suppress this copy: the subscriber instead
  // receives the Newsletter Settings reply (lib/newsletter.ts),
  // while the admin copy below still goes out from these settings.
  if (opts.emailRequester !== false &&
      settings.emailTemplates.requesterConfirmation.enabled) {
    requester = await sendTicketTemplateEmail({
      type: "requesterConfirmation", ticket, settings,
      to: ticket.requesterEmail, replyTo: adminEmail || null, req,
      ticketUrl: requesterTicketUrl(req), linkLabel: "Contact Support",
      replyToken: opts.replyToken,
    }).catch((e: unknown) => {
      problems.push(`Member email failed: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    });
    if (requester && requester.sent === 0) {
      problems.push(requester.skipped ||
        `Member email was not sent (${requester.errors.join("; ") || "unknown error"})`);
    }
  }

  if (settings.emailTemplates.adminNewTicket.enabled) {
    if (!adminEmail) {
      problems.push(
        "No admin notification email is set in Ticket System Settings " +
        "(and no active admin account was found), so the admin copy was not sent.");
    } else {
      admin = await sendTicketTemplateEmail({
        type: "adminNewTicket", ticket, settings,
        to: adminEmail, replyTo: ticket.requesterEmail, req,
        ticketUrl: adminTicketUrl(ticket, req),
        linkLabel: "Open List Tickets",
      }).catch((e: unknown) => {
        problems.push(`Admin email failed: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      });
      if (admin && admin.sent === 0) {
        problems.push(admin.skipped ||
          `Admin email was not sent (${admin.errors.join("; ") || "unknown error"})`);
      }
    }
  }
  for (const p of problems) console.error(`[tickets] ${ticket.reference}: ${p}`);
  return { requester, admin, adminEmail, problems };
}

/** Email a public staff reply to the member (requesterReply
 *  template). Never throws. */
export async function emailTicketReply(
  ticket: TicketRow,
  replyBody: string,
  settings: TicketSettings,
  req?: Request | null,
): Promise<SendResult | null> {
  if (!settings.emailTemplates.requesterReply.enabled) return null;
  const { email: adminEmail } = await effectiveAdminEmail(settings);
  const replyToken = await rotateTicketReplyToken(ticket.id);
  const result = await sendTicketTemplateEmail({
    type: "requesterReply", ticket, settings,
    to: ticket.requesterEmail, replyTo: adminEmail || null, req,
    ticketUrl: requesterTicketUrl(req), message: replyBody,
    linkLabel: "Contact Support", replyToken,
  }).catch((e: unknown) => {
    console.error(`[tickets] ${ticket.reference} reply email failed:`,
      e instanceof Error ? e.message : e);
    return null;
  });
  if (result && result.sent === 0) {
    console.error(`[tickets] ${ticket.reference} reply email not sent:`,
      result.skipped || result.errors.join("; "));
  }
  return result;
}

/** Email the member when staff change a ticket's status
 *  (statusChange template). Never throws. */
export async function emailTicketStatusChange(
  ticket: TicketRow,
  previousStatus: string,
  settings: TicketSettings,
  req?: Request | null,
): Promise<SendResult | null> {
  if (!settings.emailTemplates.statusChange.enabled) return null;
  if (previousStatus === ticket.status) return null;
  const { email: adminEmail } = await effectiveAdminEmail(settings);
  const replyToken = await rotateTicketReplyToken(ticket.id);
  const result = await sendTicketTemplateEmail({
    type: "statusChange", ticket, settings,
    to: ticket.requesterEmail, replyTo: adminEmail || null, req,
    ticketUrl: requesterTicketUrl(req), previousStatus,
    linkLabel: "Contact Support", replyToken,
  }).catch((e: unknown) => {
    console.error(`[tickets] ${ticket.reference} status email failed:`,
      e instanceof Error ? e.message : e);
    return null;
  });
  if (result && result.sent === 0) {
    console.error(`[tickets] ${ticket.reference} status email not sent:`,
      result.skipped || result.errors.join("; "));
  }
  return result;
}

/** Email the admin address when the member replies
 *  (adminRequesterReply template). Never throws. */
export async function emailAdminRequesterReply(
  ticket: TicketRow,
  replyBody: string,
  settings: TicketSettings,
  req?: Request | null,
): Promise<{ result: SendResult | null; adminEmail: string; problems: string[] }> {
  const problems: string[] = [];
  const { email: adminEmail } = await effectiveAdminEmail(settings);
  if (!settings.emailTemplates.adminRequesterReply.enabled) {
    return { result: null, adminEmail, problems };
  }
  if (!adminEmail) {
    problems.push(
      "No admin notification email is set in Ticket System Settings, " +
      "so the member-reply notification was not sent.");
    return { result: null, adminEmail, problems };
  }
  const result = await sendTicketTemplateEmail({
    type: "adminRequesterReply", ticket, settings,
    to: adminEmail, replyTo: ticket.requesterEmail, req,
    ticketUrl: adminTicketUrl(ticket, req), message: replyBody,
    linkLabel: "Open List Tickets",
  }).catch((e: unknown) => {
    problems.push(`Admin reply notification failed: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  });
  if (result && result.sent === 0) {
    problems.push(result.skipped ||
      `Admin reply notification was not sent (${result.errors.join("; ") || "unknown error"})`);
  }
  for (const p of problems) console.error(`[tickets] ${ticket.reference}: ${p}`);
  return { result, adminEmail, problems };
}

/** Email the admin a ticket was just assigned to (adminAssignment
 *  template, Brian 2026-12-19 — the Assign / Change Assignment
 *  button on List Tickets). Sent to that admin's own account email,
 *  not the shared admin notification address; unassigning sends
 *  nothing (the caller only invokes this for a new assignee).
 *  Never throws. */
export async function emailTicketAssignment(
  ticket: TicketRow,
  assignee: { name: string; email: string },
  assignedBy: string,
  settings: TicketSettings,
  req?: Request | null,
): Promise<{ result: SendResult | null; problems: string[] }> {
  const problems: string[] = [];
  if (!settings.emailTemplates.adminAssignment.enabled) {
    return { result: null, problems };
  }
  if (!isValidEmail(assignee.email)) {
    problems.push(
      "The assigned admin has no valid email address, so the " +
      "assignment notification was not sent.");
    return { result: null, problems };
  }
  const result = await sendTicketTemplateEmail({
    type: "adminAssignment", ticket, settings,
    to: assignee.email.toLowerCase(), replyTo: ticket.requesterEmail, req,
    ticketUrl: adminTicketUrl(ticket, req),
    assigneeName: assignee.name, assignedBy,
    linkLabel: "Open List Tickets",
  }).catch((e: unknown) => {
    problems.push(`Assignment email failed: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  });
  if (result && result.sent === 0) {
    problems.push(result.skipped ||
      `Assignment email was not sent (${result.errors.join("; ") || "unknown error"})`);
  }
  for (const problem of problems) {
    console.error(`[tickets] ${ticket.reference}: ${problem}`);
  }
  return { result, problems };
}

export interface CreatedTicket {
  ticket: TicketRow & Record<string, unknown>;
  mail: TicketMailOutcome;
}

/**
 * Create a ticket (+ its first message, + optional staff internal
 * note), then email submitter and admin. The ticket row is committed
 * before any mail is attempted.
 */
export async function createTicket(opts: {
  body: Record<string, unknown>;
  settings?: TicketSettings;
  staff?: boolean;
  requesterUserId?: number | null;
  createdById?: number | null;
  createdByName?: string;
  req?: Request | null;
  /** False = do not send the member-confirmation template (the
   *  caller sends its own reply, e.g. the newsletter welcome). The
   *  admin notification is unaffected. */
  emailRequester?: boolean;
  /** Skip validation overrides (server-side form hooks pass a
   *  pre-built body; validation still runs). */
}): Promise<CreatedTicket> {
  const settings = opts.settings ?? await getTicketSettings();
  if (!settings.enabled) {
    throw new ApiError(503, "The support ticket system is currently switched off");
  }
  if (!opts.staff && !settings.clientFormIntegration) {
    throw new ApiError(503,
      "Support tickets from website forms are currently switched off");
  }
  const input = validateTicketInput(opts.body, settings, { staff: opts.staff });
  if (input.assigneeId) {
    const assignee = await prisma.user.findUnique({
      where: { id: input.assigneeId }, select: { id: true, role: true, status: true },
    }).catch(() => null);
    if (!assignee || assignee.status !== "ACTIVE" ||
        !["ADMIN", "BOARD", "MODERATOR"].includes(assignee.role)) {
      throw new ApiError(400, "Assignee must be an active admin, board member or moderator");
    }
  }
  const now = new Date();
  const reply = newTicketReplyToken();
  const created = await prisma.supportTicket.create({
    data: {
      // Temporary unique reference; replaced with prefix+id below in
      // the same request (the id is what makes it sequential).
      reference: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      subject: input.subject,
      description: input.description,
      status: input.status as never,
      priority: input.priority as never,
      department: input.department,
      category: input.category,
      source: input.source,
      requesterName: input.requesterName,
      requesterEmail: input.requesterEmail,
      requesterPhone: input.requesterPhone || null,
      requesterUserId: opts.requesterUserId ?? null,
      replyTokenHash: reply.hash,
      assigneeId: input.assigneeId,
      createdById: opts.createdById ?? null,
      formData: Object.keys(input.formData).length ? input.formData : undefined,
      pageUrl: input.pageUrl || null,
      ipAddress: opts.req ? clientIp(opts.req).slice(0, 64) : null,
      lastReplyAt: now,
      resolvedAt: input.status === "RESOLVED" ? now : null,
      closedAt: input.status === "CLOSED" ? now : null,
      messages: {
        create: [
          {
            kind: "REQUESTER_MESSAGE" as never,
            authorId: opts.requesterUserId ?? null,
            authorName: input.requesterName,
            authorEmail: input.requesterEmail,
            body: input.description,
          },
          ...(input.internalNote ? [{
            kind: "INTERNAL_NOTE" as never,
            authorId: opts.createdById ?? null,
            authorName: opts.createdByName || "Staff",
            body: input.internalNote,
          }] : []),
        ],
      },
    } as never,
  });
  const reference = ticketReference(settings.referencePrefix, created.id);
  const ticket = await prisma.supportTicket.update({
    where: { id: created.id }, data: { reference },
    include: {
      assignee: { select: { id: true, name: true, email: true, role: true, avatar: true } },
      requesterUser: { select: { id: true, name: true, email: true, role: true, avatar: true } },
      createdBy: { select: { id: true, name: true, email: true, role: true, avatar: true } },
      _count: { select: { messages: true } },
    },
  });
  const mail = await emailNewTicket(ticket, settings, opts.req,
    { emailRequester: opts.emailRequester, replyToken: reply.token });
  return { ticket: ticket as never, mail };
}

/** SLA state for list/detail badges. */
export function ticketSla(
  ticket: {
    status: string; createdAt: Date | string;
    firstResponseAt?: Date | string | null;
  },
  settings: TicketSettings,
  now = new Date(),
): { firstResponseDueAt: string; resolutionDueAt: string;
     firstResponseOverdue: boolean; resolutionOverdue: boolean } {
  const created = new Date(ticket.createdAt).getTime();
  const firstDue = created + settings.slaFirstResponseHours * 3600_000;
  const resolutionDue = created + settings.slaResolutionHours * 3600_000;
  const open = ticket.status !== "RESOLVED" && ticket.status !== "CLOSED";
  return {
    firstResponseDueAt: new Date(firstDue).toISOString(),
    resolutionDueAt: new Date(resolutionDue).toISOString(),
    firstResponseOverdue: open && !ticket.firstResponseAt && now.getTime() > firstDue,
    resolutionOverdue: open && now.getTime() > resolutionDue,
  };
}

/** Admin API shape for a ticket row (with relations/messages). */
export function serializeTicket(
  ticket: Record<string, unknown>,
  settings: TicketSettings,
): Record<string, unknown> {
  const requesterAvatar = savedProfilePhoto(
    (ticket.requesterUser as { avatar?: unknown } | null)?.avatar);
  const messages = Array.isArray(ticket.messages)
    ? (ticket.messages as Record<string, unknown>[]).map((m) => ({
        id: m.id, kind: m.kind, body: m.body,
        authorId: m.authorId ?? null, authorName: m.authorName,
        authorEmail: m.authorEmail ?? null,
        /* Author's profile picture for the reply head (Brian
           2026-12-19): only a saved photo that passes the same
           validation as every other profile-photo surface
           (uploads/site images/https — never javascript:/data: or
           the faded default itself), else null and the client
           paints the faded default. Member messages sent
           without an account link fall back to the ticket
           member's own photo. */
        authorAvatar: savedProfilePhoto(
          (m.author as { avatar?: unknown } | null)?.avatar) ??
          (m.kind === "REQUESTER_MESSAGE" ? requesterAvatar : null),
        emailedToRequester: m.emailedToRequester ?? null,
        createdAt: m.createdAt,
      }))
    : undefined;
  return {
    id: ticket.id,
    reference: ticket.reference,
    subject: ticket.subject,
    description: ticket.description,
    status: ticket.status,
    priority: ticket.priority,
    department: ticket.department,
    category: ticket.category,
    source: ticket.source,
    requesterName: ticket.requesterName,
    requesterEmail: ticket.requesterEmail,
    requesterPhone: ticket.requesterPhone ?? null,
    requesterUserId: ticket.requesterUserId ?? null,
    requesterUser: ticket.requesterUser ?? null,
    assigneeId: ticket.assigneeId ?? null,
    assignee: ticket.assignee ?? null,
    createdById: ticket.createdById ?? null,
    createdBy: ticket.createdBy ?? null,
    formData: ticket.formData ?? null,
    pageUrl: ticket.pageUrl ?? null,
    firstResponseAt: ticket.firstResponseAt ?? null,
    resolvedAt: ticket.resolvedAt ?? null,
    closedAt: ticket.closedAt ?? null,
    lastReplyAt: ticket.lastReplyAt ?? null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    messageCount: (ticket._count as { messages?: number } | undefined)
      ?.messages ?? (messages ? messages.length : undefined),
    sla: ticketSla(ticket as never, settings),
    ...(messages ? { messages } : {}),
  };
}

export const TICKET_INCLUDE = {
  assignee: { select: { id: true, name: true, email: true, role: true, avatar: true } },
  requesterUser: { select: { id: true, name: true, email: true, role: true, avatar: true } },
  createdBy: { select: { id: true, name: true, email: true, role: true, avatar: true } },
  _count: { select: { messages: true } },
} as const;

/** Ticket detail include: relations plus every message with its
 *  author's profile photo, so reply heads can show the picture
 *  left of the name (serializeTicket validates the URL). */
export const TICKET_DETAIL_INCLUDE = {
  ...TICKET_INCLUDE,
  messages: {
    orderBy: { createdAt: "asc" as const },
    include: { author: { select: { id: true, name: true, avatar: true } } },
  },
} as const;

/* ------------------------------------------------------------------ */
/* Client side: My Tickets (Brian 2026-12-19)                          */
/*                                                                     */
/* A signed-in member sees ONLY their own tickets: linked to their    */
/* account (requesterUserId) or submitted with their account email    */
/* (e.g. through the public support form before signing in). Every    */
/* client query is scoped with memberTicketWhere() and every          */
/* single-ticket action re-checks ownership, answering 404 (never     */
/* 403-with-details) for someone else's ticket so ticket ids cannot   */
/* be probed. Internal notes are staff-only: serializeMemberTicket    */
/* filters them out and never returns staff email addresses, form     */
/* internals, IP/page data or the emailed flags.                      */
/* ------------------------------------------------------------------ */

export interface MemberTicketUser {
  id: number; email: string;
  emailVerifiedAt?: Date | string | null;
}

/**
 * Prisma where fragment scoping a query to the member's own tickets.
 * Email matching requires a VERIFIED address: registration/email
 * change accept an address before ownership is proven, so an
 * unverified account must not claim guest tickets submitted under
 * someone else's email (security audit 2026-12-22).
 */
export function memberTicketWhere(user: MemberTicketUser) {
  return {
    OR: [
      { requesterUserId: user.id },
      ...(user.emailVerifiedAt
        ? [{ requesterEmail: user.email.trim().toLowerCase() }]
        : []),
    ],
  };
}

/** True when this ticket belongs to the signed-in member. */
export function isMemberTicketOwner(
  ticket: { requesterUserId?: unknown; requesterEmail?: unknown },
  user: MemberTicketUser,
): boolean {
  if (ticket.requesterUserId != null &&
      Number(ticket.requesterUserId) === user.id) return true;
  return Boolean(user.emailVerifiedAt) &&
    typeof ticket.requesterEmail === "string" &&
    ticket.requesterEmail.trim().toLowerCase() ===
      user.email.trim().toLowerCase();
}

/** 404 (not 403) for a missing or someone else's ticket. */
export function assertMemberOwnsTicket<T extends {
  requesterUserId?: unknown; requesterEmail?: unknown;
}>(ticket: T | null | undefined, user: MemberTicketUser): T {
  if (!ticket || !isMemberTicketOwner(ticket, user)) {
    throw new ApiError(404, "Ticket not found");
  }
  return ticket;
}

/** List include for My Tickets: assignee name/photo only, and a
 *  message count that excludes internal notes (their very existence
 *  and count are staff-only). */
export const MEMBER_TICKET_INCLUDE = {
  assignee: { select: { id: true, name: true, avatar: true } },
  requesterUser: { select: { id: true, name: true, avatar: true } },
  _count: {
    select: { messages: { where: { kind: { not: "INTERNAL_NOTE" as never } } } },
  },
} as const;

/** Detail include for My Tickets: relations plus messages with the
 *  author's profile photo. Internal notes are filtered out again in
 *  serializeMemberTicket, so they can never reach the client even
 *  if a caller loads them. */
export const MEMBER_TICKET_DETAIL_INCLUDE = {
  ...MEMBER_TICKET_INCLUDE,
  messages: {
    orderBy: { createdAt: "asc" as const },
    include: { author: { select: { id: true, name: true, avatar: true } } },
  },
} as const;

/**
 * Client API shape for a member's own ticket. Deliberately narrower
 * than serializeTicket (admin): no internal notes, no author/staff
 * email addresses, no formData/pageUrl/ipAddress/source internals,
 * no emailed flags, no SLA. Staff public replies carry
 * isEmployee=true so the page can show the "Employee" label under
 * the name (Brian 2026-12-19); member messages never do.
 */
export function serializeMemberTicket(
  ticket: Record<string, unknown>,
): Record<string, unknown> {
  const requesterAvatar = savedProfilePhoto(
    (ticket.requesterUser as { avatar?: unknown } | null)?.avatar);
  const assignee = ticket.assignee as
    { name?: unknown; avatar?: unknown } | null;
  const rawMessages = Array.isArray(ticket.messages)
    ? (ticket.messages as Record<string, unknown>[])
    : undefined;
  const messages = rawMessages
    ?.filter((m) => m.kind !== "INTERNAL_NOTE")
    .map((m) => ({
      id: m.id,
      kind: m.kind,
      body: m.body,
      authorName: m.authorName,
      authorAvatar: savedProfilePhoto(
        (m.author as { avatar?: unknown } | null)?.avatar) ??
        (m.kind === "REQUESTER_MESSAGE" ? requesterAvatar : null),
      isEmployee: m.kind === "PUBLIC_REPLY",
      createdAt: m.createdAt,
    }));
  return {
    id: ticket.id,
    reference: ticket.reference,
    subject: ticket.subject,
    description: ticket.description,
    status: ticket.status,
    statusLabel: ticketStatusLabel(String(ticket.status ?? "")),
    priority: ticket.priority,
    priorityLabel: titleCase(String(ticket.priority ?? "")),
    department: ticket.department,
    category: ticket.category,
    memberName: ticket.requesterName,
    memberEmail: ticket.requesterEmail,
    memberPhone: ticket.requesterPhone ?? null,
    memberAvatar: requesterAvatar,
    assigneeName: assignee && typeof assignee.name === "string"
      ? assignee.name : null,
    assigneeAvatar: savedProfilePhoto(assignee?.avatar),
    firstResponseAt: ticket.firstResponseAt ?? null,
    resolvedAt: ticket.resolvedAt ?? null,
    closedAt: ticket.closedAt ?? null,
    lastReplyAt: ticket.lastReplyAt ?? null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    messageCount: messages
      ? messages.length
      : (ticket._count as { messages?: number } | undefined)?.messages,
    ...(messages ? { messages } : {}),
  };
}
