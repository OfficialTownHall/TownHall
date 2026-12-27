import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  DEFAULT_FOOTER_LINKS,
  DEFAULT_NAV_LINKS,
  applyFooterToHtml,
  applyNavigationToHtml,
  sanitizeNavLinks,
} from "../lib/navigation";
import {
  DEFAULT_STYLES,
  applyStylesToHtml,
  isDefaultStyles,
  sanitizeStyles,
} from "../lib/styles";
import {
  DEFAULT_THEME_BACKGROUNDS,
  applyThemeBackgroundsToHtml,
  isDefaultThemeBackgrounds,
  sanitizeThemeBackgrounds,
} from "../lib/theme-backgrounds";
import { applyLoginImageToHtml } from "../lib/login-image";
import {
  DEFAULT_HEADER_FOOTER,
  applyHeaderFooterToHtml,
  sanitizeHeaderFooter,
} from "../lib/header-footer";
import { applyCivilThemeToHtml } from "../lib/vertical-theme";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const INDEX = read("templates/index.html");

test("navigation defaults are exactly the authored links (save-untouched is a no-op)", () => {
  const authored = (label: string) => {
    const m = new RegExp(`<nav[^>]*aria-label="${label}"[^>]*>([\\s\\S]*?)</nav>`).exec(INDEX);
    assert.ok(m, label);
    return [...m[1].matchAll(/<a[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)]
      .map((a) => ({ label: a[2].trim(), url: a[1] }))
      .filter((l) => l.url !== "#");
  };
  // Authored Main hrefs are "#" placeholders wired client-side; labels/order match.
  assert.deepEqual(DEFAULT_NAV_LINKS.map((l) => l.label),
    ["Home", "TownHall", "Blog", "Meetings", "Forums", "Projects"]);
  assert.deepEqual(DEFAULT_FOOTER_LINKS, authored("Footer"));
  assert.equal(sanitizeNavLinks(DEFAULT_FOOTER_LINKS)?.length, 7);
  assert.equal(sanitizeNavLinks([{ label: "x", url: "javascript:alert(1)" }]), null);
});

test("custom nav/footer labels are explicit: civil overlay cannot rewrite them", () => {
  const links = [{ label: "Members Company", url: "members.html" }];
  const out = applyFooterToHtml(applyNavigationToHtml(INDEX, links, "index.html"), links);
  assert.match(out, /data-footer-nav="1" data-vertical-keep[^>]*>Members Company<\/a>/);
  assert.match(out, /data-primary-nav="1" data-vertical-keep[^>]*>Members Company<\/a>/);
  // Server civil pass leaves custom labels; overlay skips data-vertical-keep.
  assert.match(applyCivilThemeToHtml(out, "TownHall"), /Members Company/);
  assert.match(read("public/js/vertical-theme.js"), /data-vertical-keep/);
});

test("styles: explicit colours/font/logo apply server-side, defaults inject nothing", () => {
  assert.equal(applyStylesToHtml(INDEX, DEFAULT_STYLES), INDEX);
  assert.ok(isDefaultStyles(sanitizeStyles(null)));
  const explicitBlue = sanitizeStyles({ ...DEFAULT_STYLES, coloursExplicit: true });
  assert.ok(!isDefaultStyles(explicitBlue));
  assert.match(applyStylesToHtml(INDEX, explicitBlue), /id="th-styles"/);
  assert.match(applyStylesToHtml(INDEX, explicitBlue), /!important/);
  const custom = sanitizeStyles({
    primary: "#123abc", accent: "#fed321", coloursExplicit: true,
    logoUrl: "/uploads/logo/mine.png", footerLogoUrl: "/uploads/logo/foot.png",
    font: "inter",
  });
  const out = applyStylesToHtml(INDEX, custom);
  assert.match(out, /src="\/uploads\/logo\/mine\.png"/);
  assert.match(out, /src="\/uploads\/logo\/foot\.png"/);
  assert.match(out, /family=Inter/);
  // Civil pass never swaps the (custom or promo) logo.
  assert.match(applyCivilThemeToHtml(out), /src="\/uploads\/logo\/mine\.png"/);
});

test("theme backgrounds: every area/mode injects CSS, defaults are a no-op", () => {
  assert.equal(applyThemeBackgroundsToHtml(INDEX, DEFAULT_THEME_BACKGROUNDS), INDEX);
  assert.ok(isDefaultThemeBackgrounds(sanitizeThemeBackgrounds(null)));
  for (const mode of ["solid", "gradient", "none", "image"] as const) {
    const b = sanitizeThemeBackgrounds({
      topbar: { mode, image: "/uploads/theme/x.png", color: "#112233",
        gradientFrom: "#112233", gradientTo: "#445566", gradientDirection: "to left" },
      hero: { mode, image: "/uploads/theme/x.png" },
      footer: { mode, image: "/uploads/theme/x.png" },
      subpage: { mode, image: "/uploads/theme/x.png" },
    });
    const out = applyThemeBackgroundsToHtml(INDEX, b, true);
    assert.match(out, /id="th-theme-backgrounds"/, mode);
    assert.match(out, /\.topbar-bg\{/, mode);
    assert.match(out, /\.hex-bg\[data-slider\]\{/, mode);
    assert.match(out, /footer\.footer-bg\{/, mode);
    assert.match(out, /\.hex-bg:not\(\[data-slider\]\)\{/, mode);
  }
  // External image URLs are rejected by the sanitizer.
  assert.equal(sanitizeThemeBackgrounds({ topbar: { mode: "image", image: "https://evil.example/x.png" } }).topbar.image, null);
});

test("header/footer layouts inject CSS, defaults are a no-op", () => {
  assert.equal(applyHeaderFooterToHtml(INDEX, DEFAULT_HEADER_FOOTER), INDEX);
  for (const patch of [
    { header: "centered-logo" }, { header: "stacked" }, { header: "logo-right" },
    { navigation: "centered" }, { navigation: "pills" }, { navigation: "spread" },
    { footer: "columns" }, { footer: "centered" }, { footer: "minimal" },
  ]) {
    const layout = sanitizeHeaderFooter(patch);
    assert.match(applyHeaderFooterToHtml(INDEX, layout), /id="th-header-footer"/, JSON.stringify(patch));
  }
});

test("login image replaces the authored hero on auth pages only via the route list", () => {
  const login = read("templates/login.html");
  assert.match(login, /images\/login-council-meeting\.jpg/);
  const out = applyLoginImageToHtml(login, "/uploads/login/custom.png");
  assert.match(out, /src="\/uploads\/login\/custom\.png"[^>]*data-login-image="custom"/);
  assert.equal(applyLoginImageToHtml(login, null), login);
  assert.equal(applyLoginImageToHtml(login, "https://evil.example/x.png"), login);
});

test("settings template defaults match seed/code defaults", () => {
  const s = read("templates/admin/settings.html");
  assert.match(s, /id="site-tagline"[^>]*value="Your Voice, Your Vote — Shape It Together\."/);
  assert.match(s, /id="votes-required"[^>]*value="50"/);
  assert.match(s, /id="petition-window"[^>]*value="30"/);
  assert.match(s, /id="blog-posts-per-page"[^>]*value="5"/);
  assert.match(s, /aria-checked="true" aria-label="Moderation Alerts"/);
  assert.match(s, /aria-checked="false" aria-label="Two-Factor Required for Admins"/);
  assert.match(s, /<option selected>8 hours<\/option>/);
  const sec = read("templates/admin/security.html");
  assert.match(sec, /aria-checked="false" data-toggle data-toggle-label="Require two-factor/);
  assert.match(sec, /aria-checked="true" data-toggle data-toggle-label="Login alerts"/);
  // No stale stored-flag-only 2FA wording (real TOTP exists).
  assert.doesNotMatch(s + sec, /stored flag only/);
});

test("every generic setting has a consumer or is honestly stored-only", () => {
  const settingsRoute = read("app/api/admin/settings/route.ts");
  const allowed = [...settingsRoute.matchAll(/"([a-z_]+)",/g)].map((m) => m[1]);
  const consumers: Record<string, string> = {
    site_name: "app/[...slug]/route.ts",
    tagline: "app/[...slug]/route.ts",
    blog_posts_per_page: "app/api/blog/route.ts",
    maintenance_mode: "app/[...slug]/route.ts",
    petition_review_required: "app/api/petitions/route.ts",
    comment_moderation: "app/api/comments/route.ts",
    new_petition_alerts: "lib/auth.ts",
    moderation_alerts: "lib/auth.ts",
    two_factor_required_for_admins: "lib/auth.ts",
    session_timeout_minutes: "lib/auth.ts",
    login_alerts: "app/api/auth/login/route.ts",
    vertical_theme: "lib/vertical-theme.ts",
    github_url: "lib/site-github.ts",
    voting_window_minutes: "lib/voting.ts",
  };
  for (const [key, file] of Object.entries(consumers)) {
    assert.ok(allowed.includes(key), `${key} allowed`);
    assert.match(read(file), new RegExp(key === "voting_window_minutes" ? "VOTING_WINDOW_SETTING|voting_window_minutes" : key), `${key} consumed in ${file}`);
  }
  // Stored-only settings are labelled as such in the admin UI/guide.
  const ui = read("templates/admin/settings.html") + read("templates/admin/security.html");
  for (const label of ["Weekly Email Digest", "Trusted devices", "Account recovery"])
    assert.match(ui, new RegExp(label));
  assert.match(ui, /Stored setting only|Stored only/);
  // Numeric settings are validated server-side.
  assert.match(settingsRoute, /votes_required_to_pass/);
  assert.match(settingsRoute, /must be between 1 and/);
});

test("toggles: blue when active, no excess padding, flush knob", () => {
  for (const page of readdirSync(path.join(process.cwd(), "templates/admin"))) {
    if (!page.endsWith(".html")) continue;
    const html = read(`templates/admin/${page}`);
    for (const m of html.matchAll(/<button[^>]*data-toggle[^>]*>/g)) {
      const on = /aria-checked="true"/.test(m[0]);
      assert.equal(/bg-brand/.test(m[0]), on, `${page}: ${m[0].slice(0, 140)}`);
      assert.doesNotMatch(m[0], /\bp[xy]?-\d/, `${page} toggle padding`);
    }
    assert.doesNotMatch(html, /left-0\.5 top-0\.5 h-5 w-5/, `${page} knob inset`);
  }
  const adminCss = read("public/admin/css/admin.css");
  assert.match(adminCss, /button\[data-toggle\][^{]*\{[\s\S]*?padding: 0;/);
  assert.match(adminCss, /button\[data-toggle\]\[aria-checked="true"\][^{]*\{\s*background-color: var\(--color-brand\);/);
  const css = read("public/css/tailwind.css");
  assert.match(css, /\.pref-toggle \{[^}]*padding: 0; margin: 0;/);
  assert.match(css, /\.pref-toggle\[aria-checked="true"\] \{ background-color: #155282; \}/);
  assert.match(css, /\.pref-toggle\[aria-checked="true"\] \.toggle-knob \{ left: 1\.75rem; \}/);
  assert.match(read("public/js/app-wiring.js"), /knob\.style\.left = on \? "1\.75rem" : "0"/);
  assert.match(read("public/js/preference-toggles.js"), /knob\.style\.left = !on \? "1\.75rem" : "0"/);
});

test("admin wiring collects blog posts per page and does not throw applying settings", () => {
  const wiring = read("public/js/admin-wiring.js");
  const collect = wiring.slice(wiring.indexOf("function collectSettings()"),
    wiring.indexOf("function saveSettings("));
  assert.match(collect, /out\.blog_posts_per_page/);
  const apply = wiring.slice(wiring.indexOf("function applySettings("),
    wiring.indexOf("function collectSettings()"));
  assert.doesNotMatch(apply, /out\.blog_posts_per_page/);
});

test("moderation queue: no Reports column, aligned equal action buttons", () => {
  const page = read("templates/admin/moderation.html");
  const head = /<table id="moderation-table"[\s\S]*?<\/thead>/.exec(page)?.[0] ?? "";
  assert.doesNotMatch(head, />Reports</);
  assert.match(head, />Comment</);
  assert.match(head, />Actions</);
  assert.match(page, /class="moderation-actions"/);
  const css = read("public/admin/css/admin.css");
  assert.match(css, /#moderation-table \.moderation-actions \{[^}]*flex-wrap: nowrap; align-items: center;/s);
  assert.match(css, /#moderation-table \.moderation-actions > button \{[^}]*width: 5\.5rem; height: 1\.875rem;/s);
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /if \(mode !== "moderation"\) setText\(tds\[2\]/);
  // Forum reports get Reviewed/Dismiss only (no Pin), flagged sorts first.
  assert.match(wiring, /\} else if \(mode !== "moderation"\) \{/);
  assert.match(wiring, /a\.status in rank \? rank\[a\.status\] : 9/);
});

test("theme switch shows logo+spinner overlay until complete; civil first paint shows it too", () => {
  const js = read("public/js/vertical-theme.js");
  assert.match(js, /th-theme-switching/);
  assert.match(js, /app-logo\.svg/);
  assert.match(js, /th-theme-spin/);
  assert.match(js, /Switching to /);
  assert.match(js, /role.*status/);
  // Error path removes overlay and re-enables cards.
  assert.match(js, /hideSwitchOverlay\(\);[\s\S]{0,200}c\.disabled = false/);
  const route = read("app/[...slug]/route.ts");
  assert.match(route, /admin\/theme\.html/);
  assert.match(route, /th-theme-switching/);
  assert.match(route, /html::before/);
  assert.match(route, /html::after/);
  assert.match(route, /prefers-reduced-motion/);
});

test("Styles colours reflect the active theme unless explicitly saved", async () => {
  const { effectiveColours, DEFAULT_STYLES } = await import("../lib/styles");
  const untouched = { ...DEFAULT_STYLES };
  assert.deepEqual(effectiveColours(untouched, "default"),
    { preset: "townhall-blue", primary: "#2e7cc0", accent: "#f59e0b", explicit: false });
  assert.deepEqual(effectiveColours(untouched, "civil-government"),
    { preset: "civil-government", primary: "#1b5e43", accent: "#b9975b", explicit: false });
  const explicitBlue = { ...DEFAULT_STYLES, coloursExplicit: true };
  assert.equal(effectiveColours(explicitBlue, "civil-government").preset, "townhall-blue");
  assert.equal(effectiveColours(explicitBlue, "civil-government").explicit, true);
  const custom = { ...DEFAULT_STYLES, preset: "custom", primary: "#123456", accent: "#abcdef" };
  assert.equal(effectiveColours(custom, "civil-government").primary, "#123456");
  // API + wiring surface the effective colours.
  assert.match(read("app/api/admin/styles/route.ts"), /effective: effectiveColours\(s, verticalTheme\)/);
  assert.match(read("public/js/admin-wiring.js"), /data\.effective/);
  assert.match(read("templates/admin/settings.html"), /id="style-theme-note"/);
});

test("Add Thread body is TinyMCE rich text, sanitized server-side and on render", async () => {
  assert.match(read("templates/forum.html"), /vendor\/tinymce\/tinymce\.min\.js/);
  assert.match(read("templates/forum.html"), /tinymce-blog-editor\.js/);
  assert.match(read("templates/forum-thread.html"), /blog-html\.js/);
  assert.match(read("public/js/modals.js"), /forum-thread-body-html/);
  const wiring = read("public/js/app-wiring.js");
  assert.match(wiring, /function buildThreadModal\(\)/);
  assert.match(wiring, /if \(threadModal\) return true;/); // built once, never rebuilt while typing
  assert.match(wiring, /forumThreadEditor\.sync\(\)/);
  assert.match(wiring, /TownHallBlogHtml\.toHtml\(t\.body/);
  assert.match(read("app/api/forum/threads/route.ts"), /sanitizeBlogHtml\(str\(body\.body\)\)/);
  // Admin New/Edit thread body: same shared editor + sanitizer as public.
  const adminForums = read("templates/admin/forums.html");
  assert.match(adminForums, /\.\.\/js\/blog-html\.js/);
  assert.match(adminForums, /\.\.\/js\/vendor\/tinymce\/tinymce\.min\.js/);
  assert.match(adminForums, /\.\.\/js\/tinymce-blog-editor\.js/);
  assert.match(adminForums, /id="forum-thread-body-html"/);
  // No `required` on the editor textarea (TinyMCE hides it; JS + server
  // check visible text instead).
  assert.doesNotMatch(adminForums, /id="forum-thread-body"[^>]*\brequired\b/);
  const adminWiring = read("public/js/admin-wiring.js");
  assert.match(adminWiring, /ensureForumThreadEditor/);
  assert.match(adminWiring, /openForumThreadEditor\(""\)/);
  assert.match(adminWiring, /openForumThreadEditor\(thread\.body \|\| ""\)/);
  assert.match(adminWiring, /forumThreadEditor\.sync\(\)|ed\.sync\(\)/);
  assert.match(adminWiring, /body: bodyHtml/);
  // One shared TinyMCE option set everywhere (Brian 2026-12-19):
  // the Reply Email Body set, helper-owned; no per-editor
  // compact/profile/toolbarMode anywhere in the wiring.
  const helper = read("public/js/tinymce-blog-editor.js");
  assert.match(helper, /var SHARED_OPTIONS = \{/);
  assert.match(helper, /menubar: false/);
  assert.match(helper,
    /plugins: "advlist autolink charmap link lists preview quickbars"/);
  assert.match(helper, /toolbar_mode: sharedToolbarMode\(\)/);
  assert.doesNotMatch(helper, /opts\.(compact|profile|toolbarMode)/);
  assert.doesNotMatch(adminWiring, /profile: "email"|toolbarMode:/);
  assert.doesNotMatch(wiring, /profile: "email"|toolbarMode:/);
  assert.match(adminWiring, /TownHallBlogHtml\.textOf\(bodyHtml\)/);
  // Server re-sanitizes admin create and edit, rejecting empty bodies.
  assert.match(read("app/api/admin/forums/route.ts"),
    /sanitizeBlogHtml\(str\(body\.body\)\)/);
  assert.match(read("app/api/admin/forums/threads/[id]/route.ts"),
    /sanitizeBlogHtml\(str\(body\.body\)\)/);
  assert.match(read("templates/admin/documentation.html"),
    /New thread<\/strong> \/ Edit thread body/);
  const { sanitizeBlogHtml, blogHtmlToText } = await import("../lib/sanitize-html");
  const clean = sanitizeBlogHtml('<p><strong>Hi</strong><script>alert(1)</script></p>');
  assert.match(clean, /<strong>Hi<\/strong>/);
  assert.doesNotMatch(clean, /script|alert/);
  assert.equal(blogHtmlToText(sanitizeBlogHtml("<p>  </p>")), "");
  assert.match(sanitizeBlogHtml("plain line"), /<p>plain line<\/p>/);
});

test("GitHub URL setting controls the public top-bar GitHub link, both themes", async () => {
  const { sanitizeGithubUrl, applyGithubUrlToHtml, GITHUB_URL_SETTING_KEY } =
    await import("../lib/site-github");
  assert.equal(GITHUB_URL_SETTING_KEY, "github_url");
  // Blank/invalid hides; a valid URL is kept exactly as entered.
  for (const bad of ["", "   ", null, undefined, "github.com/x",
    "javascript:alert(1)", "data:text/html,x", "ftp://github.com/x",
    "https://user:pass@github.com/x", "https://github.com/a b"])
    assert.equal(sanitizeGithubUrl(bad), null, String(bad));
  assert.equal(sanitizeGithubUrl("  https://github.com/OfficialTownHall/TownHall/  "),
    "https://github.com/OfficialTownHall/TownHall/");

  const topbar = /<a href="https:\/\/github\.com\/webhostingcoopteam\/townhall"[^>]*class="flex items-center gap-2 hover:underline">/;
  assert.match(INDEX, topbar);
  // Unset/empty: link and its separator are gone, first paint.
  for (const none of [null, undefined, "", "  "]) {
    const out = applyGithubUrlToHtml(INDEX, none);
    assert.doesNotMatch(out, topbar, String(none));
    assert.doesNotMatch(out, />\s*GitHub\s*<\/a>/, String(none));
    assert.match(out, /My Profile/);
  }
  // Set: shown exactly, marked keep so Civil cannot rewrite it.
  const exact = "https://github.com/OfficialTownHall/TownHall/";
  const shown = applyGithubUrlToHtml(INDEX, exact);
  assert.ok(shown.includes(
    `<a href="${exact}" data-github-topbar="1" data-vertical-keep target="_blank"`));
  assert.match(applyCivilThemeToHtml(shown), new RegExp(
    `href="${exact.replace(/\//g, "\\/")}" data-github-topbar="1" data-vertical-keep`));
  assert.doesNotMatch(applyCivilThemeToHtml(applyGithubUrlToHtml(INDEX, "")),
    />\s*GitHub\s*<\/a>/);
  // Content GitHub links are not the top bar and stay untouched.
  const roadmap = read("templates/roadmap-and-priorities.html");
  assert.match(applyGithubUrlToHtml(roadmap, ""), /Visit GitHub/);
  assert.doesNotMatch(applyGithubUrlToHtml(roadmap, ""), topbar);
  // Every public template's top-bar link is controlled the same way.
  const dir = path.join(process.cwd(), "templates");
  let controlled = 0;
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const html = read(`templates/${f}`);
    if (!topbar.test(html)) continue;
    controlled++;
    assert.doesNotMatch(applyGithubUrlToHtml(html, ""), topbar, f);
    assert.ok(applyGithubUrlToHtml(html, exact).includes(`href="${exact}"`), f);
  }
  assert.ok(controlled >= 30, `${controlled} top-bar templates`);
  // Admin field (blank by default), wiring, validation, seed, route.
  const settings = read("templates/admin/settings.html");
  assert.match(settings, /<label for="site-github-url"[^>]*>GitHub URL<\/label>/);
  assert.match(settings, /id="site-github-url" type="url" value=""/);
  assert.match(settings, /Leave blank to hide the GitHub link/);
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /\["site-github-url", \["github_url", "githubUrl"\]\]/);
  assert.match(wiring, /out\.github_url = githubUrl\.value\.trim\(\)/);
  const route = read("app/api/admin/settings/route.ts");
  assert.match(route, /"github_url",/);
  assert.match(route, /sanitizeGithubUrl\(v\)/);
  assert.match(read("prisma/seed.ts"), /github_url: "",/);
  const slug = read("app/[...slug]/route.ts");
  assert.match(slug, /siteSetting\(GITHUB_URL_SETTING_KEY\)/);
  assert.match(slug, /applyGithubUrlToHtml\(html, githubUrl\)/);
  assert.match(slug, /if \(!isAdminSurface\) \{\s*const githubUrl/);
});

test("Danger Zone: Delete All Demo Data requires typed DELETE, ADMIN only", () => {
  const read = (rel: string) =>
    readFileSync(path.join(process.cwd(), rel), "utf8");
  // Admin > Settings carries the Danger Zone section + button.
  const settings = read("templates/admin/settings.html");
  assert.match(settings, /Danger Zone/);
  assert.match(settings, /data-action="delete-demo-data">Delete All Demo Data</);
  assert.match(settings, /type DELETE to confirm/);
  // Wiring prompts for the typed confirmation and only then calls
  // the endpoint with it; anything else cancels without a request.
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /action === "delete-demo-data"/);
  assert.match(wiring, /Type DELETE to confirm:/);
  assert.match(wiring, /if \(typed !== "DELETE"\) \{ toast\("Demo data deletion cancelled"\); return Promise\.resolve\(\); \}/);
  assert.match(wiring, /api\("POST", bp\("\/api\/admin\/demo-data"\), \{ confirm: "DELETE" \}\)/);
  // Endpoint: ADMIN role only, server-side typed confirmation,
  // rate-limited, one transaction, signed-in admin kept, audited.
  const route = read("app/api/admin/demo-data/route.ts");
  assert.match(route, /requireAdmin\(req, "manage_settings"\)/);
  assert.match(route, /me\.role !== "ADMIN"/);
  assert.match(route, /body\.confirm !== "DELETE"/);
  assert.match(route, /rateLimitIp\(req, "demo-data-delete"/);
  assert.match(route, /prisma\.\$transaction/);
  assert.match(route, /tx\.user\.deleteMany\(\{ where: \{ id: \{ not: me\.id \} \} \}\)/);
  for (const model of ["petition", "vote", "blogPost", "comment", "meeting",
      "forumThread", "forumReply", "project", "sprint", "notification",
      "supportTicket", "newsletterSubscriber"]) {
    assert.match(route, new RegExp(`tx\\.${model}\\.deleteMany\\(\\)`), model);
  }
  // Settings, policies, categories, roles and audit log are kept:
  // the endpoint never deletes them.
  for (const kept of ["siteSetting", "policyPage", "category",
      "forumCategory", "rolePermission", "auditLog"]) {
    assert.doesNotMatch(route, new RegExp(`tx\\.${kept}\\.deleteMany`), kept);
  }
  assert.match(route, /audit\(me\.id, "demo_data_deleted"/);
});
