import { test } from "node:test";
import assert from "node:assert/strict";
import { assertSameOrigin, assertUploadSize, readBody, readFormDataCapped, searchTerm, json } from "../lib/api";
import { rateLimit, clientIp } from "../lib/rate-limit";
import { checkSvg } from "../lib/svg-check";
import { siteOrigin, siteUrl } from "../lib/site-origin";
import { generateTotpSecret, totpCode, verifyTotp, encryptTotpSecret, decryptTotpSecret } from "../lib/totp";
import { sanitizeBlogHtml, safeHref } from "../lib/sanitize-html";

test("CSRF origin check blocks cross-origin mutations", () => {
  const bad = new Request("https://example.com/api/me/profile", { method: "PATCH", headers: { origin: "https://evil.example" } });
  assert.throws(() => assertSameOrigin(bad), /Cross-origin/);
  const ok = new Request("https://example.com/api/me/profile", { method: "PATCH", headers: { origin: "https://example.com" } });
  assert.doesNotThrow(() => assertSameOrigin(ok));
});
test("upload size pre-check rejects declared oversize", () => {
  const req = new Request("https://example.com/upload", { method: "POST", headers: { "content-length": String(20*1024*1024) } });
  assert.throws(() => assertUploadSize(req, 5*1024*1024), /too large/);
});
test("rate limiter blocks after limit", () => {
  const key = "test-" + Date.now();
  rateLimit(key, 2, 60000); rateLimit(key, 2, 60000);
  assert.throws(() => rateLimit(key, 2, 60000), /Too many/);
});
test("TOTP verifies current code and secret encrypts round-trip", () => {
  const secret = generateTotpSecret();
  assert.equal(verifyTotp(secret, totpCode(secret)), true);
  assert.equal(verifyTotp(secret, "000000"), totpCode(secret) === "000000");
  assert.equal(decryptTotpSecret(encryptTotpSecret(secret)), secret);
});
test("sanitizer blocks policy-page phishing shapes", () => {
  const out = sanitizeBlogHtml('<p>ok</p><form action="https://evil.example"><input type="password"></form><p><a href="javascript:alert(1)">x</a></p><svg><a xlink:href="javascript:alert(1)">y</a></svg>');
  assert.doesNotMatch(out, /form|input|javascript|svg/i);
  assert.equal(safeHref("\\\\evil.example"), null);
});

test("clientIp uses rightmost forwarded hop and rejects junk", () => {
  const req = new Request("https://example.com/", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } });
  assert.equal(clientIp(req), "5.6.7.8");
  const junk = new Request("https://example.com/", { headers: { "x-forwarded-for": "not-an-ip!!" } });
  assert.equal(clientIp(junk), "unknown");
});
test("searchTerm caps and escapes LIKE wildcards", () => {
  assert.equal(searchTerm("  100%_\\x  "), "100\\%\\_\\\\x");
  assert.equal(searchTerm("a".repeat(500)).length, 100);
});
test("configured origin beats forged Host for email links", () => {
  const prev = process.env.APP_URL;
  process.env.APP_URL = "https://townhall.example";
  try {
    const req = new Request("https://evil.example/api/auth/forgot-password", { method: "POST" });
    assert.equal(siteOrigin(req), "https://townhall.example");
    assert.match(siteUrl(req, "/reset-password.html?token=x")!, /^https:\/\/townhall\.example\//);
  } finally {
    if (prev === undefined) delete process.env.APP_URL; else process.env.APP_URL = prev;
  }
});
test("SVG screening decodes entities and blocks external refs", () => {
  assert.equal(checkSvg(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')), true);
  assert.equal(checkSvg(Buffer.from('<svg><image href="&#104;ttps://evil.example/x.png"/></svg>')), false);
  assert.equal(checkSvg(Buffer.from('<svg><a href="&#106;avascript:alert(1)"><text>x</text></a></svg>')), false);
  assert.equal(checkSvg(Buffer.from('<svg><use href="#ok"/></svg>')), true);
  assert.equal(checkSvg(Buffer.from('<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>')), false);
});
test("sanitizer rejects backslash protocol-relative and huge styles, strips ids", () => {
  assert.equal(safeHref("/\\evil.example"), null);
  assert.equal(safeHref("//evil.example"), "https://evil.example");
  const out = sanitizeBlogHtml('<p id="x" style="font-size:999999px;color:red">hi</p><a id="y" name="z" href="/ok">l</a>');
  assert.doesNotMatch(out, /999999|id=|name=/);
  assert.match(out, /color:\s*red/);
  const deep = "<span>".repeat(5000) + "x" + "</span>".repeat(5000);
  assert.doesNotThrow(() => sanitizeBlogHtml(deep));
});
test("readBody hard-caps streamed JSON and json() is no-store", async () => {
  const big = new Request("https://example.com/api/x", { method: "POST", body: JSON.stringify({ a: "x".repeat(3 * 1024 * 1024) }), headers: { "content-type": "application/json" } });
  await assert.rejects(() => readBody(big), /too large/);
  assert.equal(json({ ok: true }).headers.get("cache-control"), "no-store");
});
test("readFormDataCapped caps multipart and parses normal uploads", async () => {
  const fd = new FormData();
  fd.set("file", new Blob(["hello"], { type: "text/plain" }), "a.txt");
  const ok = new Request("https://example.com/up", { method: "POST", body: fd });
  const parsed = await readFormDataCapped(ok, 1024);
  assert.equal((parsed?.get("file") as File)?.name, "a.txt");
  const fd2 = new FormData();
  fd2.set("file", new Blob(["x".repeat(2 * 1024 * 1024)]), "b.bin");
  const big = new Request("https://example.com/up", { method: "POST", body: fd2 });
  await assert.rejects(() => readFormDataCapped(big, 1024), /too large/);
});

test("rate limiter flood does not reset every live counter", () => {
  const stamp = Date.now();
  for (let i = 0; i < 5000; i++) rateLimit(`flood-a-${stamp}-${i}`, 5, 60000);
  const marker = `marker-${stamp}`;
  rateLimit(marker, 1, 60000);
  // Push past MAX_BUCKETS: eviction must drop only the oldest
  // tenth, not clear() every counter (the marker, mid-order,
  // keeps its count and still blocks).
  for (let i = 0; i < 6000; i++) rateLimit(`flood-b-${stamp}-${i}`, 5, 60000);
  assert.throws(() => rateLimit(marker, 1, 60000), /Too many/);
});
test("session cookie is Secure when configured origin is https", async () => {
  const { sessionCookieHeader } = await import("../lib/auth");
  const prev = process.env.APP_URL;
  process.env.APP_URL = "https://townhall.example";
  try {
    const req = new Request("http://townhall.example/api/auth/login", {
      method: "POST", headers: { "x-forwarded-proto": "http" },
    });
    assert.match(sessionCookieHeader("tok", req), /; Secure/);
  } finally {
    if (prev === undefined) delete process.env.APP_URL; else process.env.APP_URL = prev;
  }
});

/* Deep security audit 2026-12-22 regression tests. */
test("CSRF check does not trust x-forwarded-host", () => {
  const req = new Request("https://example.com/api/me/profile", {
    method: "PATCH",
    headers: { origin: "https://evil.example", "x-forwarded-host": "evil.example" },
  });
  assert.throws(() => assertSameOrigin(req), /Cross-origin/);
});
test("SVG screening blocks namespace-prefixed script and external DTD", () => {
  assert.equal(checkSvg(Buffer.from('<svg xmlns:x="urn:x"><x:script>alert(1)</x:script></svg>')), false);
  assert.equal(checkSvg(Buffer.from('<!DOCTYPE svg SYSTEM "https://evil.example/x.dtd"><svg></svg>')), false);
  assert.equal(checkSvg(Buffer.from('<svg><foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></body></foreignObject></svg>')), false);
});
test("identity rate limit counts failures only and clears on success", async () => {
  const { checkIdentityLimit, recordIdentityFailure, clearIdentityLimit } =
    await import("../lib/rate-limit");
  const id = `victim-${Date.now()}@example.com`;
  // Successful sign-ins never record, so they cannot lock the account.
  for (let i = 0; i < 30; i++) checkIdentityLimit("login", id, 15, 60000);
  for (let i = 0; i < 15; i++) recordIdentityFailure("login", id, 60000);
  assert.throws(() => checkIdentityLimit("login", id, 15, 60000), /Too many failed/);
  clearIdentityLimit("login", id);
  assert.doesNotThrow(() => checkIdentityLimit("login", id, 15, 60000));
});
test("ticket reply token matches only the issued token", async () => {
  const { newTicketReplyToken, ticketReplyTokenMatches } = await import("../lib/tickets");
  const { token, hash } = newTicketReplyToken();
  assert.equal(ticketReplyTokenMatches(hash, token), true);
  assert.equal(ticketReplyTokenMatches(hash, token + "x"), false);
  assert.equal(ticketReplyTokenMatches(hash, ""), false);
  assert.equal(ticketReplyTokenMatches(null, token), false);
});
test("image metadata strip removes EXIF APP1 and PNG text chunks", async () => {
  const { stripImageMetadata } = await import("../lib/strip-image-metadata");
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, 0x13]),
    Buffer.from("Exif\0\0GPSDATA1234")]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 2, 3, 4, 5, 6]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sos]);
  const out = stripImageMetadata(jpg, "jpg");
  assert.equal(out.includes(Buffer.from("GPSDATA")), false);
  assert.equal(out.includes(sos), true);
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type), data, Buffer.alloc(4)]);
  };
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.alloc(13)),
    chunk("tEXt", Buffer.from("GPS\0secret-location")),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  const pngOut = stripImageMetadata(png, "png");
  assert.equal(pngOut.includes(Buffer.from("secret-location")), false);
  assert.equal(pngOut.includes(Buffer.from("IHDR")), true);
});
test("displayAuthor honours Display Real Name off", async () => {
  const { displayAuthor } = await import("../lib/serialize");
  assert.equal(displayAuthor({ id: 1, name: "Real Name", settings: { showRealName: false } })?.name,
    "TownHall Member");
  assert.equal(displayAuthor({ id: 1, name: "Real Name", settings: { showRealName: true } })?.name,
    "Real Name");
});
test("voting closes at admin override and deadline", async () => {
  const { isVotingOpen } = await import("../lib/voting");
  const past = new Date(Date.now() - 60000);
  assert.equal(isVotingOpen({ status: "ACTIVE", votingClosesAt: past }), false);
  assert.equal(isVotingOpen({ status: "ACTIVE", deadline: past }), false);
  assert.equal(isVotingOpen({ status: "ACTIVE", deadline: new Date(Date.now() + 60000) }), true);
});
test("plugin sample data/defaults are allowlisted and coerced (2026-12-26 audit)", async () => {
  const { validatePluginDefinition } = await import("../lib/plugin-runtime");
  const def = validatePluginDefinition({
    slug: "demo", name: "Demo",
    fields: [
      { key: "title", label: "Title", type: "text", required: true },
      { key: "amount", label: "Amount", type: "money" },
      { key: "contact", label: "Contact", type: "email" },
    ],
    settings: [
      { key: "note", label: "Note", type: "text", default: { nested: "secret" } },
      { key: "limit", label: "Limit", type: "number", default: "12" },
    ],
    sampleData: [
      { title: "Ok", amount: "$1,200", contact: "a@example.com", evil: "x", nested: { y: 1 } },
      { amount: 5 },
      { title: "Bad email", contact: "not-an-email" },
    ],
  }, "demo");
  assert.deepEqual(def.sampleData, [
    { title: "Ok", amount: 1200, contact: "a@example.com" },
  ]);
  assert.equal(def.settings[0].default, "");
  assert.equal(def.settings[1].default, 12);
});
test("readTextCapped caps outbound bodies while streaming", async () => {
  const { readTextCapped } = await import("../lib/fetch-body");
  const res = new Response("x".repeat(100000));
  const out = await readTextCapped(res, 1024);
  assert.equal(out.length, 1024);
});
