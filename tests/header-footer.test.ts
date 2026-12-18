import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  DEFAULT_HEADER_FOOTER,
  applyCompanyNameToHtml,
  applyHeaderFooterToHtml,
  isDefaultHeaderFooter,
  sanitizeHeaderFooter,
  type HeaderFooterLayout,
} from "../lib/header-footer";
import { applyCivilThemeToHtml } from "../lib/vertical-theme";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const PAGE = `<html><head><title>TownHall</title></head><body>
<p>Copyright © 2026 TownHall</p></body></html>`;

/** Route order (app/[...slug]/route.ts): copyright/layout first, civil last. */
function served(html: string, layout: HeaderFooterLayout, civil: boolean, standalone = false) {
  let out = standalone
    ? applyCompanyNameToHtml(html, layout.companyName, layout.companyNameExplicit)
    : isDefaultHeaderFooter(layout)
      ? html
      : applyHeaderFooterToHtml(html, layout);
  if (civil) out = applyCivilThemeToHtml(out, layout.companyName, layout.companyNameExplicit);
  return out;
}
const holder = (html: string) =>
  /Copyright © 2026 (?:<span data-vertical-keep>)?([^<.]+)/.exec(html)?.[1];

test("untouched copyright: TownHall default theme, City of Riverton civil", () => {
  const layout = sanitizeHeaderFooter(null);
  assert.deepEqual(layout, DEFAULT_HEADER_FOOTER);
  assert.ok(isDefaultHeaderFooter(layout));
  assert.equal(holder(served(PAGE, layout, false)), "TownHall");
  assert.equal(holder(served(PAGE, layout, true)), "City of Riverton");
  // Untouched default injects nothing in the default theme.
  assert.equal(served(PAGE, layout, false), PAGE);
});

test("explicitly saved copyright name wins in both themes", () => {
  const layout = sanitizeHeaderFooter({ companyName: "Acme Cooperative", companyNameExplicit: true });
  assert.equal(holder(served(PAGE, layout, false)), "Acme Cooperative");
  assert.equal(holder(served(PAGE, layout, true)), "Acme Cooperative");
  // Wrapped so the civil client overlay cannot rewrite it either.
  assert.match(served(PAGE, layout, true),
    /Copyright © 2026 <span data-vertical-keep>Acme Cooperative<\/span>/);
  assert.match(read("public/js/vertical-theme.js"), /data-vertical-keep/);
});

test("explicitly saving TownHall itself wins over the civil default", () => {
  const layout = sanitizeHeaderFooter({ companyName: "TownHall", companyNameExplicit: true });
  assert.ok(!isDefaultHeaderFooter(layout));
  assert.equal(holder(served(PAGE, layout, false)), "TownHall");
  assert.equal(holder(served(PAGE, layout, true)), "TownHall");
});

test("legacy stored custom name (pre-flag) counts as explicit", () => {
  const legacy = sanitizeHeaderFooter({ companyName: "Acme Cooperative" });
  assert.equal(legacy.companyNameExplicit, true);
  assert.equal(holder(served(PAGE, legacy, true)), "Acme Cooperative");
  // Legacy stored default / invalid values stay untouched.
  assert.equal(sanitizeHeaderFooter({ companyName: "TownHall" }).companyNameExplicit, false);
  const invalid = sanitizeHeaderFooter({ companyName: "<b>x</b>", companyNameExplicit: true });
  assert.deepEqual(invalid, DEFAULT_HEADER_FOOTER);
});

test("reset (row deleted -> defaults) restores theme defaults", () => {
  const reset = sanitizeHeaderFooter(undefined);
  assert.equal(holder(served(PAGE, reset, false)), "TownHall");
  assert.equal(holder(served(PAGE, reset, true)), "City of Riverton");
});

test("copyright holder on home, subpage and login/legal templates, both themes", () => {
  const explicit = sanitizeHeaderFooter({ companyName: "Acme Cooperative", companyNameExplicit: true });
  const untouched = sanitizeHeaderFooter(null);
  for (const [rel, standalone] of [
    ["templates/index.html", false],
    ["templates/blog.html", false],
    ["templates/login.html", true],
    ["templates/privacy-public.html", true],
    ["templates/terms-of-service-public.html", true],
    ["templates/cookie-policy-public.html", true],
  ] as const) {
    const html = read(rel);
    assert.match(html, /Copyright © 2026 TownHall/, rel);
    assert.equal(holder(served(html, untouched, false, standalone)), "TownHall", rel);
    assert.equal(holder(served(html, untouched, true, standalone)), "City of Riverton", rel);
    assert.equal(holder(served(html, explicit, false, standalone)), "Acme Cooperative", rel);
    assert.equal(holder(served(html, explicit, true, standalone)), "Acme Cooperative", rel);
  }
});

test("admin control is clearly labelled Copyright Name", () => {
  const page = read("templates/admin/header-footer.html");
  assert.match(page, />Copyright Name<span class="tip-wrap">/);
  assert.match(page, /aria-label="About the copyright name"/);
  assert.match(page, /<label for="company-name-input"[^>]*>Copyright name<\/label>/);
  assert.match(page, />Save Copyright Name<\/button>/);
  assert.match(page, /id="company-name-preview"[^>]*>.*Preview:<\/span> Copyright © 2026 TownHall/);
  assert.match(page, /id="company-name-note"/);
  assert.doesNotMatch(page, /Company Name|Company name/);
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /Preview: Copyright © 2026 /);
  assert.match(wiring, /Copyright name saved/);
  assert.match(wiring, /companyNameExplicit/);
  // API/storage field stays companyName for back-compat.
  assert.match(wiring, /\{ companyName: name \}/);
  const api = read("app/api/admin/header-footer/route.ts");
  assert.match(api, /next\.companyNameExplicit = true/);
  assert.match(api, /body\.copyrightName/);
});
