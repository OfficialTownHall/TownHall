/** Newsletter + Mailchimp tests. Run: npm run test:newsletter
 *  Covers settings sanitisation, reply rendering/variables, CSV
 *  formula safety, a full signup (subscriber + ticket + admin
 *  notification + subscriber reply through a fake sendmail),
 *  duplicate handling, unsubscribe tokens, and Mailchimp sync
 *  against a stub fetch (official PUT upsert, double opt-in
 *  pending, tags, sync-existing status_if_new, error redaction,
 *  encrypted/masked API key, SSRF-safe dc validation).
 *  No real mail or Mailchimp request leaves the machine, and no
 *  real credentials are used — the stub key is a test fixture. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync, readFileSync, writeFileSync, chmodSync, existsSync,
  readdirSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { prisma } from "../lib/prisma";
import {
  DEFAULT_NEWSLETTER_SETTINGS, sanitizeNewsletterSettings,
  validateNewsletterEmail, renderNewsletterReply, csvCell,
  subscribersToCsv, subscribeToNewsletter, unsubscribeFromNewsletter,
  addNewsletterContact, sanitizeContactTags,
  hashUnsubscribeToken,
} from "../lib/newsletter";
import {
  DEFAULT_TICKET_SETTINGS, sanitizeTicketSettings,
} from "../lib/tickets";
import {
  deriveServerPrefix, validateServerPrefix, validateAudienceId,
  encryptMailchimpKey, decryptMailchimpKey, mailchimpConfigPublic,
  mailchimpCredentials, subscriberHash, syncMailchimpMember,
  testMailchimpConnection, redactMailchimpError, MailchimpError,
  type MailchimpConfigRow,
} from "../lib/mailchimp";
import { attemptMailchimpSync } from "../lib/mailchimp-db";

const settings = new Map<string, string>();
const tmp = mkdtempSync(join(tmpdir(), "th-newsletter-"));
const capture = join(tmp, "sendmail-capture.txt");
type Row = Record<string, unknown>;
const subscribers: Row[] = [];
const tickets: Row[] = [];
let nextSubId = 1;
let nextTicketId = 1;
let mailchimpRow: Row | null = null;
// Test fixture only — ends in -us21 so dc derivation works; deliberately
// not hex-shaped so secret scanners don't flag it as a real Mailchimp key.
const STUB_KEY = "stub-mailchimp-key-for-tests-us21";

function capturedMessages(): string[] {
  if (!existsSync(capture)) return [];
  return readFileSync(capture, "utf8").split("---MESSAGE-END---")
    .map((m) => m.trim()).filter(Boolean);
}

before(() => {
  settings.set("ticket_system_settings", JSON.stringify({
    ...DEFAULT_TICKET_SETTINGS,
    adminNotificationEmail: "admin@example.com",
    fromEmail: "news@example.com", fromName: "TownHall News",
  }));
  settings.set("site_name", "TownHall");
  (prisma as never as Record<string, unknown>).siteSetting = {
    findMany: async ({ where }: { where: { key: { in: string[] } } }) =>
      where.key.in.filter((k) => settings.has(k))
        .map((k) => ({ key: k, value: settings.get(k)! })),
    findUnique: async ({ where }: { where: { key: string } }) =>
      settings.has(where.key)
        ? { key: where.key, value: settings.get(where.key)! } : null,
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
      const row = { ...data, id: nextTicketId++,
        createdAt: new Date(), updatedAt: new Date() };
      tickets.push(row);
      return row;
    },
    update: async ({ where, data }: { where: { id: number }; data: Row }) => {
      const row = tickets.find((t) => t.id === where.id)!;
      Object.assign(row, data);
      return { ...row, assignee: null, requesterUser: null,
        createdBy: null, _count: { messages: 1 } };
    },
  };
  (prisma as never as Record<string, unknown>).newsletterSubscriber = {
    findUnique: async ({ where }: { where: Row }) => {
      const row = subscribers.find((r) =>
        (where.email && r.email === where.email) ||
        (where.id && r.id === where.id) ||
        (where.unsubscribeTokenHash &&
          r.unsubscribeTokenHash === where.unsubscribeTokenHash));
      return row ? { ...row } : null;
    },
    create: async ({ data }: { data: Row }) => {
      const row = { ...data, id: nextSubId++, ticketId: null,
        mailchimpStatus: null, mailchimpSyncedAt: null,
        mailchimpError: null, unsubscribedAt: null,
        createdAt: new Date(), updatedAt: new Date() };
      subscribers.push(row);
      return { ...row };
    },
    update: async ({ where, data }: { where: { id: number }; data: Row }) => {
      const row = subscribers.find((r) => r.id === where.id)!;
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined) row[k] = v;
      }
      row.updatedAt = new Date();
      return { ...row };
    },
    count: async ({ where }: { where?: Row } = {}) =>
      subscribers.filter((r) => !where ||
        Object.entries(where).every(([k, v]) => r[k] === v)).length,
    findMany: async () => subscribers.map((r) => ({ ...r })),
  };
  (prisma as never as Record<string, unknown>).mailchimpConfig = {
    findUnique: async () => mailchimpRow ? { ...mailchimpRow } : null,
    upsert: async ({ create, update }: never) => {
      mailchimpRow = mailchimpRow
        ? { ...mailchimpRow, ...(update as Row) }
        : { ...(create as Row) };
      return { ...mailchimpRow };
    },
    update: async ({ data }: { data: Row }) => {
      mailchimpRow = { ...(mailchimpRow || { id: 1 }), ...data };
      return { ...mailchimpRow };
    },
  };
  const fake = join(tmp, "sendmail");
  writeFileSync(fake,
    `#!/bin/sh\ncat >> ${capture}\nprintf '\\n---MESSAGE-END---\\n' >> ${capture}\n`);
  chmodSync(fake, 0o755);
  process.env.TOWNHALL_SENDMAIL_PATH = fake;
  delete process.env.SMTP_HOST;
  process.env.APP_URL = "https://townhall.example.com";
  process.env.MAILCHIMP_CONFIG_ENCRYPTION_KEY = "test-encryption-passphrase";
});

after(() => {
  delete process.env.TOWNHALL_SENDMAIL_PATH;
  delete process.env.APP_URL;
  delete process.env.MAILCHIMP_CONFIG_ENCRYPTION_KEY;
});

test("settings: prefilled reply, sanitisation, empty falls back", () => {
  const d = DEFAULT_NEWSLETTER_SETTINGS;
  // "Send the reply email" is checked by default (Brian, 2026-12-19):
  // fresh/default settings on, an explicit admin off is preserved.
  assert.equal(d.replyEnabled, true);
  assert.equal(sanitizeNewsletterSettings({}).replyEnabled, true);
  assert.equal(
    sanitizeNewsletterSettings({ replyEnabled: false }).replyEnabled, false);
  assert.match(d.replySubject, /\{site_name\}/);
  assert.match(d.replyBody, /\{email\}/);
  assert.match(d.replyBody, /\{unsubscribe_url\}/);
  const s = sanitizeNewsletterSettings({
    enabled: false, replySubject: "Hi\r\nBcc: x@y.z",
    replyBody: '<p onclick="evil()">Hello</p><script>alert(1)</script>',
  });
  assert.equal(s.enabled, false);
  assert.doesNotMatch(s.replySubject, /[\r\n]/);
  assert.doesNotMatch(s.replyBody, /script|onclick/i);
  const empty = sanitizeNewsletterSettings({ replySubject: "", replyBody: "<p></p>" });
  assert.equal(empty.replySubject, d.replySubject);
  assert.equal(empty.replyBody, d.replyBody);
});

test("email validation", () => {
  assert.equal(validateNewsletterEmail("  Emily@Example.COM "), "emily@example.com");
  assert.throws(() => validateNewsletterEmail("not-an-email"), /valid email/);
  assert.throws(() => validateNewsletterEmail(""), /enter your email/);
  assert.throws(() => validateNewsletterEmail("a@b"), /valid email/);
});

test("reply rendering: variables, signature, unsubscribe guaranteed", () => {
  const ticketSettings = sanitizeTicketSettings({
    signature: "<p>Thank you,<br>{site_name} Support</p>",
  });
  const vars = {
    email: "emily@example.com", name: "Emily Chen", site_name: "TownHall",
    unsubscribe_url: "https://townhall.example.com/newsletter-unsubscribe.html?token=abc",
  };
  const r = renderNewsletterReply(
    DEFAULT_NEWSLETTER_SETTINGS, ticketSettings, vars);
  assert.match(r.subject, /TownHall newsletter/);
  assert.match(r.html, /emily@example\.com/);
  assert.match(r.html, /token=abc/);
  assert.match(r.html, /TownHall Support/);
  assert.match(r.text, /Unsubscribe/);
  // Admin removed the variable: link is appended anyway.
  const noVar = renderNewsletterReply(
    { ...DEFAULT_NEWSLETTER_SETTINGS, replyBody: "<p>Welcome!</p>" },
    ticketSettings, vars);
  assert.match(noVar.html, /token=abc/);
  assert.match(noVar.text, /Unsubscribe: https:/);
});

test("CSV is formula-safe, quoted, BOM + CRLF", () => {
  assert.equal(csvCell("=2+5"), `"'=2+5"`);
  assert.equal(csvCell("  @SUM(A1)"), `"'  @SUM(A1)"`);
  assert.equal(csvCell("+cmd"), `"'+cmd"`);
  assert.equal(csvCell("-cmd"), `"'-cmd"`);
  assert.equal(csvCell('a"b,c'), `"a""b,c"`);
  const csv = subscribersToCsv([{
    id: 1, email: "=evil@example.com", status: "SUBSCRIBED",
    source: "footer", pageUrl: "/index.html",
    ticket: { reference: "TH-0001" }, mailchimpStatus: "synced",
    mailchimpSyncedAt: new Date("2026-12-19T12:00:00Z"),
    subscribedAt: new Date("2026-12-19T12:00:00Z"),
    unsubscribedAt: null, lastSignupAt: new Date("2026-12-19T12:00:00Z"),
    createdAt: new Date("2026-12-19T12:00:00Z"),
  }]);
  assert.ok(csv.startsWith("﻿"));
  assert.match(csv, /\r\n/);
  assert.match(csv, /"'=evil@example\.com"/);
  assert.match(csv, /Mailchimp Status/);
  const csv2 = subscribersToCsv([{
    id: 2, name: "Jane Cooper", email: "jane@example.com",
    status: "SUBSCRIBED", source: "Added by admin", tags: "board, vip",
    pageUrl: null, ticket: null, mailchimpStatus: null,
    mailchimpSyncedAt: null,
    subscribedAt: new Date(), unsubscribedAt: null,
    lastSignupAt: new Date(), createdAt: new Date(),
  }]);
  assert.match(csv2, /"Name","Email","Status","Source","Tags"/);
  assert.match(csv2, /"Jane Cooper","jane@example\.com","Subscribed","Added by admin","board, vip"/);
  assert.doesNotMatch(csv, /api[_-]?key/i);
});

test("signup: subscriber + ticket + admin mail + reply; duplicate is a no-op", async () => {
  const result = await subscribeToNewsletter({
    email: "Emily@Example.com", pageUrl: "/index.html",
  });
  assert.equal(result.alreadySubscribed, false);
  assert.equal(result.subscriber.email, "emily@example.com");
  assert.ok(result.ticket?.reference);
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].source, "newsletter");
  assert.equal(tickets[0].category, "Newsletter Signup");
  assert.equal(subscribers[0].ticketId, result.ticket!.id);
  assert.equal(result.email.replySent, true);
  assert.equal(result.email.adminSent, true);
  assert.equal(result.mailchimp.status, "skipped");
  const msgs = capturedMessages();
  assert.equal(msgs.length, 2, "admin notification + subscriber reply");
  const admin = msgs.find((m) => /^To: <admin@example\.com>/m.test(m))!;
  const reply = msgs.find((m) => /^To: <emily@example\.com>/m.test(m))!;
  assert.ok(admin && reply);
  assert.match(admin, /Newsletter signup/);
  assert.match(admin, /emily@example\.com/);
  assert.match(reply, /subscribed to the TownHall newsletter/);
  assert.match(reply, /newsletter-unsubscribe\.html\?token=[a-f0-9]{64}/);
  assert.match(reply, /From: TownHall News <news@example\.com>/);
  // Stored token is a hash, never the plaintext from the email.
  const token = reply.match(/token=([a-f0-9]{64})/)![1];
  assert.equal(subscribers[0].unsubscribeTokenHash,
    hashUnsubscribeToken(token));
  assert.notEqual(subscribers[0].unsubscribeTokenHash, token);

  const dup = await subscribeToNewsletter({ email: "emily@example.com" });
  assert.equal(dup.alreadySubscribed, true);
  assert.equal(tickets.length, 1, "no duplicate ticket");
  assert.equal(capturedMessages().length, 3, "duplicate signup resends confirmation (Brian 2026-12-19)");

  await assert.rejects(
    () => subscribeToNewsletter({ email: "nope" }), /valid email/);
});

test("unsubscribe: token, idempotent, invalid rejected, resubscribe works", async () => {
  const reply = capturedMessages()
    .filter((m) => /^To: <emily@example\.com>/m.test(m)).at(-1)!;
  const token = reply.match(/token=([a-f0-9]{64})/)![1];
  const out = await unsubscribeFromNewsletter(token);
  assert.equal(out.email, "emily@example.com");
  assert.equal(subscribers[0].status, "UNSUBSCRIBED");
  const again = await unsubscribeFromNewsletter(token);
  assert.equal(again.alreadyUnsubscribed, true);
  await assert.rejects(() => unsubscribeFromNewsletter("xyz"), /not valid/);
  await assert.rejects(
    () => unsubscribeFromNewsletter("a".repeat(64)), /no longer valid/);
  const back = await subscribeToNewsletter({ email: "emily@example.com" });
  assert.equal(back.resubscribed, true);
  assert.equal(subscribers[0].status, "SUBSCRIBED");
  assert.equal(tickets.length, 2, "resubscribe opens a new ticket");
});

test("reply toggle: unchecked sends no reply; reset defaults sends again", async () => {
  settings.set("newsletter_settings", JSON.stringify({
    ...DEFAULT_NEWSLETTER_SETTINGS, replyEnabled: false,
  }));
  const off = await subscribeToNewsletter({ email: "off@example.com" });
  assert.equal(off.email.replySent, false);
  assert.ok(!capturedMessages().some(
    (m) => /^To: <off@example\.com>/m.test(m)), "no reply when unchecked");
  // Reset to defaults (what POST action=reset stores): checked again.
  settings.set("newsletter_settings",
    JSON.stringify(DEFAULT_NEWSLETTER_SETTINGS));
  const on = await subscribeToNewsletter({ email: "on@example.com" });
  assert.equal(on.email.replySent, true);
  assert.ok(capturedMessages().some(
    (m) => /^To: <on@example\.com>/m.test(m)), "reply sent after reset");
});

test("add contact: defaults no ticket/reply, opt-ins, duplicate 409", async () => {
  const ticketsBefore = tickets.length;
  const msgsBefore = capturedMessages().length;
  const added = await addNewsletterContact({
    name: "  Jane   Cooper ", email: "Jane@Example.com",
    status: "SUBSCRIBED", source: "", tags: "board, Board, volunteers",
  });
  assert.equal(added.subscriber.name, "Jane Cooper");
  assert.equal(added.subscriber.email, "jane@example.com");
  assert.equal(added.subscriber.source, "Added by admin");
  assert.equal(added.subscriber.tags, "board, volunteers");
  assert.equal(added.ticket, null, "no ticket by default");
  assert.equal(added.email.replySent, false, "no reply by default");
  assert.equal(tickets.length, ticketsBefore);
  assert.equal(capturedMessages().length, msgsBefore, "no mail by default");
  assert.equal(added.mailchimp.status, "skipped");
  assert.deepEqual(sanitizeContactTags(" a, A ,b,, c "), ["a", "b", "c"]);

  // Duplicate (any case) is refused and changes nothing.
  await assert.rejects(
    () => addNewsletterContact({ email: "JANE@example.com" }),
    /already on the email list \(Subscribed\)/);
  assert.equal(subscribers.filter(
    (r) => r.email === "jane@example.com").length, 1);

  // Opt-ins: ticket (source admin) + reply email with {name} vars.
  const opted = await addNewsletterContact({
    name: "Opted In", email: "opted@example.com",
    sendReply: true, createTicket: true, tags: ["vip"],
  });
  assert.ok(opted.ticket?.reference);
  assert.equal(tickets[tickets.length - 1].source, "admin");
  assert.equal(opted.email.replySent, true);
  assert.equal(opted.email.adminSent, true);
  assert.ok(capturedMessages().some(
    (m) => /^To: <opted@example\.com>/m.test(m)), "reply sent when ticked");

  // Unsubscribed contact: stored, never mailed / sent to Mailchimp,
  // and re-adding is refused rather than silently reactivating.
  const unsub = await addNewsletterContact({
    email: "gone@example.com", status: "UNSUBSCRIBED",
    sendReply: true, createTicket: false,
  });
  assert.equal(unsub.subscriber.status, "UNSUBSCRIBED");
  assert.equal(unsub.email.replySent, false);
  assert.equal(unsub.mailchimp.status, "skipped");
  await assert.rejects(
    () => addNewsletterContact({ email: "gone@example.com" }),
    /already on the email list \(Unsubscribed\)/);
  await assert.rejects(
    () => addNewsletterContact({ email: "bad", status: "MAYBE" }),
    /valid email|Status must/);
  await assert.rejects(
    () => addNewsletterContact({ email: "x@example.com", status: "MAYBE" }),
    /Status must be Subscribed or Unsubscribed/);
});

test("mailchimp: dc derivation, SSRF-safe validation, masked encrypted key", () => {
  assert.equal(deriveServerPrefix(STUB_KEY), "us21");
  assert.equal(deriveServerPrefix("no-suffix"), "");
  assert.equal(validateServerPrefix(" US21 "), "us21");
  assert.throws(() => validateServerPrefix("evil.example.com"), /us21/);
  assert.throws(() => validateServerPrefix("us21.api.mailchimp.com"), /us21/);
  assert.throws(() => validateServerPrefix("../us21"), /us21/);
  assert.equal(validateAudienceId("a1b2c3d4e5"), "a1b2c3d4e5");
  assert.throws(() => validateAudienceId("../../lists"), /Audience ID/);
  const encrypted = encryptMailchimpKey(STUB_KEY);
  assert.notEqual(encrypted, STUB_KEY);
  assert.equal(decryptMailchimpKey(encrypted), STUB_KEY);
  const row = {
    enabled: true, apiKeyEncrypted: encrypted, audienceId: "a1b2c3d4e5",
    serverPrefix: null, doubleOptIn: false, tags: "website, newsletter",
    lastTestAt: null, lastTestStatus: null, lastTestError: null,
    lastSyncAt: null, lastSyncStatus: null, lastSyncError: null,
  } as MailchimpConfigRow;
  const pub = mailchimpConfigPublic(row);
  assert.equal(pub.apiKeySet, true);
  assert.equal(pub.apiKeyMasked, "••••••••");
  assert.equal(pub.effectiveServerPrefix, "us21");
  assert.equal(pub.configured, true);
  assert.doesNotMatch(JSON.stringify(pub), /0123456789abcdef/);
  assert.equal(redactMailchimpError(
    `failed ${STUB_KEY} for emily@example.com`, STUB_KEY, "emily@example.com"),
    "failed [redacted] for [email]");
});

function stubFetch(handler: (url: string, init: RequestInit) =>
  { status?: number; body?: unknown }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(JSON.stringify(r.body ?? {}), {
      status: r.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { calls, fn: fn as never };
}

function creds(doubleOptIn = false) {
  return mailchimpCredentials({
    enabled: true, apiKeyEncrypted: encryptMailchimpKey(STUB_KEY),
    audienceId: "a1b2c3d4e5", serverPrefix: null,
    doubleOptIn, tags: "website, newsletter",
    lastTestAt: null, lastTestStatus: null, lastTestError: null,
    lastSyncAt: null, lastSyncStatus: null, lastSyncError: null,
  } as MailchimpConfigRow);
}

test("mailchimp stub: PUT subscribed + tags, auth header, official host", async () => {
  const { calls, fn } = stubFetch((url) =>
    url.endsWith("/tags") ? { body: {} }
      : { body: { status: "subscribed", email_address: "emily@example.com" } });
  const out = await syncMailchimpMember(
    creds(false), "Emily@Example.com", "signup", fn, "board, Website");
  assert.equal(out.status, "synced");
  assert.equal(calls.length, 2);
  const hash = subscriberHash("emily@example.com");
  assert.equal(calls[0].url,
    `https://us21.api.mailchimp.com/3.0/lists/a1b2c3d4e5/members/${hash}`);
  assert.equal(calls[0].init.method, "PUT");
  assert.equal(calls[0].init.redirect, "error");
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.email_address, "emily@example.com");
  assert.equal(body.status, "subscribed");
  const auth = (calls[0].init.headers as Record<string, string>).Authorization;
  assert.equal(Buffer.from(auth.replace("Basic ", ""), "base64").toString(),
    `townhall:${STUB_KEY}`);
  assert.match(calls[1].url, /\/tags$/);
  // Per-contact tags merge with (and dedupe against) global tags.
  const tagBody = JSON.parse(String(calls[1].init.body));
  assert.deepEqual(tagBody.tags.map((t: { name: string }) => t.name),
    ["website", "newsletter", "board"]);
  assert.deepEqual(tagBody.tags, [
    { name: "website", status: "active" },
    { name: "newsletter", status: "active" },
    { name: "board", status: "active" },
  ]);
});

test("mailchimp stub: double opt-in pending, sync status_if_new, unsubscribe", async () => {
  const pending = stubFetch(() => ({ body: { status: "pending" } }));
  const out = await syncMailchimpMember(
    creds(true), "emily@example.com", "signup", pending.fn);
  assert.equal(out.status, "pending");
  assert.equal(JSON.parse(String(pending.calls[0].init.body)).status, "pending");

  const sync = stubFetch(() => ({ body: { status: "subscribed" } }));
  await syncMailchimpMember(creds(true), "emily@example.com", "sync", sync.fn);
  const syncBody = JSON.parse(String(sync.calls[0].init.body));
  assert.equal(syncBody.status_if_new, "pending");
  assert.equal(syncBody.status, undefined,
    "sync must not downgrade/resurrect existing members");

  const unsub = stubFetch(() => ({ body: { status: "unsubscribed" } }));
  await syncMailchimpMember(creds(false), "emily@example.com", "unsubscribe", unsub.fn);
  assert.equal(JSON.parse(String(unsub.calls[0].init.body)).status, "unsubscribed");
  assert.equal(unsub.calls.length, 1, "no tags on unsubscribe");
});

test("mailchimp stub: test connection + error redaction + failure recorded", async () => {
  const ok = stubFetch((url) => url.endsWith("/ping")
    ? { body: { health_status: "Everything's Chimpy!" } }
    : { body: { name: "TownHall News", stats: { member_count: 42 } } });
  const result = await testMailchimpConnection(creds(false), ok.fn);
  assert.equal(result.audienceName, "TownHall News");
  assert.equal(result.memberCount, 42);
  assert.match(ok.calls[0].url, /^https:\/\/us21\.api\.mailchimp\.com\/3\.0\/ping$/);

  const bad = stubFetch(() => ({
    status: 401,
    body: { title: "API Key Invalid",
      detail: `key ${STUB_KEY} rejected for emily@example.com` },
  }));
  await assert.rejects(
    () => syncMailchimpMember(creds(false), "emily@example.com", "signup", bad.fn),
    (e: unknown) => {
      assert.ok(e instanceof MailchimpError);
      assert.doesNotMatch((e as Error).message, /0123456789abcdef/);
      assert.doesNotMatch((e as Error).message, /emily@example\.com/);
      return true;
    });

  // Failure through the DB layer: recorded, local row preserved.
  mailchimpRow = {
    id: 1, enabled: true, apiKeyEncrypted: encryptMailchimpKey(STUB_KEY),
    audienceId: "a1b2c3d4e5", serverPrefix: null, doubleOptIn: false,
    tags: null, lastTestAt: null, lastTestStatus: null,
    lastTestError: null, lastSyncAt: null, lastSyncStatus: null,
    lastSyncError: null,
  };
  const attempt = await attemptMailchimpSync(
    { id: subscribers[0].id as number, email: "emily@example.com" },
    "signup", bad.fn);
  assert.equal(attempt.status, "failed");
  assert.equal(subscribers[0].mailchimpStatus, "failed");
  assert.doesNotMatch(String(subscribers[0].mailchimpError), /0123456789abcdef/);
  assert.equal(subscribers[0].status, "SUBSCRIBED", "local signup preserved");
  mailchimpRow = null;
});

test("templates: NEWSLETTER nav everywhere, footer form, pages, migration", () => {
  const root = process.cwd();
  const adminDir = join(root, "templates/admin");
  const adminPages = readdirSync(adminDir).filter((f) => f.endsWith(".html"));
  assert.equal(adminPages.length, 29);
  for (const page of adminPages) {
    const html = readFileSync(join(adminDir, page), "utf8");
    assert.match(html, />Newsletter<\/p>/, page);
    assert.match(html, /href="newsletter\.html"[^>]*><svg[^>]*>.*?<span>View Email List<\/span>/s, page);
    assert.match(html, /href="newsletter-settings\.html"[^>]*><svg[^>]*>.*?<span>Newsletter Settings<\/span>/s, page);
    // Section order (Brian 2026-12-19): Template, then Support,
    // then Newsletter, then System.
    assert.ok(html.indexOf(">Template</p>") < html.indexOf(">Support</p>"), page);
    assert.ok(html.indexOf(">Support</p>") < html.indexOf(">Newsletter</p>"), page);
    assert.ok(html.indexOf(">Newsletter</p>") < html.indexOf(">System</p>"), page);
    assert.match(html, /th-admin-hand-cursor/, page);
  }
  const list = readFileSync(join(adminDir, "newsletter.html"), "utf8");
  assert.match(list, /id="newsletter-export"[^>]*>Export CSV</);
  assert.match(list, /id="newsletter-print"[^>]*>Print List</);
  assert.match(list, /id="newsletter-mailchimp-export"[^>]*>Export to Mailchimp</);
  // Add Email Contact: blue/white button top right + modal fields.
  assert.match(list,
    /id="newsletter-add-contact-btn" class="shrink-0 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">Add Email Contact</);
  assert.ok(list.indexOf('id="newsletter-add-contact-btn"') <
    list.indexOf('id="newsletter-stat-total"'), "button above the stats");
  for (const id of ["newsletter-contact-name", "newsletter-contact-email",
    "newsletter-contact-status", "newsletter-contact-source",
    "newsletter-contact-tags", "newsletter-contact-send-reply",
    "newsletter-contact-create-ticket"]) {
    assert.match(list, new RegExp(`id="${id}"`), id);
  }
  assert.doesNotMatch(list, /id="newsletter-contact-(send-reply|create-ticket)"[^>]*checked/);
  const route = readFileSync(join(root,
    "app/api/admin/newsletter/route.ts"), "utf8");
  assert.match(route, /export const POST/);
  assert.match(route, /requireAdmin\(req, NEWSLETTER_PERMISSION\)/);
  assert.match(route, /addNewsletterContact/);
  const migration22 = readFileSync(join(root,
    "prisma/migrations/22_newsletter_contact_name_tags/migration.sql"), "utf8");
  assert.match(migration22, /ADD COLUMN `name`/);
  assert.match(migration22, /ADD COLUMN `tags`/);
  assert.match(list, /aria-current="page"[^>]*bg-brand|bg-brand[^>]*aria-current/);
  const settingsPage = readFileSync(
    join(adminDir, "newsletter-settings.html"), "utf8");
  assert.match(settingsPage, /id="ns-reply-body"/);
  // First paint: the Send Reply Email switch ships checked/on.
  assert.match(settingsPage,
    /aria-checked="true"[^>]*data-newsletter-switch="replyEnabled"/);
  // …and the admin CSS must move its knob right when on (the switch
  // has no data-toggle, so data-toggle-only rules left it looking off).
  for (const css of ["public/admin/css/admin.css",
    "public/admin/css/admin-input.css"]) {
    assert.match(readFileSync(join(root, css), "utf8"),
      /button\[data-newsletter-switch\]\[aria-checked="true"\] > span/,
      css);
  }
  assert.match(settingsPage, /How to connect Mailchimp, step by step/);
  assert.match(settingsPage, /id="mc-api-key" type="password"/);
  assert.match(settingsPage, /Test Connection/);
  assert.match(settingsPage, /Sync Existing Subscribers/);
  const wiring = readFileSync(join(root, "public/js/admin-wiring.js"), "utf8");
  // Reply Email Body defines the shared TinyMCE options; no
  // per-editor profile remains in the wiring.
  assert.doesNotMatch(wiring, /profile: "email"/);
  assert.match(readFileSync(join(root, "public/js/tinymce-blog-editor.js"), "utf8"),
    /SHARED_OPTIONS/);
  assert.match(wiring, /newsletter\.html": loadNewsletterList/);
  // Footer form on every client page with the main footer.
  const client = readdirSync(join(root, "templates"))
    .filter((f) => f.endsWith(".html"));
  let footerForms = 0;
  for (const page of client) {
    const html = readFileSync(join(root, "templates", page), "utf8");
    if (/<footer[^>]*footer-bg/.test(html)) {
      assert.match(html, /id="newsletter-form"/, page);
      assert.match(html, /id="newsletter-website"/, page);
      footerForms++;
    }
  }
  assert.equal(footerForms, 35);
  const migration = readFileSync(join(root,
    "prisma/migrations/21_newsletter/migration.sql"), "utf8");
  assert.match(migration, /CREATE TABLE `NewsletterSubscriber`/);
  assert.match(migration, /CREATE TABLE `MailchimpConfig`/);
  assert.match(migration, /'manage_newsletter'/);
  const seed = readFileSync(join(root, "prisma/seed.ts"), "utf8");
  assert.match(seed, /newsletterDefs/);
  assert.match(seed, /manage_newsletter/);
});

test("CSV formula guard covers pipe/percent and control-led cells", () => {
  assert.equal(csvCell("|cmd"), `"'|cmd"`);
  assert.equal(csvCell("%cmd"), `"'%cmd"`);
  assert.equal(csvCell("\n=cmd"), `"'\n=cmd"`);
  assert.equal(csvCell("  |cmd"), `"'  |cmd"`);
});
