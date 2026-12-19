import { handle, json, readBody } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import {
  NEWSLETTER_PERMISSION, SUBSCRIBER_INCLUDE, addNewsletterContact,
  newsletterWhere, serializeSubscriber,
} from "@/lib/newsletter";
import { getMailchimpConfigPublic } from "@/lib/mailchimp-db";

/**
 * Admin > Newsletter > View Email List. Search + status filter +
 * pagination; counts always describe the whole list. Gated by the
 * "manage_newsletter" role-permission (ADMIN always; Board by
 * default — the list is email addresses, so Moderators/Members do
 * not get it unless an admin grants it in Roles & Permissions).
 */


export const GET = handle(async (req: Request) => {
  await requireAdmin(req, NEWSLETTER_PERMISSION);
  const url = new URL(req.url);
  const { where } = newsletterWhere(url);
  const perPageRaw = Number(url.searchParams.get("perPage") || 10);
  const perPage = [5, 10, 20, 50, 100].includes(perPageRaw) ? perPageRaw : 10;
  const [total, subscribed, unsubscribed, filtered] = await Promise.all([
    prisma.newsletterSubscriber.count(),
    prisma.newsletterSubscriber.count({ where: { status: "SUBSCRIBED" } }),
    prisma.newsletterSubscriber.count({ where: { status: "UNSUBSCRIBED" } }),
    prisma.newsletterSubscriber.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(filtered / perPage));
  const pageRaw = Number(url.searchParams.get("page") || 1);
  const page = Number.isInteger(pageRaw)
    ? Math.min(Math.max(1, pageRaw), totalPages) : 1;
  const rows = await prisma.newsletterSubscriber.findMany({
    where,
    include: SUBSCRIBER_INCLUDE,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * perPage,
    take: perPage,
  });
  const mc = await getMailchimpConfigPublic();
  return json({
    // Mailchimp connection summary for the Export to Mailchimp
    // button (masked config only — never the API key).
    mailchimp: {
      enabled: mc.enabled, configured: mc.configured,
      audienceId: mc.audienceId, doubleOptIn: mc.doubleOptIn,
      tags: mc.tags, counts: mc.counts,
    },
    subscribers: rows.map((r) => serializeSubscriber(r as never)),
    counts: { total, subscribed, unsubscribed, filtered },
    pagination: { page, perPage, totalPages, total: filtered },
  });
});

/**
 * Add Email Contact (Brian 2026-12-19): an admin adds a contact by
 * hand — name/email/status/source/tags. Same manage_newsletter
 * gate as the list; handle() enforces same-origin CSRF on the POST.
 * Duplicates are refused (409 from lib/newsletter.ts, never
 * silently reactivated). The reply email and a support ticket are
 * opt-in checkboxes in the modal, off by default; a Subscribed
 * contact syncs to Mailchimp like a footer signup.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, NEWSLETTER_PERMISSION);
  rateLimitIp(req, "admin-newsletter-add", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const result = await addNewsletterContact({
    name: body.name,
    email: body.email,
    status: body.status,
    source: body.source,
    tags: body.tags,
    sendReply: body.sendReply,
    createTicket: body.createTicket,
    req,
  });
  await audit(me.id, "admin.newsletter.add",
    `newsletter:${result.subscriber.id}`,
    { email: result.subscriber.email, status: result.subscriber.status,
      source: result.subscriber.source, tags: result.subscriber.tags,
      ticketReference: result.ticket?.reference ?? null,
      replySent: result.email.replySent,
      mailchimpStatus: result.mailchimp.status,
      mailProblems: result.email.problems }, req);
  const row = await prisma.newsletterSubscriber.findUnique({
    where: { id: result.subscriber.id }, include: SUBSCRIBER_INCLUDE,
  }).catch(() => null);
  return json({
    ok: true,
    subscriber: row ? serializeSubscriber(row as never) : result.subscriber,
    ticket: result.ticket,
    mail: result.email,
    mailchimp: result.mailchimp,
  }, 201);
});
