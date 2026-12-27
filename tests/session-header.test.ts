import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { applySessionHeaderToHtml } from "../lib/session-header";

const SEP = '<span class="hidden text-white/40 sm:inline">|</span>';
const FIXTURE =
  "<html><body>" +
  '<div class="topbar-bg"><nav aria-label="Account">' +
  '<a href="https://github.com/example">GitHub</a>' + SEP +
  '<a href="member-profile.html">My Profile</a>' +
  '<div class="relative" id="brian-menu-wrap">' +
  '<button type="button" id="brian-menu-btn">' +
  '<span class="flex h-9 w-9 rounded-full"><img src="images/avatar-default.svg" alt=""></span>' +
  "\n          User Brian\n          " +
  '<span aria-hidden="true" class="text-xs">▼</span></button>' +
  '<div id="brian-menu"><a href="account-settings.html">Account Settings</a>' +
  '<a href="login.html">Log Out</a></div></div>' + SEP +
  '<a href="register.html">Join Now</a>' + SEP +
  '<a href="login.html">Login</a>' +
  "</nav></div>" +
  // Content calls to action outside the account nav must survive.
  '<main><a href="register.html">Join Now</a> ' +
  '<a href="login.html">Login</a></main>' +
  "</body></html>";

function accountNav(html: string): string {
  const at = html.indexOf('aria-label="Account"');
  return html.slice(at, html.indexOf("</nav>", at));
}

test("signed in: Join Now/Login hidden, My Profile + photo dropdown shown", () => {
  const out = applySessionHeaderToHtml(FIXTURE, { name: "Jane Doe" });
  const nav = accountNav(out);
  assert.ok(!nav.includes("Join Now"), nav);
  assert.ok(!/>Login</.test(nav), nav);
  assert.ok(nav.includes("My Profile"), nav);
  assert.ok(nav.includes('id="brian-menu-wrap"'), nav);
  assert.ok(nav.includes("avatar-default.svg"), nav); // photo slot
  assert.ok(nav.includes("User Jane"), nav); // "User <first name>"
  assert.ok(!nav.includes("User Brian"), nav);
  assert.ok(nav.includes("Log Out"), nav);
  // No dangling separators: GitHub | My Profile [dropdown]
  assert.equal((nav.match(/text-white\/40/g) ?? []).length, 1, nav);
  // Content CTAs untouched.
  assert.match(out, /<main><a href="register\.html">Join Now<\/a>/);
});

test("signed out: My Profile + dropdown/photo removed, Join Now/Login shown", () => {
  const out = applySessionHeaderToHtml(FIXTURE, null);
  const nav = accountNav(out);
  assert.ok(!nav.includes("My Profile"), nav);
  assert.ok(!out.includes('id="brian-menu-wrap"'), out);
  assert.ok(!nav.includes("brian-menu-btn"), nav);
  assert.ok(!nav.includes("avatar-default.svg"), nav); // no photo
  assert.ok(nav.includes("Join Now"), nav);
  assert.ok(nav.includes("Login"), nav);
  // GitHub | Join Now | Login — both separators kept, none dangling.
  assert.equal((nav.match(/text-white\/40/g) ?? []).length, 2, nav);
});

test("pages without an account nav are unchanged", () => {
  const html = '<html><body><a href="register.html">Join Now</a></body></html>';
  assert.equal(applySessionHeaderToHtml(html, null), html);
  assert.equal(
    applySessionHeaderToHtml(html, { name: "Jane Doe" }), html);
});

test("every shipped public template top bar follows the session", () => {
  const dir = path.join(process.cwd(), "templates");
  let checked = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(path.join(dir, file), "utf8");
    if (!html.includes('aria-label="Account"')) continue;
    checked++;
    const signedIn = accountNav(
      applySessionHeaderToHtml(html, { name: "Jane Doe" }));
    assert.ok(!signedIn.includes("Join Now"), file);
    assert.ok(signedIn.includes("My Profile"), file);
    assert.ok(signedIn.includes('id="brian-menu-wrap"'), file);
    assert.ok(signedIn.includes("User Jane"), file);
    for (const option of ["My Profile", "My Tickets", "Notifications",
      "Vote History", "Account Settings", "Log Out"]) {
      assert.ok(signedIn.includes(">" + option + "</a>"),
        file + " missing dropdown option " + option);
    }
    const signedOutHtml = applySessionHeaderToHtml(html, null);
    const signedOut = accountNav(signedOutHtml);
    assert.ok(!signedOut.includes("My Profile"), file);
    assert.ok(!signedOutHtml.includes('id="brian-menu-wrap"'), file);
    assert.ok(signedOut.includes("Join Now"), file);
    assert.ok(signedOut.includes("Login"), file);
  }
  assert.equal(checked, 35);
});
