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
