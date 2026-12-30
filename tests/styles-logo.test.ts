import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import {
  DEFAULT_FOOTER_LOGO_URL,
  DEFAULT_LOGO_URL,
  DEFAULT_STYLES,
  applyStylesToHtml,
  isDefaultStyles,
  sanitizeStyles,
} from "../lib/styles";

const md5 = (rel: string) =>
  createHash("md5").update(readFileSync(path.join(process.cwd(), rel))).digest("hex");

test("default logos are the promotional townhall.software logos", () => {
  assert.equal(DEFAULT_LOGO_URL, "/images/app-logo.svg");
  assert.equal(DEFAULT_FOOTER_LOGO_URL, "/images/app-logo-footer.svg");
  assert.equal(DEFAULT_STYLES.logoUrl, "/images/app-logo.svg");
  assert.equal(DEFAULT_STYLES.footerLogoUrl, "/images/app-logo-footer.svg");
  // Byte-identical to the promo site assets (logo3.svg / footer variant).
  assert.equal(md5("public/images/app-logo.svg"), "98d8acba10fa224214b7c3ec1adddf35");
  assert.equal(md5("public/images/app-logo-footer.svg"), "8c67c7b6ee503c1c1c39da2b2aee51d5");
  assert.equal(md5("public/images/favicon.svg"), "98d8acba10fa224214b7c3ec1adddf35");
  // Dedicated admin-panel logo: same townhall.software promo logo.
  assert.equal(md5("public/images/admin-logo.svg"), "98d8acba10fa224214b7c3ec1adddf35");
  // Legacy JPG fallbacks are TownHall renders, not WebHosting.coop
  // artwork (2026-12-30 default-theme logo integration).
  assert.equal(md5("public/images/logo-header.jpg"), "28e2550971175ba57a6097310df1b483");
  assert.equal(md5("public/images/logo-footer.jpg"), "057e8c17636391c5a58a7c8f0ff66aa2");
  assert.ok(isDefaultStyles(DEFAULT_STYLES));
  assert.ok(isDefaultStyles(sanitizeStyles(null)));
  assert.ok(isDefaultStyles(sanitizeStyles({ logoUrl: null, footerLogoUrl: null })));
  // Pre-promo stored defaults resolve to the promo logo.
  const old = sanitizeStyles({ logoUrl: "/images/logo-header.jpg", footerLogoUrl: "/images/civil/logo-footer.svg" });
  assert.equal(old.logoUrl, DEFAULT_LOGO_URL);
  assert.equal(old.footerLogoUrl, DEFAULT_FOOTER_LOGO_URL);
});

test("Styles upload overrides public header/footer; default stays promo", () => {
  const page = `<img src="images/app-logo.svg"><img src="images/app-logo-footer.svg">`;
  assert.equal(applyStylesToHtml(page, DEFAULT_STYLES), page);
  const custom = sanitizeStyles({ logoUrl: "/uploads/logo/mine.png" });
  assert.match(applyStylesToHtml(page, custom), /src="\/uploads\/logo\/mine\.png"/);
  assert.equal((applyStylesToHtml(page, custom).match(/mine\.png/g) ?? []).length, 2);
  const customFooter = sanitizeStyles({ footerLogoUrl: "/uploads/logo/foot.png" });
  const out = applyStylesToHtml(page, customFooter);
  assert.match(out, /src="images\/app-logo\.svg"/);
  assert.match(out, /src="\/uploads\/logo\/foot\.png"/);
});

test("every template header/footer/auth logo is the promo logo", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  for (const file of walk(path.join(process.cwd(), "templates")).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(file, "utf8");
    assert.doesNotMatch(html, /uploaded\/logo\.svg|Header-Footer\/logo-footer|logo-header\.jpg|civil\/logo/, file);
  }
  for (const page of ["index.html", "login.html", "register.html", "forgot-password.html"]) {
    const html = readFileSync(path.join(process.cwd(), "templates", page), "utf8");
    assert.match(html, /src="images\/app-logo\.svg"/, page);
  }
});

test("seed and migration 18 point the database at the promo logos", () => {
  const seed = readFileSync(path.join(process.cwd(), "prisma/seed.ts"), "utf8");
  assert.match(seed, /logoUrl: "\/images\/app-logo\.svg"/);
  assert.match(seed, /footerLogoUrl: "\/images\/app-logo-footer\.svg"/);
  const mig = readFileSync(
    path.join(process.cwd(), "prisma/migrations/18_promo_logo_default/migration.sql"), "utf8");
  assert.match(mig, /'\$\.logoUrl', '\/images\/app-logo\.svg'/);
  assert.match(mig, /'\$\.footerLogoUrl', '\/images\/app-logo-footer\.svg'/);
  // Custom uploads are scoped out of the rewrite.
  assert.doesNotMatch(mig, /uploads\/logo\/%|LIKE '\/uploads/);
});

test("admin logo is promo in server-rendered markup (first paint, no JS swap)", () => {
  const dir = path.join(process.cwd(), "templates/admin");
  for (const page of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(path.join(dir, page), "utf8");
    assert.match(html, /<link rel="preload" as="image" href="\.\.\/images\/admin-logo\.svg\?v=20261226d" \/>/, page);
    assert.match(html, /<img src="\.\.\/images\/admin-logo\.svg\?v=20261226d" alt="TownHall logo"/, page);
  }
  const login = readFileSync(path.join(process.cwd(), "templates/admin-login.html"), "utf8");
  assert.match(login, /<link rel="preload" as="image" href="images\/admin-logo\.svg\?v=20261226d" \/>/);
  assert.match(login, /<img src="images\/admin-logo\.svg\?v=20261226d" alt="TownHall"/);
});

test("colour scheme: explicit choice overrides the theme default, untouched defaults inject nothing", async () => {
  const { coloursApply, styleCss, stylePalette, STYLE_PRESETS } =
    await import("../lib/styles");
  const page = `<html><head><link rel="stylesheet" href="css/tailwind.css"></head>` +
    `<body><div class="bg-brand"></div><div class="bg-[#155282]"></div></body></html>`;

  // Untouched defaults: no injection, each vertical theme keeps its palette.
  assert.equal(applyStylesToHtml(page, DEFAULT_STYLES), page);
  assert.equal(coloursApply(DEFAULT_STYLES), false);

  // Explicit TownHall Blue (same values) still injects, so it can
  // override the Civil theme's green palette; flag survives sanitize
  // (i.e. a database round-trip) and is not "default".
  const explicitBlue = sanitizeStyles({ ...DEFAULT_STYLES, coloursExplicit: true });
  assert.equal(explicitBlue.coloursExplicit, true);
  assert.equal(isDefaultStyles(explicitBlue), false);
  assert.equal(coloursApply(explicitBlue), true);
  assert.match(applyStylesToHtml(page, explicitBlue),
    /<style id="th-styles">[\s\S]*--color-brand:#2e7cc0 !important/);

  // Every preset (incl. Civil) + custom colours inject their palette
  // with specificity that beats the Civil html[data-vertical-theme]
  // rules in the compiled stylesheet.
  for (const preset of STYLE_PRESETS) {
    const s = sanitizeStyles({
      preset: preset.id, primary: preset.primary, accent: preset.accent,
      coloursExplicit: true,
    });
    assert.equal(s.preset, preset.id, preset.id);
    const css = styleCss(s);
    assert.match(css, new RegExp(`:root:root\\{--color-brand:${preset.primary} !important`), preset.id);
    assert.match(css, new RegExp(`--color-accent:${preset.accent} !important`), preset.id);
    assert.match(css, /:root:root \[class~="bg-\[#155282\]"\]\{background-color:#[0-9a-f]{6} !important\}/, preset.id);
    assert.match(applyStylesToHtml(page, s), /id="th-styles"/, preset.id);
  }
  const custom = sanitizeStyles({ primary: "#123abc", accent: "#fed321", coloursExplicit: true });
  assert.equal(custom.preset, "custom");
  assert.equal(stylePalette(custom).brand, "#123abc");
  assert.match(styleCss(custom), /--color-brand:#123abc !important/);
  assert.match(styleCss(custom), /--color-accent:#fed321 !important/);

  // Reset (DELETE saves DEFAULT_STYLES) clears the explicit flag.
  assert.equal(sanitizeStyles({ ...DEFAULT_STYLES }).coloursExplicit, false);
});
