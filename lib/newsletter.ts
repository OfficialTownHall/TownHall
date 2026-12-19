import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { ApiError, searchTerm } from "@/lib/api";
import { clientIp } from "@/lib/rate-limit";
import { isValidEmail, sendMail, type SendResult } from "@/lib/mail";
import { siteUrl } from "@/lib/site-origin";
import { BASE_PATH } from "@/lib/base-path";
import { sanitizeBlogHtml, blogHtmlToText } from "@/lib/sanitize-html";
import { attemptMailchimpSync } from "@/lib/mailchimp-db";
import {
  appendTicketSignature, createTicket, effectiveAdminEmail,
  effectiveTicketFrom, getTicketSettings, renderTicketTemplate,
  ticketLogoUrl, ticketSiteName, type TicketSettings,
} from "@/lib/tickets";

/**
 * Newsletter (Admin > NEWSLETTER, 2026-12-19).
 *
 * The footer newsletter form on the client site stores the email in
 * NewsletterSubscriber (Admin > Newsletter > View Email List, with
 * CSV export + print), opens a support ticket (source "newsletter",
 * so it lands in List Tickets and the admin notification email from
 * Ticket System Settings goes out with the form data), and emails
 * the subscriber the reply written in Newsletter Settings.
 *
 * From / logo / signature precedence is the ticket system's, so
 * there is one place to configure them: From = Ticket System
 * Settings From override when defined, else the system email
 * (Admin > Notifications; administrator fallback when blank); logo =
 * ticket custom email logo, else Template > Logo / shipped logo;
 * signature = Ticket System Settings signature, appended to the
 * reply. The subscriber + ticket are saved before any mail is
 * attempted — a mail failure never loses a signup.
 *
 * Settings live in SiteSetting "newsletter_settings" as JSON.
 *
 * Admins can also add a contact by hand (View Email List > Add
 * Email Contact, 2026-12-19): name/email/status/source/tags,
 * duplicates refused (409, never silently reactivated). The reply
 * email and a support ticket are OFF by default for hand-added
 * contacts and only happen if the admin ticks those boxes; a
 * Subscribed contact still syncs to Mailchimp like a signup.
 */

export const NEWSLETTER_SETTINGS_KEY = "newsletter_settings";
export const NEWSLETTER_PERMISSION = "manage_newsletter";

export interface NewsletterSettings {
  /** Footer form on/off. Off: signups are refused (existing list
   *  stays viewable/exportable). */
  enabled: boolean;
  /** Send the reply email below to each new subscriber. */
  replyEnabled: boolean;
  replySubject: string;
  /** Sanitized HTML (TinyMCE, email profile). Plain-text fallback
   *  is derived. Variables: {email} {name} {site_name}
   *  {unsubscribe_url}. */
  replyBody: string;
}

export const DEFAULT_NEWSLETTER_SETTINGS: NewsletterSettings = {
  enabled: true,
  replyEnabled: true,
  replySubject: "You're subscribed to the {site_name} newsletter",
  replyBody:
    "<p>Hello,</p>" +
    "<p>Thank you for subscribing to the <strong>{site_name}</strong> newsletter. " +
    "We have added <strong>{email}</strong> to our email list, and you will now " +
    "receive our latest news, announcements and updates by email.</p>" +
    "<p>You can unsubscribe at any time using the link below — no account or " +
    "password is needed:</p>" +
    '<p><a href="{unsubscribe_url}">Unsubscribe from the {site_name} newsletter</a></p>' +
    "<p>If you did not sign up for this newsletter, you can ignore this email " +
    "or use the unsubscribe link above and we will remove your address.</p>",
};

const cleanLine = (v: unknown, max: number): string =>
  (typeof v === "string" ? v : "")
    .replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

function boolOr(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (v === "true" || v === "1" || v === "on") return true;
  if (v === "false" || v === "0" || v === "off") return false;
  return fallback;
}

/** Merge stored/admin-supplied settings over the defaults, safely.
 *  The body is allowlist-sanitized here so a crafted payload can
 *  never store scripts/handlers; an emptied body/subject falls back
 *  to the shipped default rather than sending a blank reply. */
export function sanitizeNewsletterSettings(
  input: unknown,
  base: NewsletterSettings = DEFAULT_NEWSLETTER_SETTINGS,
): NewsletterSettings {
  const x = (input && typeof input === "object" && !Array.isArray(input))
    ? input as Record<string, unknown> : {};
  const subject = cleanLine(x.replySubject ?? base.replySubject, 200);
  const rawBody = typeof x.replyBody === "string"
    ? x.replyBody.slice(0, 20000) : base.replyBody;
  const body = sanitizeBlogHtml(rawBody);
  return {
    enabled: boolOr(x.enabled, base.enabled),
    replyEnabled: boolOr(x.replyEnabled, base.replyEnabled),
    replySubject: subject || DEFAULT_NEWSLETTER_SETTINGS.replySubject,
    replyBody: blogHtmlToText(body).trim()
      ? body : DEFAULT_NEWSLETTER_SETTINGS.replyBody,
  };
}

export async function getNewsletterSettings(): Promise<NewsletterSettings> {
  const row = await prisma.siteSetting
    .findUnique({ where: { key: NEWSLETTER_SETTINGS_KEY } }).catch(() => null);
  if (!row) return { ...DEFAULT_NEWSLETTER_SETTINGS };
  try {
    return sanitizeNewsletterSettings(JSON.parse(row.value));
  } catch {
    return { ...DEFAULT_NEWSLETTER_SETTINGS };
  }
}

export async function saveNewsletterSettings(
  settings: NewsletterSettings,
): Promise<NewsletterSettings> {
  const clean = sanitizeNewsletterSettings(settings);
  await prisma.siteSetting.upsert({
    where: { key: NEWSLETTER_SETTINGS_KEY },
    create: { key: NEWSLETTER_SETTINGS_KEY, value: JSON.stringify(clean) },
    update: { value: JSON.stringify(clean) },
  });
  return clean;
}

/** Normalise + validate a signup email. Throws ApiError(400). */
export function validateNewsletterEmail(v: unknown): string {
  const email = cleanLine(v, 254).toLowerCase();
  if (!email) throw new ApiError(400, "Please enter your email address");
  if (!isValidEmail(email)) {
    throw new ApiError(400, "Please enter a valid email address");
  }
  return email;
}

export function hashUnsubscribeToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newUnsubscribeToken(): string {
  return randomBytes(32).toString("hex");
}

export function unsubscribeUrl(token: string, req?: Request | null): string {
  const path = `/newsletter-unsubscribe.html?token=${encodeURIComponent(token)}`;
  return siteUrl(req ?? null, path) || `${BASE_PATH}${path}`;
}

export interface NewsletterVars {
  email: string;
  name: string;
  site_name: string;
  unsubscribe_url: string;
  [key: string]: string;
}

/**
 * Render the Newsletter Settings reply (subject + HTML + plain
 * text), with the ticket signature appended. If the edited body no
 * longer contains {unsubscribe_url}, an unsubscribe line is added
 * anyway — a subscriber must always be able to leave the list.
 */
export function renderNewsletterReply(
  settings: NewsletterSettings,
  ticketSettings: TicketSettings,
  vars: NewsletterVars,
): { subject: string; html: string; text: string } {
  const rendered = appendTicketSignature(
    renderTicketTemplate(
      { enabled: true, subject: settings.replySubject, body: settings.replyBody },
      vars),
    ticketSettings, vars);
  if (settings.replyBody.includes("{unsubscribe_url}") ||
      ticketSettings.signature.includes("{unsubscribe_url}")) {
    return rendered;
  }
  const esc = vars.unsubscribe_url
    .replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return {
    subject: rendered.subject,
    html: `${rendered.html}\n<p><a href="${esc}">Unsubscribe from the ` +
      `${vars.site_name.replace(/&/g, "&amp;").replace(/</g, "&lt;")} newsletter</a></p>`,
    text: `${rendered.text}\n\nUnsubscribe: ${vars.unsubscribe_url}`,
  };
}

const NEWSLETTER_FOOTER =
  "You are receiving this because this email address was subscribed " +
  "to the newsletter on our website. Use the unsubscribe link in " +
  "this email to remove it at any time.";

/** Email the Newsletter Settings reply to one subscriber. Never
 *  throws; the outcome is returned for logging/reporting. */
export async function emailNewsletterReply(opts: {
  email: string;
  name?: string | null;
  token: string;
  settings: NewsletterSettings;
  ticketSettings: TicketSettings;
  req?: Request | null;
  subjectPrefix?: string;
}): Promise<{ result: SendResult | null; problems: string[] }> {
  const problems: string[] = [];
  if (!opts.settings.replyEnabled) return { result: null, problems };
  const vars: NewsletterVars = {
    email: opts.email,
    name: opts.name || "there",
    site_name: await ticketSiteName(),
    unsubscribe_url: unsubscribeUrl(opts.token, opts.req),
  };
  const rendered = renderNewsletterReply(
    opts.settings, opts.ticketSettings, vars);
  const { from } = await effectiveTicketFrom(opts.ticketSettings);
  if (!from) {
    problems.push(
      "No system email is set in Admin > Notifications and no " +
      "administrator account email is available, so the newsletter " +
      "reply was not sent.");
    return {
      result: { sent: 0, failed: 0, transport: null,
        skipped: problems[0], errors: [] },
      problems,
    };
  }
  const { email: adminEmail } = await effectiveAdminEmail(opts.ticketSettings);
  const origin = opts.req
    ? siteUrl(opts.req, "/")?.replace(/\/$/, "") : null;
  const result = await sendMail({
    from,
    to: [opts.email],
    subject: `${opts.subjectPrefix || ""}${rendered.subject}`,
    text: rendered.text,
    bodyHtml: rendered.html,
    replyTo: adminEmail || null,
    origin,
    logoUrl: ticketLogoUrl(opts.ticketSettings, origin),
    footerText: NEWSLETTER_FOOTER,
  }).catch((e: unknown) => {
    problems.push(
      `Newsletter reply failed: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  });
  if (result && result.sent === 0) {
    problems.push(result.skipped ||
      `Newsletter reply was not sent (${result.errors.join("; ") || "unknown error"})`);
  }
  for (const p of problems) console.error(`[newsletter] ${opts.email}: ${p}`);
  return { result, problems };
}

export interface NewsletterSignupResult {
  subscriber: {
    id: number; email: string; status: string;
    subscribedAt: Date; createdAt: Date;
  };
  /** True when the address was already on the list: nothing new is
   *  created and no ticket/email is sent again. */
  alreadySubscribed: boolean;
  /** True when a previously unsubscribed address signed up again. */
  resubscribed: boolean;
  ticket: { id: number; reference: string } | null;
  email: {
    replySent: boolean;
    adminSent: boolean;
    problems: string[];
  };
  mailchimp: { status: string; message: string };
}

/**
 * One footer-form signup: store the email, open the ticket (admin
 * notification from Ticket System Settings), then send the
 * Newsletter Settings reply to the subscriber. The subscriber row
 * is committed first; ticket/mail problems are reported, never
 * fatal to the signup.
 */
export async function subscribeToNewsletter(opts: {
  email: unknown;
  pageUrl?: unknown;
  user?: { id: number; name: string; email: string } | null;
  req?: Request | null;
}): Promise<NewsletterSignupResult> {
  const email = validateNewsletterEmail(opts.email);
  const settings = await getNewsletterSettings();
  if (!settings.enabled) {
    throw new ApiError(503,
      "Newsletter signups are currently switched off. Please try again later.");
  }
  const pageUrl = cleanLine(opts.pageUrl, 500);
  const ipAddress = opts.req ? clientIp(opts.req).slice(0, 64) : null;
  const linkedUserId = opts.user &&
    opts.user.email.toLowerCase() === email ? opts.user.id : null;
  const now = new Date();
  const token = newUnsubscribeToken();
  const tokenHash = hashUnsubscribeToken(token);

  const existing = await prisma.newsletterSubscriber
    .findUnique({ where: { email } }).catch(() => null);
  if (existing && existing.status === "SUBSCRIBED") {
    // Brian 2026-12-19: submitting the form sends the confirmation
    // email immediately, even if already subscribed. Rotate the
    // unsubscribe token so the resent email's link works, then
    // await the mail transport before responding (not queued).
    const dupSettings = await getNewsletterSettings();
    const dupTicketSettings = await getTicketSettings();
    await prisma.newsletterSubscriber.update({
      where: { id: existing.id },
      data: { unsubscribeTokenHash: tokenHash, lastSignupAt: now },
    }).catch(() => null);
    const dupReply = await emailNewsletterReply({
      email, name: existing.name, token,
      settings: dupSettings, ticketSettings: dupTicketSettings,
      req: opts.req,
    });
    return {
      subscriber: existing,
      alreadySubscribed: true,
      resubscribed: false,
      ticket: null,
      email: {
        replySent: Boolean(dupReply.result?.sent),
        adminSent: false,
        problems: dupReply.problems,
      },
      mailchimp: { status: "skipped",
        message: "Already subscribed — not synced again." },
    };
  }

  let subscriber;
  try {
    subscriber = existing
      ? await prisma.newsletterSubscriber.update({
          where: { id: existing.id },
          data: {
            status: "SUBSCRIBED",
            name: linkedUserId && opts.user ? opts.user.name : existing.name,
            source: "footer",
            pageUrl: pageUrl || existing.pageUrl,
            ipAddress,
            userId: linkedUserId ?? existing.userId,
            unsubscribeTokenHash: tokenHash,
            subscribedAt: now,
            unsubscribedAt: null,
            lastSignupAt: now,
          },
        })
      : await prisma.newsletterSubscriber.create({
          data: {
            email, status: "SUBSCRIBED", source: "footer",
            name: linkedUserId && opts.user ? opts.user.name : null,
            pageUrl: pageUrl || null, ipAddress,
            userId: linkedUserId, unsubscribeTokenHash: tokenHash,
            subscribedAt: now, lastSignupAt: now,
          },
        });
  } catch (e) {
    // Lost a race with a simultaneous signup of the same address:
    // the unique email row now exists — treat as already subscribed.
    const raced = await prisma.newsletterSubscriber
      .findUnique({ where: { email } }).catch(() => null);
    if (raced && raced.status === "SUBSCRIBED") {
      return {
        subscriber: raced, alreadySubscribed: true, resubscribed: false,
        ticket: null,
        email: { replySent: false, adminSent: false, problems: [] },
        mailchimp: { status: "skipped",
          message: "Already subscribed — not synced again." },
      };
    }
    throw e;
  }

  const problems: string[] = [];
  const ticketSettings = await getTicketSettings();
  let ticket: { id: number; reference: string } | null = null;
  let adminSent = false;
  try {
    const created = await createTicket({
      body: {
        requesterName: linkedUserId && opts.user
          ? opts.user.name : "Newsletter Subscriber",
        requesterEmail: email,
        subject: "Newsletter signup",
        description:
          `${email} subscribed to the newsletter using the form at ` +
          `the bottom of the website` +
          (existing ? " (this address had previously unsubscribed " +
            "and has now signed up again)" : "") + ".",
        category: "Newsletter Signup",
        source: "newsletter",
        pageUrl,
        formData: {
          Form: "Newsletter signup (website footer)",
          Email: email,
        },
      },
      settings: ticketSettings,
      staff: false,
      requesterUserId: linkedUserId,
      req: opts.req,
      // The subscriber gets the Newsletter Settings reply below
      // instead of the ticket confirmation template.
      emailRequester: false,
    });
    ticket = { id: created.ticket.id, reference: created.ticket.reference };
    adminSent = Boolean(created.mail.admin?.sent);
    problems.push(...created.mail.problems);
    await prisma.newsletterSubscriber.update({
      where: { id: subscriber.id }, data: { ticketId: ticket.id },
    }).catch(() => null);
  } catch (e) {
    // e.g. ticket system switched off: the signup is still saved.
    const msg = e instanceof Error ? e.message : String(e);
    problems.push(`Support ticket was not created: ${msg}`);
    console.error(`[newsletter] ${email}: ticket not created: ${msg}`);
  }

  const reply = await emailNewsletterReply({
    email, name: subscriber.name, token, settings, ticketSettings,
    req: opts.req,
  });
  problems.push(...reply.problems);

  // Mailchimp (if enabled in Newsletter Settings): best-effort,
  // after the local record + ticket + reply are safely stored. A
  // Mailchimp failure is logged/recorded, never fatal.
  const mailchimp = await attemptMailchimpSync(
    { id: subscriber.id, email, tags: subscriber.tags }, "signup");
  if (mailchimp.status === "failed") {
    problems.push(`Mailchimp sync failed: ${mailchimp.message}`);
  }

  return {
    subscriber,
    alreadySubscribed: false,
    resubscribed: Boolean(existing),
    ticket,
    email: {
      replySent: Boolean(reply.result?.sent),
      adminSent,
      problems,
    },
    mailchimp,
  };
}

export interface NewsletterContactResult {
  subscriber: {
    id: number; name: string | null; email: string; status: string;
    source: string; tags: string | null;
    subscribedAt: Date; createdAt: Date;
  };
  ticket: { id: number; reference: string } | null;
  email: { replySent: boolean; adminSent: boolean; problems: string[] };
  mailchimp: { status: string; message: string };
}

/** Normalise per-contact tags like the Mailchimp settings tags. */
export function sanitizeContactTags(v: unknown): string[] {
  const raw = Array.isArray(v) ? v
    : typeof v === "string" ? v.split(/[,\n]/) : [];
  const out: string[] = [];
  for (const item of raw) {
    const tag = (typeof item === "string" ? item : "")
      .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ")
      .trim().slice(0, 100);
    if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      out.push(tag);
    }
    if (out.length >= 20) break;
  }
  return out;
}

/**
 * Add a contact by hand from Admin > Newsletter > View Email List
 * (Brian 2026-12-19). Ignores the footer form on/off switch (the
 * admin is curating the list), refuses duplicates with 409 — an
 * existing address is never overwritten or silently reactivated —
 * and only creates a ticket / sends the reply email when the
 * admin explicitly asks (both off by default). A Subscribed
 * contact syncs to Mailchimp like a signup; an Unsubscribed one
 * is never sent there. The row is committed first; ticket/mail/
 * Mailchimp problems are reported, never fatal.
 */
export async function addNewsletterContact(opts: {
  name?: unknown;
  email: unknown;
  status?: unknown;
  source?: unknown;
  tags?: unknown;
  sendReply?: unknown;
  createTicket?: unknown;
  req?: Request | null;
}): Promise<NewsletterContactResult> {
  const email = validateNewsletterEmail(opts.email);
  const name = cleanLine(opts.name, 120) || null;
  const statusRaw = cleanLine(opts.status, 20).toUpperCase();
  if (statusRaw && !["SUBSCRIBED", "UNSUBSCRIBED"].includes(statusRaw)) {
    throw new ApiError(400, "Status must be Subscribed or Unsubscribed");
  }
  const status = statusRaw === "UNSUBSCRIBED" ? "UNSUBSCRIBED" : "SUBSCRIBED";
  const source = cleanLine(opts.source, 200) || "Added by admin";
  const tags = sanitizeContactTags(opts.tags).join(", ") || null;
  const sendReply = boolOr(opts.sendReply, false);
  const createTicketOpt = boolOr(opts.createTicket, false);

  const existing = await prisma.newsletterSubscriber
    .findUnique({ where: { email } }).catch(() => null);
  if (existing) {
    throw new ApiError(409,
      `${email} is already on the email list (` +
      `${existing.status === "SUBSCRIBED" ? "Subscribed" : "Unsubscribed"}` +
      `), so no duplicate was added.` +
      (existing.status === "UNSUBSCRIBED"
        ? " Delete that row first if they have asked to rejoin, then add them again."
        : ""));
  }
  const now = new Date();
  const token = newUnsubscribeToken();
  let subscriber;
  try {
    // Link to a member account with the same address, like signups.
    const member = await prisma.user.findUnique({
      where: { email }, select: { id: true },
    }).catch(() => null);
    subscriber = await prisma.newsletterSubscriber.create({
      data: {
        name, email, status: status as never, source, tags,
        userId: member?.id ?? null,
        unsubscribeTokenHash: hashUnsubscribeToken(token),
        subscribedAt: now, lastSignupAt: now,
        unsubscribedAt: status === "UNSUBSCRIBED" ? now : null,
      },
    });
  } catch (e) {
    const raced = await prisma.newsletterSubscriber
      .findUnique({ where: { email } }).catch(() => null);
    if (raced) {
      throw new ApiError(409,
        `${email} is already on the email list, so no duplicate was added.`);
    }
    throw e;
  }

  const problems: string[] = [];
  const settings = await getNewsletterSettings();
  const ticketSettings = await getTicketSettings();
  let ticket: { id: number; reference: string } | null = null;
  let adminSent = false;
  if (createTicketOpt) {
    try {
      const created = await createTicket({
        body: {
          requesterName: name || email,
          requesterEmail: email,
          subject: "Newsletter contact added",
          description:
            `${name ? `${name} (${email})` : email} was added to the ` +
            `newsletter email list by an admin (Admin > Newsletter > ` +
            `View Email List > Add Email Contact).`,
          category: "Newsletter Signup",
          source: "admin",
          formData: {
            Form: "Add Email Contact (admin panel)",
            Name: name || "(not given)",
            Email: email,
            Status: status === "SUBSCRIBED" ? "Subscribed" : "Unsubscribed",
            Source: source,
            Tags: tags || "(none)",
          },
        },
        settings: ticketSettings,
        staff: true,
        requesterUserId: subscriber.userId,
        req: opts.req,
        emailRequester: false,
      });
      ticket = { id: created.ticket.id, reference: created.ticket.reference };
      adminSent = Boolean(created.mail.admin?.sent);
      problems.push(...created.mail.problems);
      await prisma.newsletterSubscriber.update({
        where: { id: subscriber.id }, data: { ticketId: ticket.id },
      }).catch(() => null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      problems.push(`Support ticket was not created: ${msg}`);
      console.error(`[newsletter] ${email}: ticket not created: ${msg}`);
    }
  }

  let replySent = false;
  if (sendReply && status === "SUBSCRIBED") {
    if (!settings.replyEnabled) {
      problems.push(
        "The newsletter reply email is switched off in Newsletter " +
        "Settings, so no reply was sent.");
    } else {
      const reply = await emailNewsletterReply({
        email, name, token, settings, ticketSettings, req: opts.req,
      });
      replySent = Boolean(reply.result?.sent);
      problems.push(...reply.problems);
    }
  }

  const mailchimp = status === "SUBSCRIBED"
    ? await attemptMailchimpSync(
        { id: subscriber.id, email, tags }, "signup")
    : { status: "skipped",
        message: "Unsubscribed contacts are not sent to Mailchimp." };
  if (mailchimp.status === "failed") {
    problems.push(`Mailchimp sync failed: ${mailchimp.message}`);
  }
  return {
    subscriber, ticket,
    email: { replySent, adminSent, problems },
    mailchimp,
  };
}

/** Unsubscribe by the token from the reply email. Idempotent. */
export async function unsubscribeFromNewsletter(
  token: unknown,
): Promise<{ email: string; alreadyUnsubscribed: boolean }> {
  const raw = typeof token === "string" ? token.trim() : "";
  if (!/^[a-f0-9]{64}$/i.test(raw)) {
    throw new ApiError(400,
      "This unsubscribe link is not valid. Please use the link " +
      "from your newsletter email.");
  }
  const row = await prisma.newsletterSubscriber.findUnique({
    where: { unsubscribeTokenHash: hashUnsubscribeToken(raw.toLowerCase()) },
  }).catch(() => null);
  if (!row) {
    throw new ApiError(404,
      "This unsubscribe link is no longer valid — the address may " +
      "already have been removed from the list.");
  }
  if (row.status === "UNSUBSCRIBED") {
    return { email: row.email, alreadyUnsubscribed: true };
  }
  await prisma.newsletterSubscriber.update({
    where: { id: row.id },
    data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date() },
  });
  // Mirror the unsubscribe in Mailchimp when sync is on; a failure
  // is recorded on the row and never undoes the local unsubscribe.
  await attemptMailchimpSync(
    { id: row.id, email: row.email }, "unsubscribe").catch(() => null);
  return { email: row.email, alreadyUnsubscribed: false };
}

/** Admin API shape (never exposes the token hash / IP by default
 *  in list rows beyond what staff need to identify a signup). */
export function serializeSubscriber(row: {
  id: number; name?: string | null; email: string; status: string;
  source: string; tags?: string | null;
  pageUrl: string | null; userId: number | null;
  ticketId: number | null;
  ticket?: { id: number; reference: string } | null;
  user?: { id: number; name: string; email: string } | null;
  mailchimpStatus?: string | null;
  mailchimpSyncedAt?: Date | null;
  mailchimpError?: string | null;
  subscribedAt: Date; unsubscribedAt: Date | null;
  lastSignupAt: Date; createdAt: Date; updatedAt: Date;
}): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name ?? null,
    email: row.email,
    tags: row.tags ?? null,
    status: row.status,
    source: row.source,
    pageUrl: row.pageUrl,
    userId: row.userId,
    user: row.user ?? null,
    ticketId: row.ticketId,
    ticket: row.ticket ?? null,
    mailchimpStatus: row.mailchimpStatus ?? null,
    mailchimpSyncedAt: row.mailchimpSyncedAt ?? null,
    mailchimpError: row.mailchimpError ?? null,
    subscribedAt: row.subscribedAt,
    unsubscribedAt: row.unsubscribedAt,
    lastSignupAt: row.lastSignupAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * One CSV cell, formula-safe: values a spreadsheet would execute
 * (=, +, -, @, |, % even after leading whitespace/control chars)
 * are prefixed with an apostrophe, and
 * every cell is quoted with internal quotes doubled.
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[\s\u0000-\u001f\ufeff]*[=+\-@|%]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function subscribersToCsv(rows: Array<{
  id: number; name?: string | null; email: string; status: string;
  source: string; tags?: string | null;
  pageUrl: string | null;
  ticket?: { reference: string } | null;
  mailchimpStatus?: string | null;
  mailchimpSyncedAt?: Date | null;
  subscribedAt: Date; unsubscribedAt: Date | null;
  lastSignupAt: Date; createdAt: Date;
}>): string {
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : "");
  const lines = [[
    "Name", "Email", "Status", "Source", "Tags", "Page", "Ticket Reference",
    "Mailchimp Status", "Mailchimp Synced At",
    "Subscribed At", "Unsubscribed At", "Last Signup At", "Added At",
  ].map(csvCell).join(",")];
  for (const r of rows) {
    lines.push([
      r.name || "", r.email,
      r.status === "SUBSCRIBED" ? "Subscribed" : "Unsubscribed",
      r.source, r.tags || "", r.pageUrl || "", r.ticket?.reference || "",
      r.mailchimpStatus || "", iso(r.mailchimpSyncedAt ?? null),
      iso(r.subscribedAt), iso(r.unsubscribedAt),
      iso(r.lastSignupAt), iso(r.createdAt),
    ].map(csvCell).join(","));
  }
  // BOM so Excel reads UTF-8 correctly; CRLF line endings.
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** Search/status filter shared by the admin list + CSV export. */
export function newsletterWhere(url: URL) {
  const q = searchTerm(url.searchParams.get("q"));
  const statusRaw = (url.searchParams.get("status") || "all").toUpperCase();
  if (!["ALL", "SUBSCRIBED", "UNSUBSCRIBED"].includes(statusRaw)) {
    throw new ApiError(400, "Invalid status filter");
  }
  return {
    where: {
      ...(statusRaw === "ALL" ? {} : { status: statusRaw as never }),
      ...(q ? { OR: [
        { email: { contains: q } },
        { name: { contains: q } },
        { source: { contains: q } },
        { tags: { contains: q } },
      ] } : {}),
    },
    status: statusRaw,
    q: url.searchParams.get("q")?.trim().slice(0, 100) || "",
  };
}

export const SUBSCRIBER_INCLUDE = {
  ticket: { select: { id: true, reference: true } },
  user: { select: { id: true, name: true, email: true } },
} as const;
