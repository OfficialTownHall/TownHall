import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  applyCivilThemeToHtml,
  civilTitle,
  sanitizeVerticalTheme,
} from "../lib/vertical-theme";

test("vertical theme value is sanitized to default unless civil", () => {
  assert.equal(sanitizeVerticalTheme("civil-government"), "civil-government");
  assert.equal(sanitizeVerticalTheme("default"), "default");
  assert.equal(sanitizeVerticalTheme("anything-else"), "default");
  assert.equal(sanitizeVerticalTheme(null), "default");
  assert.equal(sanitizeVerticalTheme(undefined), "default");
});

test("civil titles name the City of Riverton", () => {
  assert.equal(civilTitle("TownHall Petitions &amp; Voting &mdash; TownHall"), "City of Riverton TownHall Petitions & Voting — TownHall");
  assert.equal(civilTitle("TownHall Blog — News &amp; Updates"), "City of Riverton Blog — News & Updates");
  assert.equal(civilTitle("Board Meetings — TownHall"), "City Council Meetings — City of Riverton TownHall");
  assert.equal(civilTitle("Theme — TownHall Admin"), "Theme — City of Riverton TownHall Admin");
});

const PAGE = `<!DOCTYPE html><html lang="en"><head>
<title>TownHall Petitions &amp; Voting &mdash; TownHall</title>
<meta name="description" content="TownHall is the TownHall member platform.">
<meta property="og:title" content="TownHall Petitions &amp; Voting &mdash; TownHall">
<meta property="og:image" content="images/hero-nextjs.jpg">
<link rel="icon" href="images/favicon.svg" type="image/svg+xml">
</head><body>
<img src="images/app-logo.svg" alt="TownHall">
<img src="images/app-logo-footer.svg" alt="">
<img src="/uploads/logo/custom-logo.png" alt="">
<img src="images/about-logo-cnet.jpg" alt="CNET">
<p>Copyright © 2026 TownHall. All rights reserved.</p>
</body></html>`;

test("civil HTML gets Riverton title/meta/OG and company; logo/favicon untouched", () => {
  const out = applyCivilThemeToHtml(PAGE);
  assert.match(out, /<title>City of Riverton TownHall Petitions &amp; Voting — TownHall<\/title>/);
  assert.match(out, /name="description" content="City of Riverton TownHall:/);
  assert.match(out, /property="og:title" content="City of Riverton TownHall Petitions &amp; Voting — TownHall"/);
  assert.match(out, /property="og:site_name" content="City of Riverton TownHall"/);
  assert.match(out, /property="og:image" content="\/images\/civil\/civil-audience-meeting\.jpg"/);
  assert.match(out, /name="twitter:image" content="\/images\/civil\/civil-audience-meeting\.jpg"/);
  // Promo logo + favicon are permanent in both themes: civil must
  // not swap header/footer logo, a Styles upload, or the favicon.
  assert.match(out, /src="images\/app-logo\.svg"/);
  assert.match(out, /src="images\/app-logo-footer\.svg"/);
  assert.match(out, /src="\/uploads\/logo\/custom-logo\.png"/);
  assert.match(out, /rel="icon" href="images\/favicon\.svg"/);
  assert.doesNotMatch(out, /civil\/logo/);
  assert.match(out, /Copyright © 2026 City of Riverton\./);
  assert.match(out, /data-vertical-theme="civil-government"/);
  // Press logos are not site logos: server pass leaves them alone.
  assert.match(out, /src="images\/about-logo-cnet\.jpg"/);
  assert.doesNotMatch(out, /TownHall member platform/);
});

test("civil copyright overrides a non-explicit custom name only", () => {
  const custom = PAGE.replace("TownHall. All rights", "Acme Cooperative. All rights");
  // Not explicitly saved: civil default wins.
  assert.match(applyCivilThemeToHtml(custom, "Acme Cooperative"),
    /Copyright © 2026 City of Riverton\./);
  // Explicitly saved Copyright Name wins in the civil theme too,
  // whether already applied (wrapped) or still the authored holder.
  assert.match(applyCivilThemeToHtml(custom, "Acme Cooperative", true),
    /Copyright © 2026 Acme Cooperative\./);
  assert.match(applyCivilThemeToHtml(PAGE, "Acme Cooperative", true),
    /Copyright © 2026 <span data-vertical-keep>Acme Cooperative<\/span>\./);
  assert.match(applyCivilThemeToHtml(PAGE, "TownHall", true),
    /Copyright © 2026 <span data-vertical-keep>TownHall<\/span>\./);
});

test("admin Theme page carries both thumbnail selectors", () => {
  const theme = readFileSync(
    path.join(process.cwd(), "templates/admin/theme.html"), "utf8");
  assert.match(theme, /data-vertical-theme-option="default"/);
  assert.match(theme, /data-vertical-theme-option="civil-government"/);
  assert.match(theme, /Current \/ Default/);
  assert.match(theme, /Civil &amp; Local Government/);
  assert.match(theme, /\.\.\/images\/civil\/civil-audience-meeting\.jpg/);
});

test("every admin sidebar has the Forums icon left of its label", () => {
  const dir = path.join(process.cwd(), "templates/admin");
  const pages = readdirSync(dir).filter((f) => f.endsWith(".html"));
  assert.ok(pages.length >= 20);
  for (const page of pages) {
    const html = readFileSync(path.join(dir, page), "utf8");
    assert.match(
      html,
      /<a href="forums\.html"[^>]*><svg[^>]*>.*?<\/svg><span>Forums<\/span><\/a>/s,
      `${page} Forums sidebar icon`,
    );
  }
});

test("every admin sidebar has the Login / Register icon left of its label", () => {
  const dir = path.join(process.cwd(), "templates/admin");
  for (const page of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(path.join(dir, page), "utf8");
    assert.match(
      html,
      /<a href="theme\.html#login-register-section"[^>]*><svg[^>]*>.*?<\/svg><span>Login \/ Register<\/span><\/a>/s,
      `${page} Login / Register sidebar icon`,
    );
    // Admin logo is permanently the promo logo.
    assert.match(html, /src="\.\.\/images\/app-logo\.svg"/, `${page} admin promo logo`);
    assert.doesNotMatch(html, /civil\/logo|uploaded\/logo\.svg|logo-header/, page);
  }
});

test("admin hover state equals active state, permanently original blue", () => {
  for (const rel of ["public/admin/css/admin.css", "public/admin/css/admin-input.css",
                     "public/css/tailwind.css", "public/css/input.css"]) {
    const css = readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.match(css, /#admin-sidebar \{[^}]*background-color: #0d1b2e !important/s, rel);
    assert.match(
      css,
      /#admin-sidebar \.admin-nav-link:hover,\s*#admin-sidebar \.admin-nav-link\[aria-current="page"\],[^{]*\{[^}]*background-color: #2e7cc0 !important;[^}]*color: #ffffff !important/s,
      rel,
    );
  }
});

test("civil primary nav size/padding pinned to the default theme", () => {
  const css = readFileSync(path.join(process.cwd(), "public/css/tailwind.css"), "utf8");
  assert.match(css, /html\[data-vertical-theme="civil-government"\] nav\[aria-label="Main"\] \{\s*font-size: 1\.125rem; line-height: 1\.75rem; gap: 1\.5rem;/);
  assert.match(css, /@media \(min-width: 768px\) \{\s*html\[data-vertical-theme="civil-government"\] nav\[aria-label="Main"\] \{\s*font-size: 1\.25rem; line-height: 1\.75rem; gap: 2\.5rem;/);
  assert.match(css, /nav\[aria-label="Main"\] \.nav-link \{\s*padding-top: 0; padding-bottom: 0\.25rem;/);
  assert.match(css, /nav\[aria-label="Main"\] button \{\s*padding: 0\.75rem 1\.5rem;/);
});

test("Sprints/Backlogs/Releases are icon sub-items under Projects in every admin sidebar", () => {
  const dir = path.join(process.cwd(), "templates/admin");
  for (const page of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(path.join(dir, page), "utf8");
    const projectsAt = html.indexOf('href="projects.html"');
    assert.ok(projectsAt >= 0, page);
    let last = projectsAt;
    for (const [label, anchor] of [["Sprints", "sprints-section"], ["Backlogs", "backlogs-section"], ["Releases", "releases-section"]] as const) {
      const m = new RegExp(`<a href="pms\\.html#${anchor}"[^>]*class="[^"]*admin-nav-subitem[^"]*"[^>]*><svg[^>]*>.*?</svg><span>${label}</span></a>`, "s").exec(html);
      assert.ok(m, `${page} ${label} sub-item with icon`);
      assert.ok(m.index > last, `${page} ${label} under Projects, in order`);
      last = m.index;
    }
    assert.doesNotMatch(html, /PMS: Sprints &amp; Releases<\/span>/, page);
  }
  const pms = readFileSync(path.join(dir, "pms.html"), "utf8");
  for (const id of ["sprints-section", "backlogs-section", "releases-section"])
    assert.match(pms, new RegExp(`id="${id}"`));
  // Default active on the PMS page is Sprints; hash handling in wiring.
  assert.match(pms, /href="pms\.html#sprints-section" aria-current="page"[^>]*bg-brand/);
  const wiring = readFileSync(path.join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /admin-nav-subitem/);
  assert.match(wiring, /hashchange/);
});

test("whole admin portal keeps original blue theme permanently", () => {
  for (const rel of ["public/admin/css/admin.css", "public/admin/css/admin-input.css"]) {
    const css = readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.match(css, /--color-brand: #2e7cc0 !important;/, rel);
    assert.match(css, /--color-brand-dark: #155282 !important;/, rel);
    assert.match(css, /--color-navy: #0d1b2e !important;/, rel);
    assert.match(css, /#admin-sidebar \.admin-nav-subitem \{ padding-left: 2\.75rem; \}/, rel);
  }
  // Route never applies Styles/civil to admin surfaces; overlay refuses admin.
  const route = readFileSync(path.join(process.cwd(), "app/[...slug]/route.ts"), "utf8");
  assert.match(route, /const isAdminSurface = isAdmin \|\| fileName === "admin-login\.html";/);
  assert.match(route, /const civil = verticalTheme === "civil-government" && !isAdminSurface;/);
  assert.match(route, /const styles = !isAdminSurface/);
  const overlay = readFileSync(path.join(process.cwd(), "public/js/vertical-theme.js"), "utf8");
  assert.match(overlay, /isAdminPage/);
  const wiring = readFileSync(path.join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.doesNotMatch(wiring, /#admin-sidebar img/);
});

test("medium widths: primary nav centered and justified, both themes", () => {
  for (const rel of ["public/css/tailwind.css", "public/css/input.css"]) {
    const css = readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.match(css, /@media \(min-width: 1024px\) and \(max-width: 1279\.98px\) \{[\s\S]*?nav\[aria-label="Main"\] \{[\s\S]*?justify-content: space-between;/, rel);
    assert.match(css, /flex: 1 1 100%;[\s\S]*?margin-inline: auto;/, rel);
  }
});

test("profile defaults: generic TownHall cover + faded default photo, uploaded wins, both themes", () => {
  const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
  // All three profile templates are authored with the generic
  // TownHall cover and the faded default profile photo; the server
  // rewrites the cover to the member's saved cover before first
  // paint when one is set (lib/profile-cover.ts, tested in
  // tests/profile-cover.test.ts), so there is no generic-then-saved
  // switch. Hydration still replaces the photo when uploaded.
  for (const page of ["member-profile.html", "member-profile-voting-history.html",
                      "member-profile-experience.html"]) {
    const html = read(`templates/${page}`);
    assert.match(html, /<img id="profile-cover-img" src="images\/cover-default\.svg"/, page);
    assert.match(html, /<img id="profile-main-photo" data-profile-photo src="images\/avatar-default\.svg"/, page);
    assert.match(html, /<script src="js\/complete-profile\.js"><\/script>/, page);
  }
  // Generic cover is a TownHall image; default photo is drawn faded.
  assert.match(read("public/images/cover-default.svg"), />TownHall</);
  assert.match(read("public/images/avatar-default.svg"), /opacity="0\.45"/);
  // Reflection: uploaded cover/photo win, defaults otherwise; the
  // stored defaults never count as uploads (checklist steps stay open).
  const cp = read("public/js/complete-profile.js");
  assert.match(cp, /var coverSrc = state\.cover \|\| "images\/cover-default\.svg";/);
  assert.match(cp, /coverImg\.src !== new URL\(coverSrc, document\.baseURI\)\.href/);
  assert.match(cp, /setPhoto\(img, "images\/avatar-default\.svg"\)/);
  assert.match(cp, /!\/avatar-default\\\.svg\/\.test\(u\.avatar\)/);
  assert.match(cp, /!\/cover-default\\\.svg\/\.test\(u\.coverPhoto\)/);
  assert.match(cp, /!document\.getElementById\("profile-cover-img"\)\) return;/);
  // Civil overlay never themes the defaults or member uploads, and
  // never rewrites the profile cover/photo elements themselves.
  const overlay = read("public/js/vertical-theme.js");
  assert.match(overlay, /cover-default\\\.svg\|avatar-default\\\.svg/);
  assert.match(overlay, /uploads\\\/\(profile\|avatar\)\\\//);
  assert.match(overlay, /el\.id !== "profile-cover-img" && el\.id !== "profile-main-photo"/);
});

test("admin documentation/guide cover recent options and links", () => {
  const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
  for (const rel of ["docs/USER-GUIDE.md", "docs/USER-GUIDE.html",
                     "templates/admin/documentation.html"]) {
    const doc = read(rel).replace(/\s+/g, " ");
    for (const needle of [
      "generic TownHall", "faded default profile photo",
      "Site Theme (Vertical)", "Civil &", "City of Riverton",
      "full-screen overlay", "Login / Register", "1600",
      "Copyright Name", "Audit Log", "Blog Posts Per Page",
      "Comment Moderation", "TinyMCE", "Add Thread",
      "Logo, Theme, Styles, Navigation",
      "Two-factor authentication turned off",
    ]) assert.ok(doc.includes(needle), `${rel} mentions ${needle}`);
  }
  // Every internal anchor in the HTML guides resolves to an id.
  for (const rel of ["docs/USER-GUIDE.html", "templates/admin/documentation.html"]) {
    const doc = read(rel);
    const ids = new Set([...doc.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    for (const m of doc.matchAll(/href="#([^"]+)"/g))
      assert.ok(ids.has(m[1]), `${rel} anchor #${m[1]} resolves`);
  }
});

test("2FA-off notifications are centred at the top", () => {
  const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
  const app = read("public/js/app-wiring.js");
  assert.match(app, /toast\("Two-factor authentication turned off\.", false, "top"\)/);
  assert.match(app, /el\.style\.top = position === "top" \? "24px" : "auto"/);
  const admin = read("public/admin/js/admin.js");
  assert.match(admin, /admin-toasts-top/);
  assert.match(admin, /translateX\(-50%\)/);
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /two_factor_required_for_admins" && !on[\s\S]*?position: "top-center"/);
});

test("each theme's default colour scheme matches its selector card", async () => {
  const { themeDefaultScheme } = await import("../lib/styles");
  assert.deepEqual(themeDefaultScheme("default"),
    { id: "townhall-blue", name: "TownHall Blue", primary: "#2e7cc0", accent: "#f59e0b" });
  assert.deepEqual(themeDefaultScheme("civil-government"),
    { id: "civil-government", name: "Civil & Local Government", primary: "#1b5e43", accent: "#b9975b" });
  assert.equal(themeDefaultScheme(null).id, "townhall-blue");
  assert.equal(themeDefaultScheme("anything").id, "townhall-blue");
  // The Civil scheme is exactly the authored civil palette.
  for (const rel of ["public/css/input.css", "public/css/tailwind.css"]) {
    const css = readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.match(css, /html\[data-vertical-theme="civil-government"\] \{\s*--color-brand: #1b5e43;/, rel);
    assert.match(css, /--color-accent: #b9975b;/, rel);
  }
  // Both selector cards show swatches + scheme name + primary/accent hex.
  const theme = readFileSync(
    path.join(process.cwd(), "templates/admin/theme.html"), "utf8");
  const cards = theme.split(/data-vertical-theme-option="/).slice(1);
  assert.equal(cards.length, 2);
  const [def, civil] = cards;
  for (const [card, name, primary, accent] of [
    [def, "TownHall Blue", "#2e7cc0", "#f59e0b"],
    [civil, "Civil &amp; Local Government", "#1b5e43", "#b9975b"],
  ] as const) {
    assert.match(card, /Default colour scheme/);
    assert.ok(card.includes(`data-scheme-name="${name}"`), name);
    assert.ok(card.includes(`data-scheme-primary="${primary}"`), primary);
    assert.ok(card.includes(`data-scheme-accent="${accent}"`), accent);
    assert.ok(card.includes(`style="background:${primary}"`), `${primary} swatch`);
    assert.ok(card.includes(`style="background:${accent};margin-left:-8px"`), `${accent} swatch`);
    assert.ok(card.includes(`<strong>${name}</strong> · Primary ${primary} · Accent ${accent}`), name);
  }
  assert.match(theme, /switching theme applies that theme's default scheme/);
});

test("theme switch resets Styles colours to the theme default, keeping logo/font", async () => {
  const {
    DEFAULT_STYLES, applyStylesToHtml, coloursApply, coloursResetForThemeSwitch,
    effectiveColours, sanitizeStyles,
  } = await import("../lib/styles");
  const saved = sanitizeStyles({
    preset: "crimson", primary: "#b91c1c", accent: "#f59e0b",
    coloursExplicit: true,
    logoUrl: "/uploads/logo/mine.png", footerLogoUrl: "/uploads/logo/foot.png",
    font: "inter",
  });
  const reset = coloursResetForThemeSwitch(saved);
  // Colours cleared to untouched defaults; logo/font preserved.
  assert.equal(reset.preset, DEFAULT_STYLES.preset);
  assert.equal(reset.primary, "#2e7cc0");
  assert.equal(reset.accent, "#f59e0b");
  assert.equal(reset.coloursExplicit, false);
  assert.equal(reset.logoUrl, "/uploads/logo/mine.png");
  assert.equal(reset.footerLogoUrl, "/uploads/logo/foot.png");
  assert.equal(reset.font, "inter");
  assert.equal(coloursApply(reset), false);
  // Styles effective colours then report the active theme's default.
  assert.deepEqual(effectiveColours(reset, "default"),
    { preset: "townhall-blue", primary: "#2e7cc0", accent: "#f59e0b", explicit: false });
  assert.deepEqual(effectiveColours(reset, "civil-government"),
    { preset: "civil-government", primary: "#1b5e43", accent: "#b9975b", explicit: false });
  // No colour CSS is injected (authored palettes stand), while the
  // uploaded logo and chosen font still apply.
  const page = `<html><head></head><body><img src="images/app-logo.svg">` +
    `<img src="images/app-logo-footer.svg"></body></html>`;
  const out = applyStylesToHtml(page, reset);
  assert.doesNotMatch(out, /--color-brand:/);
  assert.match(out, /src="\/uploads\/logo\/mine\.png"/);
  assert.match(out, /src="\/uploads\/logo\/foot\.png"/);
  assert.match(out, /family=Inter/);
  // The settings endpoint performs the reset server-side, in the
  // same transaction, only on an actual switch.
  const route = readFileSync(
    path.join(process.cwd(), "app/api/admin/settings/route.ts"), "utf8");
  assert.match(route, /prisma\.\$transaction/);
  assert.match(route, /requestedTheme !== previousTheme/);
  assert.match(route, /coloursResetForThemeSwitch\(current\)/);
  assert.match(route, /defaultColourScheme: themeDefaultScheme\(requestedTheme\)/);
  // Styles note explains the switch behaviour with both hex pairs.
  const wiring = readFileSync(
    path.join(process.cwd(), "public/js/admin-wiring.js"), "utf8");
  assert.match(wiring, /Switching theme \(Template > Theme\) applies that theme's default colour scheme/);
  assert.match(wiring, /Primary #1b5e43 · Accent #b9975b/);
  assert.match(wiring, /Primary #2e7cc0 · Accent #f59e0b/);
});
