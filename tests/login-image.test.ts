import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  applyLoginImageToHtml,
  isLoginImageUrl,
  LOGIN_IMAGE_PAGES,
} from "../lib/login-image";

const PAGE = `<div><img src="images/login-council-meeting.jpg?v=20261226" alt="Council meeting" class="w-full" /></div>`;

test("only uploaded login-image URLs are accepted", () => {
  assert.equal(isLoginImageUrl("/uploads/login/login-abc.png"), true);
  assert.equal(isLoginImageUrl("/uploads/login/../secret.png"), false);
  assert.equal(isLoginImageUrl("https://evil.example/x.png"), false);
  assert.equal(isLoginImageUrl("/images/login-council-meeting.jpg"), false);
  assert.equal(isLoginImageUrl(null), false);
});

test("uploaded image replaces the authored right-side auth image", () => {
  const out = applyLoginImageToHtml(PAGE, "/uploads/login/login-abc.jpg");
  assert.match(out, /src="\/uploads\/login\/login-abc\.jpg"/);
  assert.match(out, /alt="Login and registration illustration"/);
  assert.match(out, /data-login-image="custom"/);
  assert.doesNotMatch(out, /login-council-meeting/);
});

test("no upload keeps the current default image unchanged", () => {
  assert.equal(applyLoginImageToHtml(PAGE, null), PAGE);
  assert.equal(applyLoginImageToHtml(PAGE, "https://evil.example/x.png"), PAGE);
});

test("login image applies to login/register/forgot/reset/admin-login", () => {
  for (const page of ["login.html", "register.html", "forgot-password.html", "reset-password.html", "admin-login.html"]) {
    assert.ok(LOGIN_IMAGE_PAGES.has(page), page);
    const html = readFileSync(path.join(process.cwd(), "templates", page), "utf8");
    assert.match(html, /src="images\/login-council-meeting\.jpg\?v=20261226"/, page);
  }
});

test("admin Theme page carries the Login / Register section", () => {
  const theme = readFileSync(
    path.join(process.cwd(), "templates/admin/theme.html"), "utf8");
  assert.match(theme, /id="login-register-section"/);
  assert.match(theme, /Login \/ Register/);
  assert.match(theme, /id="login-image-file"/);
  assert.match(theme, /id="login-image-reset"/);
  assert.match(theme, /Reset to Default Image/);
});

test("login/register/forgot carry council image and forgot-password tutorial modal", () => {
  for (const page of ["login.html", "register.html", "forgot-password.html"]) {
    const html = readFileSync(path.join(process.cwd(), "templates", page), "utf8");
    assert.match(html, /login-council-meeting\.jpg/, page);
    assert.match(html, /id="forgot-tutorial-play"/, page);
    assert.match(html, /id="forgot-tutorial-modal"/, page);
    assert.match(html, /videos\/forgot-password-tutorial\.mp4/, page);
    assert.match(html, /js\/forgot-password-tutorial\.js/, page);
    assert.doesNotMatch(html, /explainer-play/, page);
  }
});
