/** Support ticket system tests. Run: npm run test:tickets
 *  Covers settings/template sanitisation, variable substitution with
 *  form-data escaping, reference numbers, SLA flags, and real ticket
 *  creation + emails through a fake sendmail binary proving BOTH the
 *  submitter and the admin address in Ticket System Settings get the
 *  form data, from the configured From address, with Reply-To set.
 *  No real mail leaves the machine. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { prisma } from "../lib/prisma";
import {
  DEFAULT_TICKET_SETTINGS, sanitizeTicketSettings, validateTicketInput,
  ticketReference, ticketSla, renderTicketTemplate, ticketTemplateVars,
  createTicket, emailTicketStatusChange, emailAdminRequesterReply,
  getTicketSettings, saveTicketSettings, serializeTicket, ticketStatusLabel,
  memberTicketWhere, isMemberTicketOwner, assertMemberOwnsTicket,
  serializeMemberTicket,
} from "../lib/tickets";
import { buildMessage } from "../lib/mail";

const settings = new Map<string, string>();
const tmp = mkdtempSync(join(tmpdir(), "th-tickets-"));
const capture = join(tmp, "sendmail-capture.txt");

type Row = Record<string, unknown>;
const tickets: Row[] = [];
let nextId = 1;

before(() => {
  (prisma as never as Record<string, unknown>).siteSetting = {
    findMany: async ({ where }: { where: { key: { in: string[] } } }) =>
      where.key.in.filter((k) => settings.has(k))
        .map((k) => ({ key: k, value: settings.get(k)! })),
    findUnique: async ({ where }: { where: { key: string } }) =>
      settings.has(where.key) ? { key: where.key, value: settings.get(where.key)! } : null,
    upsert: async ({ where, create, update }: never) => {
      const w = where as { key: string };
      const value = settings.has(w.key)
        ? (update as { value: string }).value
        : (create as { value: string }).value;
      settings.set(w.key, value);
      return { key: w.key, value };
    },
  };
  (prisma as never as Record<string, unknown>).user = {
    findFirst: async () => ({ email: "admin@example.com" }),
    findUnique: async () => ({ id: 1, role: "ADMIN", status: "ACTIVE" }),
  };
  (prisma as never as Record<string, unknown>).supportTicket = {
    create: async ({ data }: { data: Row }) => {
      const row = { ...data, id: nextId++, createdAt: new Date(), updatedAt: new Date() };
      tickets.push(row);
      return row;
    },
    update: async ({ where, data }: { where: { id: number }; data: Row }) => {
      const row = tickets.find((t) => t.id === where.id)!;
      Object.assign(row, data);
      return { ...row, assignee: null, requesterUser: null, createdBy: null, _count: { messages: 1 } };
    },
  };
  const fake = join(tmp, "sendmail");
  writeFileSync(fake, `#!/bin/sh\ncat >> ${capture}\nprintf '\\n---MESSAGE-END---\\n' >> ${capture}\n`);
  chmodSync(fake, 0o755);
  process.env.TOWNHALL_SENDMAIL_PATH = fake;
  delete process.env.SMTP_HOST;
  process.env.APP_URL = "https://townhall.example.com";
});

after(() => {
  delete process.env.TOWNHALL_SENDMAIL_PATH;
  delete process.env.APP_URL;
});

test("settings sanitisation: defaults, departments, prefix, templates, From", () => {
  const s = sanitizeTicketSettings({
    adminNotificationEmail: "Support@Example.com",
    fromEmail: "tickets@example.com", fromName: "Help <Desk>",
    referencePrefix: "SUP-!!", departments: ["Sales", "sales", " Tech "],
    defaultDepartment: "tech", defaultPriority: "urgent",
    emailTemplates: {
      adminNewTicket: {
        enabled: false, subject: "Hi {ticket_reference}",
        body: "<p>Hello</p><script>alert(1)</script><p onclick=\"x()\">World</p>",
      },
    },
  });
  assert.equal(s.adminNotificationEmail, "support@example.com");
  assert.equal(s.fromEmail, "tickets@example.com");
  assert.equal(s.fromName, "Help Desk");
  assert.equal(s.referencePrefix, "SUP-");
  assert.deepEqual(s.departments, ["Sales", "Tech"]);
  assert.equal(s.defaultDepartment, "Tech");
  assert.equal(s.defaultPriority, "URGENT");
  assert.equal(s.emailTemplates.adminNewTicket.enabled, false);
  assert.equal(s.notifyAdminOnCreate, false, "legacy toggle stays in sync");
  assert.doesNotMatch(s.emailTemplates.adminNewTicket.body, /script|onclick/);
  assert.match(s.emailTemplates.adminNewTicket.body, /Hello/);
  for (const type of ["requesterConfirmation", "requesterReply",
    "statusChange", "adminRequesterReply"] as const) {
    assert.equal(s.emailTemplates[type].enabled, true, type);
    assert.ok(s.emailTemplates[type].subject.length > 0, type);
    assert.ok(s.emailTemplates[type].body.length > 0, type);
  }
  const bad = sanitizeTicketSettings({ fromEmail: "not-an-email", adminNotificationEmail: "nope" });
  assert.equal(bad.fromEmail, "");
  assert.equal(bad.adminNotificationEmail, "");
});

test("legacy settings migrate into email templates", () => {
  const s = sanitizeTicketSettings({
    notifyAdminOnCreate: false,
    adminNotificationSubject: "Legacy [{reference}]",
    autoReplyBody: "Hello {name},\n\nThanks.",
  });
  assert.equal(s.emailTemplates.adminNewTicket.enabled, false);
  assert.equal(s.emailTemplates.adminNewTicket.subject, "Legacy [{reference}]");
  assert.match(s.emailTemplates.requesterConfirmation.body, /Hello \{name\}/);
});

test("Member wording: status label + email vars, enum/keys unchanged", () => {
  // Brian 2026-12-19: "Requester" -> "Member" on ticket pages. The
  // stored enum stays WAITING_ON_REQUESTER; only its label changes,
  // including in email {status}/{previous_status} and form data.
  assert.equal(ticketStatusLabel("WAITING_ON_REQUESTER"),
    "Waiting on Member");
  assert.equal(ticketStatusLabel("IN_PROGRESS"), "In Progress");
  const vars = ticketTemplateVars({
    id: 1, reference: "TH-0001", subject: "Help", description: "x",
    status: "WAITING_ON_REQUESTER", priority: "NORMAL",
    department: "General Support", category: "General Question",
    source: "support-page", requesterName: "Emily Chen",
    requesterEmail: "emily@example.com", requesterPhone: null,
    formData: null, pageUrl: null, createdAt: new Date(),
  }, { previousStatus: "WAITING_ON_REQUESTER" });
  assert.equal(vars.status, "Waiting on Member");
  assert.equal(vars.previous_status, "Waiting on Member");
  assert.match(vars.form_data, /Status: Waiting on Member/);
  assert.equal(vars.requester_name, "Emily Chen",
    "template variable names are preserved");
  // A saved copy of the exact former default subject is renamed;
  // a customised subject is left alone.
  const renamed = sanitizeTicketSettings({ emailTemplates: {
    adminRequesterReply: {
      subject: "Requester reply on ticket [{ticket_reference}] {subject}",
    },
  } });
  assert.equal(renamed.emailTemplates.adminRequesterReply.subject,
    "Member reply on ticket [{ticket_reference}] {subject}");
  const custom = sanitizeTicketSettings({ emailTemplates: {
    adminRequesterReply: { subject: "Requester wrote back {subject}" },
  } });
  assert.equal(custom.emailTemplates.adminRequesterReply.subject,
    "Requester wrote back {subject}");
});

test("validateTicketInput: required fields, department/category/source rules", () => {
  const s = DEFAULT_TICKET_SETTINGS;
  assert.throws(() => validateTicketInput({ name: "A" }, s), /valid email/);
  assert.throws(() => validateTicketInput(
    { name: "A", email: "a@example.com", subject: "S", message: "M", source: "admin" }, s),
    /Invalid source/);
  const ok = validateTicketInput({
    name: " Emily ", email: "EMILY@example.com", subject: "Help",
    message: "<b>Broken</b> login", department: "Nope", priority: "high",
  }, s);
  assert.equal(ok.requesterEmail, "emily@example.com");
  assert.equal(ok.department, "General Support");
  assert.equal(ok.priority, "HIGH");
  assert.doesNotMatch(ok.description, /<b>/);
});

test("reference numbers and SLA overdue flags", () => {
  assert.equal(ticketReference("TH-", 7), "TH-0007");
  assert.equal(ticketReference("SUP-", 12345), "SUP-12345");
  const old = new Date(Date.now() - 100 * 3600_000);
  const sla = ticketSla(
    { status: "OPEN", createdAt: old, firstResponseAt: null },
    DEFAULT_TICKET_SETTINGS);
  assert.equal(sla.firstResponseOverdue, true);
  assert.equal(sla.resolutionOverdue, true);
  const done = ticketSla(
    { status: "CLOSED", createdAt: old, firstResponseAt: old },
    DEFAULT_TICKET_SETTINGS);
  assert.equal(done.resolutionOverdue, false);
});

test("template rendering escapes form data in HTML, raw in plain text", () => {
  const ticket = {
    id: 1, reference: "TH-0001", subject: "Help <script>",
    description: "Line one\n<script>alert(1)</script>",
    status: "OPEN", priority: "HIGH", department: "Account Help",
    category: "Account Help", source: "support-page",
    requesterName: "Emily <b>Chen</b>", requesterEmail: "emily@example.com",
    requesterPhone: null, formData: { Page: "/login.html" },
    pageUrl: "/support.html", createdAt: new Date(),
  };
  const vars = ticketTemplateVars(ticket as never, {
    siteName: "TownHall", ticketUrl: "https://townhall.example.com/admin/tickets.html?ticket=1",
  });
  assert.equal(vars.form_name, "Support page form");
  const rendered = renderTicketTemplate(
    DEFAULT_TICKET_SETTINGS.emailTemplates.adminNewTicket, vars);
  assert.match(rendered.subject, /TH-0001/);
  assert.doesNotMatch(rendered.html, /<script>/);
  assert.match(rendered.html, /&lt;script&gt;/);
  assert.match(rendered.html, /Emily &lt;b&gt;Chen&lt;\/b&gt;/);
  assert.match(rendered.text, /Emily <b>Chen<\/b>/);
  assert.match(rendered.text, /Reference: TH-0001/);
});

test("buildMessage Reply-To is validated (no header injection)", () => {
  const msg = buildMessage({
    from: { email: "support@example.com", name: "TownHall" },
    to: "emily@example.com", subject: "Hi", text: "Body",
    replyTo: "evil@example.com\r\nBcc: x@example.com",
  });
  assert.doesNotMatch(msg, /^Reply-To:/m);
  assert.doesNotMatch(msg, /^Bcc:/m);
  const ok = buildMessage({
    from: { email: "support@example.com", name: "TownHall" },
    to: "emily@example.com", subject: "Hi", text: "Body",
    replyTo: "Admin@Example.com",
  });
  assert.match(ok, /^Reply-To: <admin@example\.com>/m);
});

test("createTicket emails BOTH submitter and admin, From override + Reply-To + form data", async () => {
  settings.clear();
  settings.set("notification_from_email", "notifications@example.com");
  settings.set("notification_from_name", "TownHall");
  const custom = sanitizeTicketSettings({
    adminNotificationEmail: "helpdesk@example.com",
    fromEmail: "tickets@example.com", fromName: "TownHall Support",
    emailTemplates: {
      requesterConfirmation: {
        enabled: true, subject: "Got it [{ticket_reference}] {subject}",
        body: "<p>Hi {requester_name}, ticket {ticket_reference} via {form_name}.</p><p>{form_data}</p>",
      },
      adminNewTicket: {
        enabled: true, subject: "Admin copy [{ticket_reference}]",
        body: "<p>New ticket from {requester_name}.</p><p>{form_data}</p><p><a href=\"{ticket_url}\">Open</a></p>",
      },
    },
  });
  await saveTicketSettings(custom);
  const loaded = await getTicketSettings();
  assert.equal(loaded.fromEmail, "tickets@example.com");
  assert.equal(loaded.emailTemplates.adminNewTicket.subject, "Admin copy [{ticket_reference}]");

  const { ticket, mail } = await createTicket({
    body: {
      requesterName: "Emily Chen", requesterEmail: "emily@example.com",
      subject: "Cannot sign in", description: "Login fails <b>every</b> time",
      department: "Account Help", category: "Account Help",
      priority: "HIGH", source: "support-page",
      formData: { Browser: "Chrome" }, pageUrl: "/support.html",
    },
    settings: loaded,
  });
  assert.match(ticket.reference, /^TH-\d{4}$/);
  assert.equal(mail.requester?.sent, 1, JSON.stringify(mail.problems));
  assert.equal(mail.admin?.sent, 1, JSON.stringify(mail.problems));
  assert.deepEqual(mail.problems, []);
  assert.ok(existsSync(capture));
  const sent = readFileSync(capture, "utf8");
  const messages = sent.split("---MESSAGE-END---").filter((m) => m.trim());
  assert.equal(messages.length, 2, "exactly two emails");
  const toEmily = messages.find((m) => /^To: <emily@example\.com>/m.test(m))!;
  const toAdmin = messages.find((m) => /^To: <helpdesk@example\.com>/m.test(m))!;
  assert.ok(toEmily && toAdmin);
  for (const m of [toEmily, toAdmin]) {
    assert.match(m, /From: TownHall Support <tickets@example\.com>/,
      "ticket From override wins over Notifications From");
    assert.match(m, new RegExp(ticket.reference));
    assert.match(m, /Cannot sign in/);
    assert.match(m, /Browser: Chrome/, "form data included");
    assert.match(m, /multipart\/alternative/);
    assert.match(m, /app-logo\.svg|logo/, "HTML logo email");
  }
  assert.match(toEmily, /Reply-To: <helpdesk@example\.com>/);
  assert.match(toAdmin, /Reply-To: <emily@example\.com>/);
  assert.match(toEmily, /Subject: Got it/);
  assert.match(toAdmin, /Subject: Admin copy/);
  assert.doesNotMatch(toAdmin, /Login fails <b>every<\/b>/,
    "form markup escaped in HTML part");
});

test("status-change and admin member-reply templates drive their emails", async () => {
  const before = readFileSync(capture, "utf8").split("---MESSAGE-END---").length;
  const settingsNow = await getTicketSettings();
  const ticket = { ...tickets[tickets.length - 1], status: "RESOLVED" };
  const statusResult = await emailTicketStatusChange(
    ticket as never, "OPEN", settingsNow);
  assert.equal(statusResult?.sent, 1);
  const replyMail = await emailAdminRequesterReply(
    ticket as never, "Still broken, please reopen.", settingsNow);
  assert.equal(replyMail.result?.sent, 1);
  const sent = readFileSync(capture, "utf8");
  const messages = sent.split("---MESSAGE-END---").filter((m) => m.trim());
  assert.equal(messages.length, before - 1 + 2);
  const statusMsg = messages[messages.length - 2];
  const replyMsg = messages[messages.length - 1];
  assert.match(statusMsg, /To: <emily@example\.com>/);
  assert.match(statusMsg, /is now Resolved/);
  assert.match(replyMsg, /To: <helpdesk@example\.com>/);
  assert.match(replyMsg, /Member reply on ticket/);
  assert.match(replyMsg, /Still broken, please reopen\./);
});

test("custom email logo + signature in mail; switch back to default logo", async () => {
  const { ticketLogoUrl } = await import("../lib/tickets");
  const custom = sanitizeTicketSettings({
    adminNotificationEmail: "helpdesk@example.com",
    fromEmail: "tickets@example.com", fromName: "TownHall Support",
    emailLogoMode: "custom",
    emailLogoUrl: "/uploads/ticket-logo/ticket-logo-test.png",
    signature: "<p>Kind regards,<br>{site_name} Help Desk</p><script>x()</script>",
  });
  assert.equal(custom.emailLogoMode, "custom");
  assert.doesNotMatch(custom.signature, /script/);
  assert.equal(ticketLogoUrl(custom, "https://townhall.example.com"),
    "https://townhall.example.com/uploads/ticket-logo/ticket-logo-test.png");
  await saveTicketSettings(custom);
  const countBefore = readFileSync(capture, "utf8")
    .split("---MESSAGE-END---").filter((m) => m.trim()).length;
  await createTicket({
    body: {
      requesterName: "Sam", requesterEmail: "sam@example.com",
      subject: "Logo check", description: "Checking the email logo",
      source: "support-page",
    },
    settings: custom,
  });
  let messages = readFileSync(capture, "utf8")
    .split("---MESSAGE-END---").filter((m) => m.trim());
  assert.equal(messages.length, countBefore + 2);
  for (const m of messages.slice(-2)) {
    assert.match(m, /https:\/\/townhall\.example\.com\/uploads\/ticket-logo\/ticket-logo-test\.png/,
      "custom logo absolute URL centred at top");
    assert.match(m, /Kind regards,/);
    assert.match(m, /TownHall Help Desk/, "signature variable substituted");
  }
  const backToDefault = sanitizeTicketSettings(
    { ...custom, emailLogoMode: "default" });
  assert.equal(ticketLogoUrl(backToDefault, "https://townhall.example.com"), null);
  await saveTicketSettings(backToDefault);
  await createTicket({
    body: {
      requesterName: "Sam", requesterEmail: "sam@example.com",
      subject: "Default logo check", description: "Back to default",
      source: "support-page",
    },
    settings: backToDefault,
  });
  messages = readFileSync(capture, "utf8")
    .split("---MESSAGE-END---").filter((m) => m.trim());
  for (const m of messages.slice(-2)) {
    assert.doesNotMatch(m, /ticket-logo-test\.png/);
    assert.match(m, /app-logo\.svg/, "default site logo again");
  }
  const unsafe = sanitizeTicketSettings({
    emailLogoMode: "custom", emailLogoUrl: "https://evil.example.com/x.png",
  });
  assert.equal(unsafe.emailLogoMode, "default");
  assert.equal(unsafe.emailLogoUrl, "");
});

test("blank ticket From + blank system email: administrator fallback sends", async () => {
  // Brian 2026-12-19 system-email default: no ticket From and no
  // system email saved still sends, from the administrator email
  // (mocked earliest ADMIN) — the From header is never blank.
  settings.clear();
  const bare = sanitizeTicketSettings({});
  const { ticket, mail } = await createTicket({
    body: {
      requesterName: "Jo", requesterEmail: "jo@example.com",
      subject: "Help", description: "Please help", source: "support-page",
    },
    settings: bare,
  });
  assert.ok(ticket.id > 0);
  assert.deepEqual(mail.problems, []);
  assert.equal(mail.requester?.sent, 1);
  assert.equal(mail.admin?.sent, 1);
  const messages = readFileSync(capture, "utf8")
    .split("---MESSAGE-END---").filter((m) => m.trim());
  for (const m of messages.slice(-2)) {
    assert.match(m, /From: TownHall <admin@example\.com>/,
      "administrator fallback From");
  }
});

test("seed: exactly 10 demo tickets, idempotent, user tickets preserved", () => {
  const seed = readFileSync(join(process.cwd(), "prisma/seed.ts"), "utf8");
  const block = seed.slice(
    seed.indexOf("const ticketDefs"),
    seed.indexOf("const legacyDemoTicketSubjects"));
  const subjects = [...block.matchAll(/\{ subject: "([^"]+)"/g)]
    .map((m) => m[1]);
  assert.equal(subjects.length, 10, "exactly 10 seeded demo tickets");
  assert.equal(new Set(subjects).size, 10, "subjects are distinct");
  const statuses = [...block.matchAll(/status: "([A-Z_]+)"/g)].map((m) => m[1]);
  for (const status of ["OPEN", "IN_PROGRESS", "WAITING_ON_REQUESTER",
    "RESOLVED", "CLOSED"]) {
    assert.ok(statuses.includes(status), `seed covers ${status}`);
  }
  const sources = new Set(
    [...block.matchAll(/source: "([a-z-]+)"/g)].map((m) => m[1]));
  for (const source of ["support-page", "report-abuse",
    "account-deactivation", "admin", "newsletter"]) {
    assert.ok(sources.has(source), `seed covers source ${source}`);
  }
  assert.match(block, /PUBLIC_REPLY/, "seeded public replies");
  assert.match(block, /INTERNAL_NOTE/, "seeded internal notes");
  // Re-seeding must not wipe tickets people created: no blanket
  // ticket wipe, demo tickets upsert by reference, and only the
  // two surplus rows from the earlier 12-ticket seed are removed
  // (reference + subject must both match).
  assert.doesNotMatch(seed, /await prisma\.supportTicket\.deleteMany\(\);/);
  assert.doesNotMatch(seed, /await prisma\.ticketMessage\.deleteMany\(\);/);
  assert.match(seed, /findUnique\(\{\s*where: \{ reference \}/);
  assert.match(seed, /preserving it and skipping that demo ticket/);
  assert.match(seed,
    /\{ reference: "TH-0011", subject: "Where do I download my invoices\?" \}/);
  assert.match(seed,
    /\{ reference: "TH-0012", subject: "Meeting link did not work on my phone" \}/);
  // The seeded newsletter ticket must render with a friendly
  // source label in List Tickets, not the raw "newsletter".
  const wiring = readFileSync(
    join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /newsletter: "Newsletter signup"/);
});

test("ticket/template switches move their knob when on (admin CSS)", () => {
  // data-ticket-switch / data-template-switch have no data-toggle
  // (admin-wiring.js owns their clicks), so the admin CSS must
  // carry their aria-checked knob rules explicitly — otherwise a
  // checked switch still looks off (knob left), the same gap fixed
  // for the newsletter/mailchimp switches.
  for (const css of ["public/admin/css/admin.css",
    "public/admin/css/admin-input.css"]) {
    const text = readFileSync(join(process.cwd(), css), "utf8");
    assert.match(text,
      /button\[data-ticket-switch\]\[aria-checked="true"\] > span/, css);
    assert.match(text,
      /button\[data-template-switch\]\[aria-checked="true"\] > span/, css);
    assert.match(text,
      /button\[data-email-switch\]\[aria-checked="true"\] > span/, css);
  }
  const page = readFileSync(
    join(process.cwd(), "templates/admin/ticket-settings.html"), "utf8");
  assert.equal((page.match(/data-ticket-switch=/g) || []).length, 3);
  assert.equal((page.match(/data-template-switch=/g) || []).length, 6);
  assert.equal((page.match(/data-email-switch=/g) || []).length, 4);
  // All six Brian defaults render checked at first paint.
  for (const label of ["Ticket System Enabled", "Client Form Integration",
    "Email the member", "Email the admin address", "Email on Reply",
    "Email on Status Change"]) {
    assert.match(page, new RegExp(
      'aria-checked="true" aria-label="' + label + '"'), label);
  }
});

test("ticket detail: dedicated Internal Notes panel, no reply-type toggle, notes never emailed", () => {
  // Brian 2026-12-19: the internal-note checkbox/radio/select toggle
  // is replaced by a prominent staff-only Internal Notes panel with
  // its own textarea + Add button; the public reply stays separate.
  const page = readFileSync(
    join(process.cwd(), "templates/admin/tickets.html"), "utf8");
  assert.match(page, /id="ticket-internal-notes"/);
  assert.match(page, /<textarea id="ticket-internal-note-body"/);
  assert.match(page, /id="ticket-internal-note-add"[^>]*>Add Internal Note</);
  // Brian 2026-12-19: textarea hidden by default behind an
  // "Add Internal Ticket Note" button; Cancel hides it again.
  assert.match(page,
    /id="ticket-internal-note-toggle"[^>]*aria-expanded="false"[^>]*>Add Internal Ticket Note</);
  assert.match(page, /id="ticket-internal-note-form" class="mt-4 hidden"/);
  assert.match(page, /id="ticket-internal-note-cancel"[^>]*>Cancel</);
  assert.ok(page.indexOf('id="ticket-internal-notes"') <
    page.indexOf('id="ticket-internal-note-toggle"'),
    "existing notes render above the add-note toggle");
  assert.ok(page.indexOf('id="ticket-internal-note-form"') <
    page.indexOf('id="ticket-internal-note-body"'),
    "textarea lives inside the hidden form");
  assert.match(page, /Staff only/);
  assert.match(page, /Never emailed to the member/);
  assert.doesNotMatch(page, /ticket-reply-kind|Reply Type/);
  assert.match(page, /Public Reply/);
  const wiring = readFileSync(
    join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.doesNotMatch(wiring, /ticket-reply-kind/);
  assert.match(wiring, /#ticket-internal-note-add/);
  assert.match(wiring, /#ticket-internal-note-toggle/);
  assert.match(wiring, /#ticket-internal-note-cancel/);
  assert.match(wiring, /function setInternalNoteForm\(open\)/);
  assert.match(wiring, /body: noteBody, internal: true/);
  assert.match(wiring, /body: val\("ticket-reply-body"\), internal: false/);
  // Conversation excludes internal notes; the panel shows only them.
  assert.match(wiring, /m\.kind !== "INTERNAL_NOTE"/);
  assert.match(wiring, /m\.kind === "INTERNAL_NOTE"/);
  // API: admin permission + same-origin CSRF (handle), audit, and
  // the member email only runs for non-internal messages.
  const route = readFileSync(join(process.cwd(),
    "app/api/admin/tickets/[id]/messages/route.ts"), "utf8");
  assert.match(route, /requireAdmin\(req, TICKET_PERMISSION\)/);
  assert.match(route, /export const POST = handle\(/);
  assert.match(route, /admin\.ticket\.internal_note/);
  assert.match(route, /if \(!internal\) \{\s*\n\s*const result = await emailTicketReply\(/);
});

test("serializeTicket: reply authorAvatar is the saved photo, validated", () => {
  // Brian 2026-12-19: profile picture left of the name on ticket
  // replies (member + admin) and internal notes.
  const out = serializeTicket({
    id: 1, reference: "TH-1001", subject: "Help", description: "x",
    status: "OPEN", priority: "NORMAL", department: "General Support",
    category: "General Question", source: "support-page",
    requesterName: "Emily Chen", requesterEmail: "emily@example.com",
    requesterUser: { id: 2, name: "Emily Chen", avatar: "/images/avatars/emily.chen.png" },
    createdAt: new Date(), updatedAt: new Date(),
    messages: [
      { id: 1, kind: "REQUESTER_MESSAGE", body: "hi", authorId: null,
        authorName: "Emily Chen", author: null, createdAt: new Date() },
      { id: 2, kind: "PUBLIC_REPLY", body: "hello", authorId: 3,
        authorName: "Sarah Lindqvist",
        author: { id: 3, name: "Sarah Lindqvist", avatar: "/uploads/avatar/sarah.jpg" },
        createdAt: new Date() },
      { id: 3, kind: "INTERNAL_NOTE", body: "note", authorId: 4,
        authorName: "Mallory",
        author: { id: 4, name: "Mallory", avatar: "javascript:alert(1)" },
        createdAt: new Date() },
      { id: 4, kind: "PUBLIC_REPLY", body: "again", authorId: 5,
        authorName: "No Photo",
        author: { id: 5, name: "No Photo", avatar: "/images/avatar-default.svg" },
        createdAt: new Date() },
    ],
  } as never, sanitizeTicketSettings({}));
  const msgs = out.messages as { authorAvatar: string | null }[];
  // Member message without an account link: member's photo.
  assert.equal(msgs[0].authorAvatar, "/images/avatars/emily.chen.png");
  // Admin reply: the admin's uploaded photo.
  assert.equal(msgs[1].authorAvatar, "/uploads/avatar/sarah.jpg");
  // Unsafe / default values never reach the client: null -> the
  // faded default avatar is painted instead.
  assert.equal(msgs[2].authorAvatar, null);
  assert.equal(msgs[3].authorAvatar, null);
  // Template + wiring render the round avatar left of the name.
  const page = readFileSync(
    join(process.cwd(), "templates/admin/tickets.html"), "utf8");
  assert.match(page, /\.th-ticket-reply-avatar\{[^}]*border-radius:9999px/);
  const wiring = readFileSync(
    join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /th-ticket-reply-avatar/);
  assert.match(wiring, /m\.authorAvatar/);
});

test("six ticket switches checked by default; integration/enabled gates", async () => {
  // Brian 2026-12-19: Ticket System Enabled, Client Form
  // Integration, Email the member, Email the admin address,
  // Email on Reply and Email on Status Change are all on for a
  // fresh install / reset (defaults) and for settings saved before
  // clientFormIntegration existed.
  for (const s of [DEFAULT_TICKET_SETTINGS, sanitizeTicketSettings({}),
    sanitizeTicketSettings({ enabled: true })]) {
    assert.equal(s.enabled, true);
    assert.equal(s.clientFormIntegration, true);
    assert.equal(s.emailTemplates.requesterConfirmation.enabled, true);
    assert.equal(s.emailTemplates.adminNewTicket.enabled, true);
    assert.equal(s.emailTemplates.requesterReply.enabled, true);
    assert.equal(s.emailTemplates.statusChange.enabled, true);
  }
  const seed = readFileSync(join(process.cwd(), "prisma/seed.ts"), "utf8");
  assert.match(seed, /"clientFormIntegration": true/);
  // Persisted off states survive sanitisation (uncheck + save).
  const off = sanitizeTicketSettings({
    enabled: false, clientFormIntegration: false,
    emailTemplates: {
      requesterConfirmation: { enabled: false },
      adminNewTicket: { enabled: false },
      requesterReply: { enabled: false },
      statusChange: { enabled: false },
    },
  });
  assert.equal(off.enabled, false);
  assert.equal(off.clientFormIntegration, false);
  assert.equal(off.emailTemplates.requesterReply.enabled, false);
  assert.equal(off.emailTemplates.statusChange.enabled, false);
  // Behaviour: integration off refuses client-form tickets but
  // staff creation still works; enabled off refuses both.
  const body = {
    requesterName: "Gate Check", requesterEmail: "gate@example.com",
    subject: "Gate", description: "Gate check", source: "support-page",
  };
  const noIntegration = sanitizeTicketSettings({
    clientFormIntegration: false,
    adminNotificationEmail: "helpdesk@example.com",
  });
  await assert.rejects(
    createTicket({ body, settings: noIntegration }),
    /website forms are currently switched off/);
  const staff = await createTicket({
    body: { ...body, source: "admin" },
    settings: noIntegration, staff: true,
  });
  assert.match(staff.ticket.reference, /^TH-\d{4}$/);
  const disabled = sanitizeTicketSettings({ enabled: false });
  await assert.rejects(
    createTicket({ body, settings: disabled }),
    /ticket system is currently switched off/);
  await assert.rejects(
    createTicket({ body: { ...body, source: "admin" },
      settings: disabled, staff: true }),
    /ticket system is currently switched off/);
});

test("ticket pagination padding matches the other admin pages", () => {
  // Brian 2026-12-19: "on all ticket pages pagination in the admin
  // panel give the same padding as the other pagination on other
  // pages." Single right-aligned bottom pager, Per Page beside it,
  // buttons px-3 py-1.5 text-xs gap-2 (generic admin pagination).
  const page = readFileSync(
    join(process.cwd(), "templates/admin/tickets.html"), "utf8");
  assert.equal(page.match(/id="ticket-pagination"/g)?.length, 1);
  assert.match(page, /id="ticket-pagination" class="mt-4 flex flex-wrap items-center justify-between gap-3"/);
  assert.match(page, /id="ticket-page-info" class="text-sm text-slate-500"/);
  assert.match(page, /justify-end gap-3" style="margin-left:auto"/);
  assert.match(page, /for="ticket-page-size"[^>]*>Per Page</);
  assert.match(page, /id="ticket-page-size" style="height:30px" class="rounded-lg border border-slate-300 px-2 py-1\.5 text-xs/);
  for (const id of ["ticket-page-prev", "ticket-page-next"]) {
    assert.match(page, new RegExp(
      'id="' + id + '" class="rounded-lg border border-slate-300 px-3 py-1\\.5 text-xs font-semibold'));
  }
  assert.match(page, /id="ticket-page-numbers" class="flex flex-wrap items-center gap-2"/);
  assert.match(page, /\.th-ticket-section \{ padding: 1\.25rem; \}/);
  // Page numbers use the generic admin pagination button classes.
  const wiring = readFileSync(
    join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /data-ticket-page[\s\S]{0,300}active \? BTN_BRAND : BTN_PLAIN/);
  // Create Ticket / Ticket System Settings have no pagination.
  for (const name of ["create-ticket.html", "ticket-settings.html"]) {
    const other = readFileSync(
      join(process.cwd(), "templates/admin", name), "utf8");
    assert.doesNotMatch(other, /id="[^"]*pagination"|data-ticket-page/);
  }
});

test("My Tickets: ownership is account id or account email, others 404", () => {
  const emily = { id: 6, email: "Emily@TownHall.local", emailVerifiedAt: new Date() };
  assert.deepEqual(memberTicketWhere(emily), {
    OR: [
      { requesterUserId: 6 },
      { requesterEmail: "emily@townhall.local" },
    ],
  });
  // Linked to the account, whatever email is on the ticket.
  assert.equal(isMemberTicketOwner(
    { requesterUserId: 6, requesterEmail: "old@example.com" }, emily), true);
  // Submitted as a visitor with the account email (case-insensitive).
  assert.equal(isMemberTicketOwner(
    { requesterUserId: null, requesterEmail: "EMILY@townhall.local" },
    emily), true);
  // Another member's ticket: not owned, and the assertion is a 404
  // (never a 403 that confirms the ticket exists).
  const other = { requesterUserId: 7, requesterEmail: "priya@example.com" };
  assert.equal(isMemberTicketOwner(other, emily), false);
  assert.throws(() => assertMemberOwnsTicket(other, emily),
    (e: unknown) => (e as { status?: number }).status === 404);
  // Unverified address cannot claim guest tickets by email.
  const unverified = { id: 6, email: "emily@townhall.local", emailVerifiedAt: null };
  assert.deepEqual(memberTicketWhere(unverified), { OR: [{ requesterUserId: 6 }] });
  assert.equal(isMemberTicketOwner(
    { requesterUserId: null, requesterEmail: "emily@townhall.local" },
    unverified), false);
  assert.throws(() => assertMemberOwnsTicket(null, emily),
    (e: unknown) => (e as { status?: number }).status === 404);
});

test("My Tickets serializer: internal notes and staff data never returned", () => {
  const out = serializeMemberTicket({
    id: 2, reference: "TH-0002", subject: "Cannot sign in",
    description: "Login fails", status: "WAITING_ON_REQUESTER",
    priority: "HIGH", department: "Account Help",
    category: "Account Help", source: "support-page",
    requesterName: "Emily Chen", requesterEmail: "emily@townhall.local",
    requesterPhone: "+1 (555) 010-0105", requesterUserId: 6,
    requesterUser: { id: 6, name: "Emily Chen", avatar: "/images/avatars/emily.chen.png", email: "emily@townhall.local" },
    assignee: { id: 3, name: "Marcus Webb", avatar: "/uploads/avatar/marcus.jpg", email: "marcus@example.com" },
    formData: { Secret: "form-internal" }, pageUrl: "/support.html",
    ipAddress: "203.0.113.9", createdAt: new Date(), updatedAt: new Date(),
    _count: { messages: 3 },
    messages: [
      { id: 1, kind: "REQUESTER_MESSAGE", body: "Login fails",
        authorName: "Emily Chen", authorEmail: "emily@townhall.local",
        author: null, createdAt: new Date() },
      { id: 2, kind: "INTERNAL_NOTE", body: "STAFF ONLY: check the lockout log",
        authorName: "Marcus Webb", authorEmail: "marcus@example.com",
        author: { id: 3, name: "Marcus Webb", avatar: "/uploads/avatar/marcus.jpg" },
        createdAt: new Date() },
      { id: 3, kind: "PUBLIC_REPLY", body: "We reset the lockout.",
        authorName: "Marcus Webb", authorEmail: "marcus@example.com",
        author: { id: 3, name: "Marcus Webb", avatar: "/uploads/avatar/marcus.jpg" },
        emailedToRequester: true, createdAt: new Date() },
    ],
  } as never);
  const json = JSON.stringify(out);
  assert.doesNotMatch(json, /INTERNAL_NOTE|STAFF ONLY|lockout log/);
  assert.doesNotMatch(json, /marcus@example\.com|form-internal|203\.0\.113/);
  assert.equal(out.statusLabel, "Waiting on Member");
  assert.equal(out.memberName, "Emily Chen");
  assert.equal(out.assigneeName, "Marcus Webb");
  assert.equal(out.messageCount, 2, "visible messages only");
  const msgs = out.messages as Record<string, unknown>[];
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].isEmployee, false, "member message unlabelled");
  assert.equal(msgs[0].authorAvatar, "/images/avatars/emily.chen.png");
  assert.equal(msgs[1].isEmployee, true, "staff reply gets Employee label");
  assert.equal(msgs[1].authorAvatar, "/uploads/avatar/marcus.jpg");
  assert.ok(!("authorEmail" in msgs[1]));
  assert.ok(!("formData" in out) && !("ipAddress" in out));
});

test("My Tickets API routes: own tickets only, reply/close/reopen, admin emailed", async () => {
  const emily = {
    id: 6, name: "Emily Chen", email: "emily@townhall.local",
    role: "MEMBER", status: "ACTIVE", avatar: "/images/avatars/emily.chen.png",
    phone: null, title: null, bio: null, experience: null,
    location: null, website: null, twoFactorEnabled: false,
    emailVerifiedAt: new Date(),
    createdAt: new Date(),
  };
  const priya = { ...emily, id: 7, name: "Priya Nair",
    email: "priya.nair@example.com" };
  let currentUser: typeof emily = emily;
  const ownTicket: Row = {
    id: 42, reference: "TH-0042", subject: "Cannot sign in",
    description: "Login fails", status: "WAITING_ON_REQUESTER",
    priority: "HIGH", department: "Account Help", category: "Account Help",
    source: "support-page", requesterName: "Emily Chen",
    requesterEmail: "emily@townhall.local", requesterPhone: null,
    requesterUserId: 6,
    requesterUser: { id: 6, name: "Emily Chen", avatar: emily.avatar },
    assignee: { id: 3, name: "Marcus Webb", avatar: null },
    formData: null, pageUrl: "/support.html",
    firstResponseAt: new Date(), resolvedAt: null, closedAt: null,
    lastReplyAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
    _count: { messages: 2 },
    messages: [
      { id: 1, kind: "REQUESTER_MESSAGE", body: "Login fails",
        authorName: "Emily Chen", author: null, createdAt: new Date() },
      { id: 2, kind: "INTERNAL_NOTE", body: "STAFF ONLY NOTE",
        authorName: "Marcus Webb", author: null, createdAt: new Date() },
      { id: 3, kind: "PUBLIC_REPLY", body: "Please try again now.",
        authorName: "Marcus Webb",
        author: { id: 3, name: "Marcus Webb", avatar: null },
        createdAt: new Date() },
    ],
  };
  const createdMessages: Row[] = [];
  const matchesOwn = (where: Row) => {
    if (where.id !== undefined && where.id !== ownTicket.id) return false;
    const or = where.OR as Row[] | undefined;
    if (!or) return true;
    return or.some((c) =>
      c.requesterUserId === ownTicket.requesterUserId ||
      c.requesterEmail === ownTicket.requesterEmail);
  };
  const p = prisma as never as Record<string, unknown>;
  p.loginSession = {
    findUnique: async () => ({
      id: 1, revokedAt: null, expiresAt: new Date(Date.now() + 86400_000),
      lastSeenAt: new Date(), user: currentUser,
    }),
    update: async () => ({}),
  };
  p.auditLog = { create: async () => ({}) };
  p.supportTicket = {
    findFirst: async ({ where }: { where: Row }) =>
      matchesOwn(where) ? ownTicket : null,
    findFirstOrThrow: async ({ where }: { where: Row }) => {
      if (!matchesOwn(where)) throw new Error("not found");
      return ownTicket;
    },
    findMany: async ({ where }: { where: Row }) => {
      // The list query itself must be scoped to the member.
      assert.deepEqual(where.OR, [
        { requesterUserId: 6 },
        { requesterEmail: "emily@townhall.local" },
      ]);
      return [ownTicket];
    },
    count: async () => 1,
    groupBy: async () => [{ status: "WAITING_ON_REQUESTER", _count: { _all: 1 } }],
    update: async ({ data }: { data: Row }) => {
      Object.assign(ownTicket, data);
      return ownTicket;
    },
  };
  p.ticketMessage = {
    create: async ({ data }: { data: Row }) => {
      const row = { ...data, id: 100 + createdMessages.length,
        author: null, createdAt: new Date() };
      createdMessages.push(row);
      (ownTicket.messages as Row[]).push(row);
      return row;
    },
  };
  p.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma);
  await saveTicketSettings(sanitizeTicketSettings({
    adminNotificationEmail: "helpdesk@example.com",
    fromEmail: "tickets@example.com", fromName: "TownHall Support",
  }));
  const req = (path: string, init: RequestInit = {}) => new Request(
    `https://townhall.example.com${path}`,
    { ...init, headers: { cookie: "th_session=test-token",
      "content-type": "application/json", ...(init.headers || {}) } });
  const list = await import("../app/api/me/tickets/route");
  const detail = await import("../app/api/me/tickets/[id]/route");
  const messages = await import("../app/api/me/tickets/[id]/messages/route");
  const ctx = { params: Promise.resolve({ id: "42" }) };

  // List: only her ticket, no internal-note content anywhere.
  let res = await list.GET(req("/api/me/tickets"));
  assert.equal(res.status, 200);
  let data = await res.json() as Row;
  assert.equal((data.tickets as Row[]).length, 1);
  assert.doesNotMatch(JSON.stringify(data), /STAFF ONLY|INTERNAL_NOTE/);

  // Detail as the owner: conversation without the internal note.
  res = await detail.GET(req("/api/me/tickets/42"), ctx);
  assert.equal(res.status, 200);
  data = await res.json() as Row;
  assert.doesNotMatch(JSON.stringify(data), /STAFF ONLY|INTERNAL_NOTE/);
  assert.equal(((data.ticket as Row).messages as Row[]).length, 2);

  // Another member: detail, reply and close are all plain 404s and
  // leak nothing about the ticket.
  currentUser = priya;
  for (const attempt of [
    () => detail.GET(req("/api/me/tickets/42"), ctx),
    () => messages.POST(req("/api/me/tickets/42/messages", {
      method: "POST", body: JSON.stringify({ body: "Let me in" }),
    }), ctx),
    () => detail.PATCH(req("/api/me/tickets/42", {
      method: "PATCH", body: JSON.stringify({ action: "close" }),
    }), ctx),
  ]) {
    res = await attempt();
    assert.equal(res.status, 404);
    assert.doesNotMatch(JSON.stringify(await res.json()),
      /Cannot sign in|STAFF ONLY|TH-0042/);
  }
  assert.equal(createdMessages.length, 0, "no reply was stored");

  // Owner reply: REQUESTER_MESSAGE, waiting ticket reopens to
  // In Progress, admin address emailed per ticket settings.
  currentUser = emily;
  const mailBefore = readFileSync(capture, "utf8")
    .split("---MESSAGE-END---").filter((m) => m.trim()).length;
  res = await messages.POST(req("/api/me/tickets/42/messages", {
    method: "POST",
    body: JSON.stringify({ body: "Still failing <b>today</b>" }),
  }), ctx);
  assert.equal(res.status, 201);
  data = await res.json() as Row;
  assert.equal((data.ticket as Row).status, "IN_PROGRESS");
  assert.doesNotMatch(JSON.stringify(data), /STAFF ONLY|INTERNAL_NOTE/);
  assert.equal(createdMessages[0].kind, "REQUESTER_MESSAGE");
  assert.doesNotMatch(String(createdMessages[0].body), /<b>/,
    "reply markup is stripped");
  const sent = readFileSync(capture, "utf8")
    .split("---MESSAGE-END---").filter((m) => m.trim());
  assert.equal(sent.length, mailBefore + 1, "one admin notification");
  assert.match(sent[sent.length - 1], /To: <helpdesk@example\.com>/);
  assert.match(sent[sent.length - 1], /Member reply on ticket/);

  // Close, then reopen, from the ticket page options.
  res = await detail.PATCH(req("/api/me/tickets/42", {
    method: "PATCH", body: JSON.stringify({ action: "close" }),
  }), ctx);
  assert.equal(res.status, 200);
  data = await res.json() as Row;
  assert.equal((data.ticket as Row).status, "CLOSED");
  assert.equal(ownTicket.status, "CLOSED");
  res = await detail.PATCH(req("/api/me/tickets/42", {
    method: "PATCH", body: JSON.stringify({ action: "reopen" }),
  }), ctx);
  assert.equal(res.status, 200);
  data = await res.json() as Row;
  assert.equal((data.ticket as Row).status, "IN_PROGRESS");
  assert.doesNotMatch(JSON.stringify(data), /STAFF ONLY|INTERNAL_NOTE/);
});

test("My Tickets pages: dropdown link, member-only pages, client wiring", () => {
  const templatesDir = join(process.cwd(), "templates");
  const { readdirSync } = require("fs") as typeof import("fs");
  let dropdownPages = 0;
  for (const name of readdirSync(templatesDir)) {
    if (!name.endsWith(".html")) continue;
    const page = readFileSync(join(templatesDir, name), "utf8");
    if (!page.includes('id="brian-menu"')) continue;
    dropdownPages++;
    assert.match(page,
      /<a href="my-tickets\.html"(?: role="menuitem")? class="block cursor-pointer[^"]*">My Tickets<\/a>/,
      `${name} user dropdown has My Tickets`);
  }
  assert.ok(dropdownPages >= 30, "all client pages carry the dropdown");
  for (const name of ["my-tickets.html", "my-ticket.html"]) {
    const page = readFileSync(join(templatesDir, name), "utf8");
    assert.match(page, /id="brian-menu"/, name);
    assert.match(page, /id="subnav"/, `${name} subnav`);
    assert.match(page, /data-newsletter-block/, `${name} newsletter`);
    assert.match(page, /footer-bg/, `${name} footer`);
    assert.match(page, /th-client-white-links/, `${name} white links`);
    assert.doesNotMatch(page, /Requester/, `${name} Member wording`);
  }
  const list = readFileSync(join(templatesDir, "my-tickets.html"), "utf8");
  assert.match(list, /id="my-tickets-list"/);
  assert.match(list, /id="my-tickets-search"/);
  assert.match(list, /id="my-tickets-pagination"/);
  assert.match(list, /Create New Ticket/);
  const detailPage = readFileSync(join(templatesDir, "my-ticket.html"), "utf8");
  assert.match(detailPage, /id="my-ticket-reply-form"/);
  assert.match(detailPage, /Close Ticket/);
  assert.match(detailPage, /Reopen Ticket/);
  const wiring = readFileSync(
    join(process.cwd(), "public/js/app-wiring.js"), "utf8");
  assert.match(wiring, /ensureMenuLink\("My Tickets"/);
  assert.match(wiring, /addMobile\("My Tickets"/);
  assert.match(wiring, /function wireMyTicketsPage\(\)/);
  assert.match(wiring, /function wireMyTicketPage\(\)/);
  assert.match(wiring, /th-ticket-title/, "ticket title is the link");
  assert.match(wiring, /th-ticket-employee-label">Employee</);
  assert.match(wiring, /th-ticket-reply-avatar/);
  assert.match(wiring, /\/api\/me\/tickets/);
  const route = readFileSync(
    join(process.cwd(), "app/[...slug]/route.ts"), "utf8");
  assert.match(route, /"my-tickets\.html", "my-ticket\.html"/,
    "both pages are member-only");
  // Demo member (Emily Chen) owns seeded tickets in several states.
  const seed = readFileSync(join(process.cwd(), "prisma/seed.ts"), "utf8");
  assert.ok((seed.match(/requester: "Emily Chen"/g) || []).length >= 3,
    "seeded tickets for the demo member");
});

test("Assign / Change Assignment: API authz, validation, email, audit", async () => {
  const brian = {
    id: 1, name: "Brian Modansky", email: "brian@example.com",
    role: "ADMIN", status: "ACTIVE", avatar: null, phone: null,
    title: null, bio: null, experience: null, location: null,
    website: null, twoFactorEnabled: false, createdAt: new Date(),
  };
  const users: Record<number, Row> = {
    1: brian,
    2: { id: 2, name: "Sarah Lindqvist", email: "sarah.lindqvist@example.com", role: "BOARD", status: "ACTIVE" },
    3: { id: 3, name: "Marcus Webb", email: "marcus.webb@example.com", role: "MODERATOR", status: "ACTIVE" },
    6: { id: 6, name: "Emily Chen", email: "emily@townhall.local", role: "MEMBER", status: "ACTIVE" },
    9: { id: 9, name: "Tom Becker", email: "tom.becker@example.com", role: "MODERATOR", status: "SUSPENDED" },
  };
  let currentUser: Row = brian;
  const ticket: Row = {
    id: 77, reference: "TH-0077", subject: "Assign me please",
    description: "Needs an owner", status: "OPEN", priority: "NORMAL",
    department: "General Support", category: "General Question",
    source: "support-page", requesterName: "Emily Chen",
    requesterEmail: "emily@townhall.local", requesterPhone: null,
    requesterUserId: 6, requesterUser: null, assigneeId: null,
    assignee: null, createdById: null, createdBy: null, formData: null,
    pageUrl: null, firstResponseAt: null, resolvedAt: null,
    closedAt: null, lastReplyAt: null, createdAt: new Date(),
    updatedAt: new Date(), _count: { messages: 1 }, messages: [],
  };
  const systemMessages: Row[] = [];
  const audits: Row[] = [];
  const p = prisma as never as Record<string, unknown>;
  p.loginSession = {
    findUnique: async () => ({
      id: 2, revokedAt: null, expiresAt: new Date(Date.now() + 86400_000),
      lastSeenAt: new Date(), user: currentUser,
    }),
    update: async () => ({}),
  };
  p.user = {
    findFirst: async () => ({ email: "brian@example.com" }),
    findUnique: async ({ where }: { where: { id: number } }) =>
      users[where.id] ?? null,
  };
  p.supportTicket = {
    findUnique: async () => ticket,
    findUniqueOrThrow: async () => ticket,
    update: async ({ data }: { data: Row }) => {
      Object.assign(ticket, data);
      ticket.assignee = ticket.assigneeId
        ? users[ticket.assigneeId as number] : null;
      return ticket;
    },
  };
  p.ticketMessage = {
    create: async ({ data }: { data: Row }) => {
      const row = { ...data, id: 200 + systemMessages.length,
        author: null, createdAt: new Date() };
      systemMessages.push(row);
      (ticket.messages as Row[]).push(row);
      return row;
    },
  };
  p.auditLog = {
    create: async ({ data }: { data: Row }) => { audits.push(data); return data; },
  };
  p.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma);
  await saveTicketSettings(sanitizeTicketSettings({
    adminNotificationEmail: "helpdesk@example.com",
    fromEmail: "tickets@example.com", fromName: "TownHall Support",
  }));
  const route = await import("../app/api/admin/tickets/[id]/route");
  const ctx = { params: Promise.resolve({ id: "77" }) };
  const patch = (body: Row, headers: Record<string, string> = {}) =>
    route.PATCH(new Request("https://townhall.example.com/api/admin/tickets/77", {
      method: "PATCH",
      headers: { cookie: "th_session=test-token",
        "content-type": "application/json",
        origin: "https://townhall.example.com", ...headers },
      body: JSON.stringify(body),
    }), ctx);
  const mailCount = () => readFileSync(capture, "utf8")
    .split("---MESSAGE-END---").filter((m) => m.trim()).length;
  const lastMail = () => {
    const sent = readFileSync(capture, "utf8")
      .split("---MESSAGE-END---").filter((m) => m.trim());
    return sent[sent.length - 1] || "";
  };

  // Assign to a board member: saved, system message, audit, and the
  // assignment email goes to HER account address (not helpdesk).
  let before = mailCount();
  let res = await patch({ assigneeId: 2 });
  assert.equal(res.status, 200);
  let data = await res.json() as Row;
  assert.equal((data.ticket as Row).assigneeId, 2);
  assert.equal(((data.ticket as Row).assignee as Row).name, "Sarah Lindqvist");
  assert.equal((data.assignmentEmail as Row).sent, true);
  assert.equal(mailCount(), before + 1, "one assignment email");
  assert.match(lastMail(), /To: <sarah\.lindqvist@example\.com>/);
  assert.match(lastMail(), /Ticket assigned to you \[TH-0077\]/);
  assert.match(lastMail(), /Brian Modansky assigned support ticket/);
  assert.equal(systemMessages.length, 1);
  assert.equal(systemMessages[0].kind, "SYSTEM");
  assert.match(String(systemMessages[0].body),
    /Assigned to Sarah Lindqvist by Brian Modansky\./);
  const auditDetails = JSON.parse(
    String(audits[audits.length - 1].details)) as Row;
  assert.deepEqual(auditDetails.assignment,
    { from: null, to: 2, assigneeName: "Sarah Lindqvist" });

  // Re-assigning to the same admin: no duplicate note or email.
  before = mailCount();
  res = await patch({ assigneeId: 2 });
  assert.equal(res.status, 200);
  assert.equal(mailCount(), before);
  assert.equal(systemMessages.length, 1);

  // Change assignment to a moderator.
  res = await patch({ assigneeId: 3 });
  assert.equal(res.status, 200);
  data = await res.json() as Row;
  assert.equal(((data.ticket as Row).assignee as Row).name, "Marcus Webb");
  assert.match(lastMail(), /To: <marcus\.webb@example\.com>/);
  assert.match(String(systemMessages[systemMessages.length - 1].body),
    /Assigned to Marcus Webb by Brian Modansky \(was Sarah Lindqvist\)\./);

  // Members and suspended staff can never be assigned.
  for (const bad of [6, 9, 999]) {
    res = await patch({ assigneeId: bad });
    assert.equal(res.status, 400, `assignee ${bad} refused`);
    assert.equal(ticket.assigneeId, 3, "ticket untouched");
  }

  // Unassign: saved + recorded, but no email.
  before = mailCount();
  res = await patch({ assigneeId: null });
  assert.equal(res.status, 200);
  data = await res.json() as Row;
  assert.equal((data.ticket as Row).assigneeId, null);
  assert.equal(data.assignmentEmail, null);
  assert.equal(mailCount(), before, "unassign sends no email");
  assert.match(String(systemMessages[systemMessages.length - 1].body),
    /Assignment removed \(was Marcus Webb\) by Brian Modansky\./);

  // A member session cannot assign (manage_tickets permission).
  currentUser = { ...brian, id: 6, name: "Emily Chen",
    email: "emily@townhall.local", role: "MEMBER" };
  res = await patch({ assigneeId: 2 });
  assert.equal(res.status, 403);
  assert.equal(ticket.assigneeId, null);

  // Cross-origin mutation is rejected (CSRF backstop).
  currentUser = brian;
  res = await patch({ assigneeId: 2 },
    { origin: "https://evil.example.com" });
  assert.equal(res.status, 403);
  assert.equal(ticket.assigneeId, null);

  // Template defaults + settings card + picker wiring are present,
  // with no Actions column / Open button / Edit Ticket section.
  assert.equal(DEFAULT_TICKET_SETTINGS.emailTemplates.adminAssignment.enabled,
    true);
  assert.match(
    DEFAULT_TICKET_SETTINGS.emailTemplates.adminAssignment.subject,
    /Ticket assigned to you/);
  const legacy = sanitizeTicketSettings({ emailTemplates: {
    adminNewTicket: { subject: "Custom {subject}" } } });
  assert.equal(legacy.emailTemplates.adminAssignment.subject,
    DEFAULT_TICKET_SETTINGS.emailTemplates.adminAssignment.subject,
    "saved settings without the new template get the default");
  const listPage = readFileSync(
    join(process.cwd(), "templates/admin/tickets.html"), "utf8");
  assert.match(listPage, /id="ticket-assign-modal"/);
  assert.match(listPage, /Save Assignment/);
  assert.doesNotMatch(listPage, />Actions</);
  assert.doesNotMatch(listPage, /Edit Ticket/);
  const wiring = readFileSync(
    join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /data-ticket-assign/);
  assert.match(wiring, /Change Assignment/);
  assert.match(wiring, /"adminAssignment"/);
  const settingsPage = readFileSync(
    join(process.cwd(), "templates/admin/ticket-settings.html"), "utf8");
  assert.match(settingsPage, /data-template-card="adminAssignment"/);
  assert.match(settingsPage, /Admin — Ticket Assigned to You/);
});

test("template variable in href cannot become a javascript: link", () => {
  const rendered = renderTicketTemplate(
    { enabled: true, subject: "Hi {subject}",
      body: '<p><a href="{subject}">open</a> <a href="{ticket_url}">ticket</a></p>' },
    { subject: "javascript:alert(1)",
      ticket_url: "https://townhall.example.com/admin/tickets.html?ticket=1" } as never);
  assert.doesNotMatch(rendered.html, /javascript:/i);
  assert.match(rendered.html, /href="https:\/\/townhall\.example\.com\/admin\/tickets\.html\?ticket=1"/);
});
