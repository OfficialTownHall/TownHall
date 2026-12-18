import { spawn } from "child_process";
import { existsSync } from "fs";
import net from "net";
import tls from "tls";
import { prisma } from "@/lib/prisma";
import { getStyleSettings } from "@/lib/styles";

/**
 * Notification email (Admin > Notifications > Notification Email).
 *
 * The From address is stored in SiteSetting (notification_from_email /
 * notification_from_name) and edited in the admin panel, with a
 * same-domain disclosure: mail should be sent from an address on the
 * site's own domain, or SPF/DKIM/DMARC will make receivers reject it
 * or file it as spam, and many hosts refuse it outright.
 *
 * Transport, in order:
 *  1. SMTP when SMTP_HOST is set (SMTP_PORT, SMTP_USER, SMTP_PASS,
 *     SMTP_SECURE=1 for implicit TLS; STARTTLS is used on port 587).
 *  2. The host's sendmail binary (/usr/sbin/sendmail or
 *     /usr/lib/sendmail, override with TOWNHALL_SENDMAIL_PATH) — the
 *     usual cPanel/shared-hosting path, no credentials needed.
 *  3. SMTP on localhost:25 as a last resort.
 * No From address configured = nothing is sent (callers report it);
 * in-app notifications are unaffected.
 */

export const FROM_EMAIL_KEY = "notification_from_email";
export const FROM_NAME_KEY = "notification_from_name";

const EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

export function isValidEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && EMAIL_RE.test(value.trim());
}

export function emailDomain(email: string): string {
  return email.trim().toLowerCase().split("@").pop() || "";
}

/** Registrable-ish domain: last two labels (three for co.uk-style). */
export function registrableDomain(host: string): string {
  const labels = host.trim().toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const secondLevel = /^(co|com|org|net|ac|gov|edu)$/.test(labels[labels.length - 2]);
  return labels.slice(secondLevel ? -3 : -2).join(".");
}

/** True when the From address is on the same domain as the site host. */
export function sameDomainAsHost(email: string, host: string): boolean {
  const h = (host || "").split(":")[0];
  if (!h || h === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(h)) return false;
  return registrableDomain(emailDomain(email)) === registrableDomain(h);
}

export interface NotificationFrom {
  email: string;
  name: string;
}

export async function getNotificationFrom(): Promise<NotificationFrom | null> {
  const rows = await prisma.siteSetting
    .findMany({ where: { key: { in: [FROM_EMAIL_KEY, FROM_NAME_KEY] } } })
    .catch(() => []);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const email = (map.get(FROM_EMAIL_KEY) || process.env.MAIL_FROM || "").trim();
  if (!isValidEmail(email)) return null;
  const name = (map.get(FROM_NAME_KEY) || process.env.MAIL_FROM_NAME || "TownHall")
    .replace(/[\r\n<>"]/g, "").trim().slice(0, 80) || "TownHall";
  return { email: email.toLowerCase(), name };
}

export async function saveNotificationFrom(
  email: string,
  name: string,
): Promise<NotificationFrom> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.replace(/[\r\n<>"]/g, "").trim().slice(0, 80) || "TownHall";
  await prisma.$transaction([
    prisma.siteSetting.upsert({
      where: { key: FROM_EMAIL_KEY },
      create: { key: FROM_EMAIL_KEY, value: cleanEmail },
      update: { value: cleanEmail },
    }),
    prisma.siteSetting.upsert({
      where: { key: FROM_NAME_KEY },
      create: { key: FROM_NAME_KEY, value: cleanName },
      update: { value: cleanName },
    }),
  ]);
  return { email: cleanEmail, name: cleanName };
}

function headerValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}
function encodeSubject(subject: string): string {
  const clean = headerValue(subject).slice(0, 200) || "TownHall notification";
  return /^[\x20-\x7e]*$/.test(clean)
    ? clean
    : `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}


function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Absolute URL of the logo chosen in Admin > Template > Logo / Styles
 * (uploaded logo, else the shipped TownHall logo), for email HTML.
 * Origin comes from the caller (request), APP_URL/SITE_URL, or the
 * From address domain as a last resort.
 */
export async function notificationLogoUrl(origin?: string | null): Promise<string> {
  const styles = await getStyleSettings().catch(() => null);
  const logoPath = styles && styles.logoUrl ? styles.logoUrl : "/images/app-logo.svg";
  if (/^https?:\/\//i.test(logoPath)) return logoPath;
  const base = (origin || process.env.APP_URL || process.env.SITE_URL || "")
    .replace(/\/$/, "");
  return base ? `${base}${logoPath.startsWith("/") ? "" : "/"}${logoPath}` : logoPath;
}

/**
 * HTML notification email: the settings logo at the top, centred,
 * then the heading, message and an optional button. Inline styles
 * only (email clients strip stylesheets); a plain-text alternative
 * is always sent alongside (multipart/alternative).
 */
export function buildHtmlEmail(opts: {
  logoUrl: string;
  siteName: string;
  title: string;
  text: string;
  linkUrl?: string | null;
  linkLabel?: string;
}): string {
  const paragraphs = opts.text.split(/\n{2,}/).map((para) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#1e293b;">${
      escapeHtml(para.trim()).replace(/\n/g, "<br>")}</p>`).join("");
  const safeLink = opts.linkUrl && /^https?:\/\//i.test(opts.linkUrl)
    ? opts.linkUrl : null;
  const button = safeLink
    ? `<p style="margin:24px 0 8px;text-align:center;">` +
      `<a href="${escapeHtml(safeLink)}" style="display:inline-block;background:#155282;` +
      `color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;` +
      `padding:12px 28px;border-radius:8px;">${escapeHtml(opts.linkLabel || "View in TownHall")}</a></p>`
    : "";
  return [
    "<!DOCTYPE html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(opts.title)}</title></head>`,
    '<body style="margin:0;padding:0;background:#f3f4f5;font-family:Arial,Helvetica,sans-serif;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f5;padding:24px 12px;">',
    '<tr><td align="center">',
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;padding:32px 36px;">',
    // Logo from settings, top and centred.
    `<tr><td align="center" style="text-align:center;padding-bottom:24px;">` +
      `<img src="${escapeHtml(opts.logoUrl)}" alt="${escapeHtml(opts.siteName)}" ` +
      `width="220" style="display:block;margin:0 auto;max-width:220px;width:220px;height:auto;border:0;"></td></tr>`,
    `<tr><td><h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#0d1b2e;text-align:center;">${escapeHtml(opts.title)}</h1>`,
    paragraphs,
    button,
    `<p style="margin:28px 0 0;font-size:13px;line-height:1.5;color:#64748b;text-align:center;">` +
      `You are receiving this because notifications are on for your ${escapeHtml(opts.siteName)} account. ` +
      `Manage them in Account Settings &gt; Notifications.</p>`,
    "</td></tr></table>",
    "</td></tr></table>",
    "</body></html>",
  ].join("\n");
}

export function buildMessage(opts: {
  from: NotificationFrom;
  to: string;
  subject: string;
  text: string;
  html?: string | null;
}): string {
  const domain = emailDomain(opts.from.email) || "localhost";
  const messageId = `<${Date.now()}.${Math.random().toString(36).slice(2, 10)}@${domain}>`;
  const body = opts.text.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
  const headers = [
    `From: ${encodeSubject(opts.from.name)} <${opts.from.email}>`,
    `To: <${headerValue(opts.to)}>`,
    `Subject: ${encodeSubject(opts.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
    "X-Mailer: TownHall",
  ];
  if (!opts.html) {
    return [
      ...headers,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: 8bit",
      "",
      body,
      "",
    ].join("\r\n");
  }
  const boundary = `townhall-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  const html = opts.html.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
  return [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    body,
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

export interface SendResult {
  sent: number;
  failed: number;
  transport: string | null;
  skipped: string | null;
  errors: string[];
}

function sendmailPath(): string | null {
  const override = process.env.TOWNHALL_SENDMAIL_PATH;
  if (override) return existsSync(override) ? override : null;
  for (const p of ["/usr/sbin/sendmail", "/usr/lib/sendmail"]) {
    if (existsSync(p)) return p;
  }
  return null;
}

function sendViaSendmail(
  path: string,
  from: NotificationFrom,
  to: string,
  message: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(path, ["-t", "-i", "-f", from.email], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("sendmail timed out"));
    }, 15000);
    child.stderr.on("data", (d) => { err = (err + String(d)).slice(0, 4096); });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`sendmail exited ${code}${err ? `: ${err.trim().slice(0, 200)}` : ""}`));
    });
    child.stdin.end(message);
    void to;
  });
}

/** Minimal SMTP client (EHLO / STARTTLS / AUTH LOGIN / MAIL / RCPT / DATA). */
async function sendViaSmtp(opts: {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: NotificationFrom;
  to: string;
  message: string;
}): Promise<void> {
  const heloName = emailDomain(opts.from.email) || "localhost";
  let socket: net.Socket | tls.TLSSocket = opts.secure
    ? tls.connect({ host: opts.host, port: opts.port, servername: opts.host })
    : net.connect({ host: opts.host, port: opts.port });
  let buffer = "";
  const waiters: Array<{ resolve: (line: string) => void; reject: (e: Error) => void }> = [];
  const lines: string[] = [];
  const onData = (chunk: Buffer) => {
    buffer += chunk.toString("utf8");
    if (buffer.length > 64 * 1024) { // hostile/broken server flood
      while (waiters.length) waiters.shift()!.reject(new Error("SMTP response too large"));
      socket.destroy();
      return;
    }
    let idx: number;
    while ((idx = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (/^\d{3}-/.test(line)) continue; // multiline reply
      const waiter = waiters.shift();
      if (waiter) waiter.resolve(line);
      else lines.push(line);
    }
  };
  const attach = (sock: net.Socket | tls.TLSSocket) => {
    sock.on("data", onData);
    sock.on("error", (e) => {
      while (waiters.length) waiters.shift()!.reject(e);
    });
  };
  attach(socket);
  const readReply = (expect: number): Promise<string> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("SMTP timed out")), 15000);
      const handle = (line: string) => {
        clearTimeout(timer);
        const code = Number(line.slice(0, 3));
        if (code === expect) resolve(line);
        else reject(new Error(`SMTP ${code}: ${line.slice(4, 200)}`));
      };
      const queued = lines.shift();
      if (queued !== undefined) handle(queued);
      else waiters.push({ resolve: handle, reject });
    });
  const command = async (cmd: string, expect: number) => {
    socket.write(`${cmd}\r\n`);
    return readReply(expect);
  };
  try {
    await readReply(220);
    await command(`EHLO ${heloName}`, 250);
    const loopback = ["127.0.0.1", "localhost", "::1"].includes(opts.host);
    if (!opts.secure && (opts.port === 587 || (opts.user && opts.pass && !loopback))) {
      // Never send AUTH credentials in clear text to a remote host:
      // upgrade first (any port), or fail rather than leak them.
      await command("STARTTLS", 220);
      const plain = socket as net.Socket;
      plain.removeListener("data", onData);
      socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const upgraded = tls.connect(
          { socket: plain, servername: opts.host },
          () => resolve(upgraded),
        );
        upgraded.on("error", reject);
      });
      attach(socket);
      await command(`EHLO ${heloName}`, 250);
    }
    if (opts.user && opts.pass) {
      await command("AUTH LOGIN", 334);
      await command(Buffer.from(opts.user).toString("base64"), 334);
      await command(Buffer.from(opts.pass).toString("base64"), 235);
    }
    await command(`MAIL FROM:<${opts.from.email}>`, 250);
    await command(`RCPT TO:<${opts.to}>`, 250);
    await command("DATA", 354);
    socket.write(`${opts.message}\r\n.\r\n`);
    await readReply(250);
    socket.end("QUIT\r\n");
  } catch (e) {
    try { socket.destroy(); } catch { /* already closed */ }
    throw e;
  }
}

export function mailTransportConfigured(): string {
  if (process.env.SMTP_HOST) return "smtp";
  if (sendmailPath()) return "sendmail";
  return "smtp-localhost";
}

/**
 * Send one plain-text email per recipient. Never throws: failures are
 * counted and reported so notification flows keep working in-app.
 */
export async function sendMail(opts: {
  to: string[];
  subject: string;
  text: string;
  from?: NotificationFrom | null;
  /** HTML alternative; built automatically (settings logo, top
   *  centred) unless explicitly null. */
  html?: string | null;
  origin?: string | null;
  linkUrl?: string | null;
  linkLabel?: string;
}): Promise<SendResult> {
  const recipients = [...new Set(opts.to.map((t) => t.trim().toLowerCase()))]
    .filter((t) => isValidEmail(t));
  const from = opts.from !== undefined ? opts.from : await getNotificationFrom();
  if (!from) {
    return { sent: 0, failed: 0, transport: null,
      skipped: "No From email is set in Admin > Notifications, so no email was sent.",
      errors: [] };
  }
  if (!recipients.length) {
    return { sent: 0, failed: 0, transport: null, skipped: "No valid recipients.", errors: [] };
  }
  const transport = mailTransportConfigured();
  let html = opts.html;
  if (html === undefined) {
    const origin = opts.origin || process.env.APP_URL || process.env.SITE_URL ||
      `https://${emailDomain(from.email)}`;
    const logoUrl = await notificationLogoUrl(origin).catch(() => "");
    html = buildHtmlEmail({
      logoUrl,
      siteName: from.name || "TownHall",
      title: opts.subject,
      text: opts.text,
      linkUrl: opts.linkUrl || null,
      linkLabel: opts.linkLabel,
    });
  }
  let sent = 0;
  const errors: string[] = [];
  for (const to of recipients) {
    const message = buildMessage({ from, to, subject: opts.subject, text: opts.text, html });
    try {
      if (process.env.SMTP_HOST) {
        await sendViaSmtp({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: process.env.SMTP_SECURE === "1" || Number(process.env.SMTP_PORT) === 465,
          user: process.env.SMTP_USER || undefined,
          pass: process.env.SMTP_PASS || undefined,
          from, to, message,
        });
      } else {
        const path = sendmailPath();
        if (path) await sendViaSendmail(path, from, to, message);
        else {
          await sendViaSmtp({ host: "127.0.0.1", port: 25, secure: false, from, to, message });
        }
      }
      sent++;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { sent, failed: recipients.length - sent, transport, skipped: null, errors };
}
