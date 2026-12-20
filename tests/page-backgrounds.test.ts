import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  PAGE_BACKGROUND_PAGES,
  PageBackgroundValidationError,
  applyPageBackgroundToHtml,
  collectPageBackgroundUploads,
  defaultPageBackgrounds,
  isDefaultPageBackgrounds,
  pageBackgroundCss,
  sanitizePageBackgrounds,
  themePageBackgroundDefaults,
  themePageBackgroundImage,
  validatePageBackgroundUpdate,
} from "../lib/page-backgrounds";

const IMG = "/uploads/theme/page-bg-about-us-x.jpg";
const template = (f: string) =>
  readFileSync(path.join(process.cwd(), "templates", f), "utf8");

test("every public page is listed, admin sign-in excluded", () => {
  const files = readdirSync(path.join(process.cwd(), "templates"))
    .filter((f) => f.endsWith(".html"));
  const listed = new Set(PAGE_BACKGROUND_PAGES.map((p) => p.file));
  for (const f of files) {
    if (f === "admin-login.html") assert.equal(listed.has(f), false);
    else assert.ok(listed.has(f), f);
  }
  assert.equal(listed.size, files.length - 1);
});

test("defaults are off everywhere and apply as a no-op", () => {
  const d = defaultPageBackgrounds();
  assert.equal(isDefaultPageBackgrounds(d), true);
  const html = template("about-us.html");
  assert.equal(applyPageBackgroundToHtml(html, d["about-us.html"]), html);
  assert.equal(
    applyPageBackgroundToHtml(html, { enabled: false, image: IMG }), html);
  assert.equal(sanitizePageBackgrounds(null)["index.html"].enabled, false);
  // Stored junk / unknown pages are dropped; enabled needs an image.
  const s = sanitizePageBackgrounds({
    "about-us.html": { enabled: true, image: IMG },
    "blog.html": { enabled: true, image: null },
    "nope.html": { enabled: true, image: IMG },
    "forum.html": { enabled: true, image: "https://evil.example/x.jpg" },
  });
  assert.deepEqual(s["about-us.html"], { enabled: true, image: IMG });
  assert.equal(s["blog.html"].enabled, false);
  assert.equal(s["forum.html"].image, null);
});

test("faded CSS: header band, both theme veils, wins with !important", () => {
  const html = template("about-us.html");
  const css = pageBackgroundCss(html, { enabled: true, image: IMG }, false);
  assert.match(css, /^\.hex-bg,\.subpage-header-bg\{/);
  assert.match(css, /linear-gradient\(rgba\(13,27,46,0\.84\),rgba\(21,82,130,0\.8\)\)/);
  assert.match(css, /url\("\/uploads\/theme\/page-bg-about-us-x\.jpg"\) !important/);
  const civil = pageBackgroundCss(html, { enabled: true, image: IMG }, true);
  assert.match(civil, /rgba\(12,43,31,0\.82\)/);
  const out = applyPageBackgroundToHtml(html, { enabled: true, image: IMG });
  assert.match(out, /<style id="th-page-background">/);
  assert.match(out, /data-th-page-bg="custom"/);
});

test("band-less pages: top bar, then light faded page background", () => {
  const support = template("support.html");
  assert.doesNotMatch(support, /class="[^"]*\bhex-bg\b/);
  assert.match(
    pageBackgroundCss(support, { enabled: true, image: IMG }),
    /^\.topbar-bg\{/);
  const login = template("login.html");
  const css = pageBackgroundCss(login, { enabled: true, image: IMG });
  assert.match(css, /^body\{/);
  assert.match(css, /rgba\(255,255,255,0\.88\)/);
  // Home hero slider page uses the band selector too.
  assert.match(
    pageBackgroundCss(template("index.html"), { enabled: true, image: IMG }),
    /^\.hex-bg/);
});

test("validated merge: toggle, reset, and rejections", () => {
  const current = defaultPageBackgrounds();
  current["about-us.html"] = { enabled: true, image: IMG };
  const off = validatePageBackgroundUpdate(
    { "about-us.html": { enabled: false } }, current);
  assert.deepEqual(off["about-us.html"], { enabled: false, image: IMG });
  const reset = validatePageBackgroundUpdate(
    { "about-us.html": { enabled: false, image: null } }, current);
  assert.deepEqual(reset["about-us.html"], { enabled: false, image: null });
  assert.deepEqual(collectPageBackgroundUploads(current), [IMG]);
  const bad = (raw: unknown, pattern: RegExp) =>
    assert.throws(() => validatePageBackgroundUpdate(raw, current),
      (e: unknown) => e instanceof PageBackgroundValidationError &&
        pattern.test((e as Error).message));
  bad({ "admin-login.html": { enabled: true, image: IMG } }, /Unknown page/);
  bad({ "blog.html": { enabled: true } }, /before turning it on/);
  bad({ "blog.html": { enabled: "yes" } }, /true or false/);
  bad({ "blog.html": { image: "https://evil.example/x.jpg" } },
    /uploaded page background/);
  bad({ "blog.html": { opacity: 0.5 } }, /Unknown field/);
  bad({}, /at least one page/);
});

test("admin Theme page + wiring + settings refusal", () => {
  const theme = template("admin/theme.html");
  assert.match(theme, /id="page-backgrounds-section"/);
  assert.match(theme, /Per-Page Faded Backgrounds/);
  assert.match(theme, /id="page-bg-fields"/);
  assert.match(theme, /id="page-bg-reset-all"/);
  const wiring = readFileSync(
    path.join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /\/api\/admin\/page-backgrounds\/upload/);
  assert.match(wiring, /data-page-bg-toggle/);
  const settings = readFileSync(
    path.join(process.cwd(), "app/api/admin/settings/route.ts"), "utf8");
  assert.match(settings, /isPageBackgroundKey/);
  const slug = readFileSync(
    path.join(process.cwd(), "app/[...slug]/route.ts"), "utf8");
  assert.match(slug, /applyPageBackgroundToHtml/);
});

test("theme preview defaults: per page, depending on theme", () => {
  const civil = themePageBackgroundDefaults("civil-government");
  const nonprofit = themePageBackgroundDefaults("non-profit");
  const dflt = themePageBackgroundDefaults("default");
  for (const p of PAGE_BACKGROUND_PAGES) {
    assert.match(civil[p.file], /^\/images\/civil\//, p.file);
    assert.match(nonprofit[p.file], /^\/images\/nonprofit\//, p.file);
    assert.equal(dflt[p.file],
      "/images/uploaded/Index/hero-background-large.png");
  }
  // Different pages rotate to different theme images.
  assert.ok(new Set(Object.values(civil)).size > 1);
  assert.equal(themePageBackgroundImage("education", "about-us.html"),
    civil["about-us.html"].replace("/images/civil/civil-", "/images/education/education-")
      .replace("audience-meeting", "meeting").replace("townhall", "community")
      .replace("ballot-box", "ballot").replace("meetings", "meetings")
      .replace("residents", "members").replace("projects", "projects")
      .replace("budget-analytics", "impact"));
});
