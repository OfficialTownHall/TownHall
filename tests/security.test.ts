import { test } from "node:test";
import assert from "node:assert/strict";
import { assertSameOrigin, assertUploadSize } from "../lib/api";
import { rateLimit } from "../lib/rate-limit";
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
