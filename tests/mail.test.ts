/** Notification email tests. Run: npm run test:mail
 *  Covers From-address validation, same-domain disclosure logic, the
 *  HTML email (settings logo top-centred), multipart message building,
 *  and real delivery through a fake sendmail binary and a fake SMTP
 *  server (AUTH LOGIN). No real mail leaves the machine. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Socket } from "net";
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { prisma } from "../lib/prisma";
import {
  buildHtmlEmail,
  buildMessage,
  isValidEmail,
  notificationLogoUrl,
  sameDomainAsHost,
  sendMail,
} from "../lib/mail";

const settings = new Map<string, string>();
const tmp = mkdtempSync(join(tmpdir(), "th-mail-"));
const sendmailCapture = join(tmp, "sendmail-capture.txt");
const sendmailArgs = join(tmp, "sendmail-args.txt");

before(() => {
  (prisma as never as Record<string, unknown>).siteSetting = {
    findMany: async ({ where }: { where: { key: { in: string[] } } }) =>
      where.key.in
        .filter((k) => settings.has(k))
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
  // Fake sendmail: records argv + stdin, exits 0.
  const fake = join(tmp, "sendmail");
  writeFileSync(fake,
    `#!/bin/sh\nprintf '%s\\n' "$@" > ${sendmailArgs}\ncat > ${sendmailCapture}\n`);
  chmodSync(fake, 0o755);
  process.env.TOWNHALL_SENDMAIL_PATH = fake;
  delete process.env.SMTP_HOST;
  delete process.env.MAIL_FROM;
});

after(() => {
  delete process.env.TOWNHALL_SENDMAIL_PATH;
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
});

test("isValidEmail / sameDomainAsHost (same-domain disclosure)", () => {
  assert.equal(isValidEmail("notifications@yourdomain.com"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(isValidEmail("a@b"), false);
  assert.equal(sameDomainAsHost("notifications@yourdomain.com", "yourdomain.com"), true);
  assert.equal(sameDomainAsHost("notifications@yourdomain.com", "www.yourdomain.com"), true);
  assert.equal(sameDomainAsHost("notifications@mail.yourdomain.com", "yourdomain.com"), true);
  assert.equal(sameDomainAsHost("notifications@yourdomain.co.uk", "www.yourdomain.co.uk"), true);
  assert.equal(sameDomainAsHost("notifications@gmail.com", "yourdomain.com"), false);
  assert.equal(sameDomainAsHost("notifications@yourdomain.com", "localhost:3000"), false);
});

test("HTML email: settings logo at top, centred; text escaped", () => {
  const html = buildHtmlEmail({
    logoUrl: "https://yourdomain.com/uploads/logo/custom.png",
    siteName: "TownHall",
    title: "Hello <script>",
    text: "First para.\n\nSecond & para.",
    linkUrl: "https://yourdomain.com/notifications.html",
  });
  assert.match(html, /<td align="center"[^>]*><img src="https:\/\/yourdomain\.com\/uploads\/logo\/custom\.png" alt="TownHall" width="220" style="display:block;margin:0 auto;/);
  assert.ok(html.indexOf("<img") < html.indexOf("<h1"), "logo is above the heading");
  assert.match(html, /Hello &lt;script&gt;/);
  assert.match(html, /Second &amp; para\./);
  assert.match(html, /View in TownHall/);
});

test("buildMessage: multipart alternative, header injection stripped, dot-stuffed", () => {
  const msg = buildMessage({
    from: { email: "notifications@yourdomain.com", name: "TownHall\r\nBcc: evil@x.com" },
    to: "member@example.com",
    subject: "Hi\r\nBcc: evil@x.com",
    text: "line\n.starts with dot",
    html: "<p>hi</p>\n.html dot",
  });
  assert.match(msg, /Content-Type: multipart\/alternative; boundary="townhall-/);
  assert.match(msg, /Content-Type: text\/plain/);
  assert.match(msg, /Content-Type: text\/html/);
  assert.ok(!/^Bcc:/m.test(msg), "no injected Bcc header");
  assert.match(msg, /\r\n\.\.starts with dot/);
  assert.match(msg, /\r\n\.\.html dot/);
});

test("sendMail with no From configured sends nothing and says why", async () => {
  settings.clear();
  const result = await sendMail({ to: ["member@example.com"], subject: "Hi", text: "Body" });
  assert.equal(result.sent, 0);
  assert.match(result.skipped || "", /No From email is set in Admin > Notifications/);
  assert.equal(existsSync(sendmailCapture), false);
});

test("sendMail via sendmail: From, recipient, HTML logo from settings", async () => {
  settings.set("notification_from_email", "notifications@yourdomain.com");
  settings.set("notification_from_name", "TownHall");
  // Settings logo (Admin > Template > Logo upload) wins in the HTML.
  settings.set("style_settings", JSON.stringify({
    logoUrl: "/uploads/logo/custom-logo.png",
  }));
  const result = await sendMail({
    to: ["member@example.com", "bad-address", "member@example.com"],
    subject: "Broadcast subject",
    text: "Broadcast body.",
    origin: "https://yourdomain.com",
  });
  assert.equal(result.sent, 1);
  assert.equal(result.failed, 0);
  assert.equal(result.transport, "sendmail");
  const args = readFileSync(sendmailArgs, "utf8");
  assert.match(args, /-f\nnotifications@yourdomain\.com/);
  const raw = readFileSync(sendmailCapture, "utf8");
  assert.match(raw, /From: TownHall <notifications@yourdomain\.com>/);
  assert.match(raw, /To: <member@example\.com>/);
  assert.match(raw, /Subject: Broadcast subject/);
  assert.match(raw, /multipart\/alternative/);
  assert.match(raw, /<img src="https:\/\/yourdomain\.com\/uploads\/logo\/custom-logo\.png"/);
  assert.match(raw, /text-align:center/);
  assert.equal(
    await notificationLogoUrl("https://yourdomain.com"),
    "https://yourdomain.com/uploads/logo/custom-logo.png",
  );
});

test("sendMail via SMTP with AUTH LOGIN", async () => {
  const received: string[] = [];
  const server = createServer((socket: Socket) => {
    socket.write("220 fake ESMTP\r\n");
    let dataMode = false;
    socket.on("data", (chunk) => {
      const text = chunk.toString();
      received.push(text);
      if (dataMode) {
        if (text.includes("\r\n.\r\n")) {
          dataMode = false;
          socket.write("250 queued\r\n");
        }
        return;
      }
      for (const line of text.split("\r\n").filter(Boolean)) {
        if (line.startsWith("EHLO")) socket.write("250-fake\r\n250 AUTH LOGIN\r\n");
        else if (line === "AUTH LOGIN") socket.write("334 VXNlcm5hbWU6\r\n");
        else if (line === Buffer.from("smtp-user").toString("base64")) socket.write("334 UGFzc3dvcmQ6\r\n");
        else if (line === Buffer.from("smtp-pass").toString("base64")) socket.write("235 ok\r\n");
        else if (line.startsWith("MAIL FROM")) socket.write("250 ok\r\n");
        else if (line.startsWith("RCPT TO")) socket.write("250 ok\r\n");
        else if (line === "DATA") { dataMode = true; socket.write("354 go\r\n"); }
        else if (line === "QUIT") socket.end("221 bye\r\n");
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(port);
  process.env.SMTP_USER = "smtp-user";
  process.env.SMTP_PASS = "smtp-pass";
  try {
    const result = await sendMail({
      to: ["member@example.com"],
      subject: "SMTP subject",
      text: "SMTP body.",
      origin: "https://yourdomain.com",
    });
    assert.equal(result.sent, 1, JSON.stringify(result));
    assert.equal(result.transport, "smtp");
    const wire = received.join("");
    assert.match(wire, /MAIL FROM:<notifications@yourdomain\.com>/);
    assert.match(wire, /RCPT TO:<member@example\.com>/);
    assert.match(wire, /Subject: SMTP subject/);
    assert.match(wire, /custom-logo\.png/);
  } finally {
    server.close();
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
  }
});
