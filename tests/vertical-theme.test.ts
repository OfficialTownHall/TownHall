import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  applyCivilThemeToHtml,
  applyNonProfitThemeToHtml,
  applyVerticalThemeToHtml,
  civilTitle,
  nonProfitTitle,
  sanitizeVerticalTheme,
  verticalThemeTitle,
  VERTICAL_THEMES,
  VERTICAL_THEME_BRANDING,
} from "../lib/vertical-theme";

test("vertical theme value is sanitized to default unless a known theme", () => {
  assert.equal(sanitizeVerticalTheme("civil-government"), "civil-government");
  assert.equal(sanitizeVerticalTheme("non-profit"), "non-profit");
  for (const theme of ["credit-unions", "homeowners-associations",
      "healthcare", "education", "technology", "trade-associations"]) {
    assert.equal(sanitizeVerticalTheme(theme), theme);
  }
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

/* slug, label, org, primary, accent, dark, deep, light, pale */
const NEW_THEMES = [
  ["credit-unions", "Credit Unions", "Harbor Federal Credit Union", "#114a73", "#b57e10", "#0d3a5c", "#082a44", "#7fb3d5", "#eaf3fa"],
  ["homeowners-associations", "Home Owners Associations", "Maple Grove Homeowners Association", "#5c7a3f", "#c96f3b", "#476030", "#2e4020", "#a8bf8d", "#f1f5ea"],
  ["healthcare", "Healthcare", "Willow Creek Health Alliance", "#0f7a94", "#e4572e", "#0c6178", "#083f47", "#8fd0d8", "#eaf7f8"],
  ["education", "Education", "Riverbend School District", "#2f4da1", "#f2b705", "#26407f", "#1e3266", "#9db4e8", "#eef2fc"],
  ["technology", "Technology", "Northstar Technology Collective", "#5b5bd6", "#22b8cf", "#4646ad", "#2b2b70", "#a5a5ec", "#f0f0fc"],
  ["trade-associations", "Trade Associations", "United Builders Trade Association", "#8a3b2e", "#d6b25e", "#6e2e24", "#47201a", "#d8a08f", "#faf0ec"],
] as const;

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

test("non-profit titles name the Bright Futures Foundation", () => {
  assert.equal(nonProfitTitle("TownHall Petitions &amp; Voting &mdash; TownHall"), "Bright Futures Foundation TownHall Petitions & Voting — TownHall");
  assert.equal(nonProfitTitle("TownHall Blog — News &amp; Updates"), "Bright Futures Foundation Blog — News & Updates");
  assert.equal(nonProfitTitle("Board Meetings — TownHall"), "Board & Volunteer Meetings — Bright Futures Foundation TownHall");
});

test("non-profit HTML gets Bright Futures title/meta/OG and company; logo/favicon untouched", () => {
  const out = applyNonProfitThemeToHtml(PAGE);
  assert.match(out, /<title>Bright Futures Foundation TownHall Petitions &amp; Voting — TownHall<\/title>/);
  assert.match(out, /name="description" content="Bright Futures Foundation TownHall:/);
  assert.match(out, /property="og:site_name" content="Bright Futures Foundation TownHall"/);
  assert.match(out, /property="og:image" content="\/images\/nonprofit\/nonprofit-volunteers\.jpg"/);
  assert.match(out, /name="twitter:image" content="\/images\/nonprofit\/nonprofit-volunteers\.jpg"/);
  assert.match(out, /src="images\/app-logo\.svg"/);
  assert.match(out, /rel="icon" href="images\/favicon\.svg"/);
  assert.match(out, /Copyright © 2026 Bright Futures Foundation\./);
  assert.match(out, /data-vertical-theme="non-profit"/);
  assert.doesNotMatch(out, /TownHall member platform/);
});

test("non-profit copyright overrides a non-explicit custom name only", () => {
  const custom = PAGE.replace("TownHall. All rights", "Acme Cooperative. All rights");
  assert.match(applyNonProfitThemeToHtml(custom, "Acme Cooperative"),
    /Copyright © 2026 Bright Futures Foundation\./);
  assert.match(applyNonProfitThemeToHtml(custom, "Acme Cooperative", true),
    /Copyright © 2026 Acme Cooperative\./);
  assert.match(applyNonProfitThemeToHtml(PAGE, "Acme Cooperative", true),
    /Copyright © 2026 <span data-vertical-keep>Acme Cooperative<\/span>\./);
});

test("admin Theme page carries all nine thumbnail selectors, same size", () => {
  const theme = readFileSync(
    path.join(process.cwd(), "templates/admin/theme.html"), "utf8");
  for (const option of VERTICAL_THEMES) {
    assert.match(theme, new RegExp(`data-vertical-theme-option="${option}"`), option);
  }
  assert.match(theme, /Current \/ Default/);
  // WebHosting Cooperative (Current / Default) card carries the
  // TownHall logo (Brian 2026-12-26), via the permanent admin logo
  // asset, sized as a logo not a card thumbnail.
  assert.match(theme, /WebHosting Cooperative/);
  assert.match(theme, /data-webhosting-cooperative-logo/);
  assert.match(theme, /\.\.\/images\/admin-logo\.svg\?v=20261226d" alt="TownHall logo — WebHosting Cooperative theme"/);
  assert.match(theme, /img\[data-webhosting-cooperative-logo\]\{width:auto;height:2\.5rem/);
  assert.match(theme, /Civil &amp; Local Government/);
  assert.match(theme, /Non-Profit/);
  assert.match(theme, /Bright Futures Foundation/);
  assert.match(theme, /\.\.\/images\/civil\/civil-audience-meeting\.jpg/);
  assert.match(theme, /\.\.\/images\/nonprofit\/nonprofit-volunteers\.jpg/);
  for (const [slug, label, org] of NEW_THEMES) {
    assert.ok(theme.includes(label), label);
    assert.ok(theme.includes(org), org);
    // Technology card thumbnail is the servers image (Brian, 2026-12-20).
    const thumb = slug === "technology"
      ? "../images/technology/technology-servers.jpg"
      : `../images/${slug}/${slug}-meeting.jpg`;
    assert.ok(theme.includes(thumb), slug);
  }
  // Rows of three on desktop (nine themes = three rows), fewer on
  // smaller screens: one per row on phones, two from 640px up.
  assert.equal(
    (theme.match(/data-vertical-theme-option=/g) || []).length, 9);
  assert.match(theme, /class="vertical-theme-grid mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"/);
  assert.match(theme, /#vertical-theme-section \.vertical-theme-grid\{display:grid;grid-template-columns:minmax\(0,1fr\);gap:1rem;align-items:stretch\}/);
  assert.match(theme, /@media \(min-width:640px\)\{#vertical-theme-section \.vertical-theme-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}\}/);
  assert.match(theme, /@media \(min-width:1024px\)\{#vertical-theme-section \.vertical-theme-grid\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\}/);
  // Same size/height, content fit: fixed-height thumbnails, cards
  // flex to equal height, scheme row pinned to the card bottom.
  assert.match(theme, /#vertical-theme-section \.vertical-theme-card\{display:flex;flex-direction:column;width:100%;height:100%;/);
  assert.match(theme, /#vertical-theme-section \.vertical-theme-card img\{display:block;width:100%;height:10rem;flex:none;object-fit:cover;object-position:center\}/);
  assert.match(theme, /#vertical-theme-section \.theme-default-scheme\{margin-top:auto;padding-top:\.75rem\}/);
  // Original/Default card: landscape thumbnail (no empty dark space
  // at the top of the portrait hero image), same 16:9 as the rest.
  assert.match(theme, /\.\.\/images\/default-theme-thumbnail\.jpg/);
  const thumb = readFileSync(
    path.join(process.cwd(), "public/images/default-theme-thumbnail.jpg"));
  assert.equal(thumb[0], 0xff); assert.equal(thumb[1], 0xd8);
  assert.ok(thumb.length > 10000);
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
    assert.match(html, /src="\.\.\/images\/admin-logo\.svg\?v=20261226d"/, `${page} admin promo logo`);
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
  assert.match(route, /const themed = verticalTheme !== "default" && !isAdminSurface;/);
  assert.match(route, /applyVerticalThemeToHtml\(\s*html, verticalTheme,/);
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
  assert.deepEqual(themeDefaultScheme("non-profit"),
    { id: "non-profit", name: "Non-Profit", primary: "#665c99", accent: "#8fbc6b" });
  for (const [slug, label, , primary, accent] of NEW_THEMES) {
    assert.deepEqual(themeDefaultScheme(slug),
      { id: slug, name: label, primary, accent }, slug);
  }
  // No two themes share a colour scheme (primary+accent pair), and
  // no scheme colour is pink.
  const schemes = ["default", "civil-government", "non-profit",
    ...NEW_THEMES.map(([slug]) => slug)]
    .map((t) => themeDefaultScheme(t));
  assert.equal(new Set(schemes.map((x) => `${x.primary}/${x.accent}`)).size,
    schemes.length);
  assert.equal(new Set(schemes.map((x) => x.primary)).size, schemes.length);
  for (const scheme of schemes) {
    for (const hex of [scheme.primary, scheme.accent]) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      let hue = 0;
      if (max !== min) {
        hue = max === r ? (60 * (g - b)) / (max - min)
          : max === g ? 120 + (60 * (b - r)) / (max - min)
          : 240 + (60 * (r - g)) / (max - min);
        if (hue < 0) hue += 360;
      }
      assert.ok(!(hue >= 290 && hue <= 355 && max - min > 0.15),
        `${hex} is not pink (hue ${Math.round(hue)})`);
    }
  }
  assert.equal(themeDefaultScheme(null).id, "townhall-blue");
  assert.equal(themeDefaultScheme("anything").id, "townhall-blue");
  // The Civil scheme is exactly the authored civil palette.
  for (const rel of ["public/css/input.css", "public/css/tailwind.css"]) {
    const css = readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.match(css, /html\[data-vertical-theme="civil-government"\] \{\s*--color-brand: #1b5e43;/, rel);
    assert.match(css, /--color-accent: #b9975b;/, rel);
    // The Non-Profit scheme is exactly the authored muted violet/amber palette.
    assert.match(css, /html\[data-vertical-theme="non-profit"\] \{\s*--color-brand: #665c99;/, rel);
    assert.match(css, /--color-brand-darker: #322a52;/, rel);
    assert.match(css, /--color-accent: #8fbc6b;/, rel);
    // Each new theme's full palette (primary/accent/dark/deep/light/pale).
    for (const [slug, , , primary, accent, dark, deep, light, pale] of NEW_THEMES) {
      const block = new RegExp(
        `html\\[data-vertical-theme="${slug}"\\] \\{\\s*` +
        `--color-brand: ${primary};\\s*--color-brand-dark: ${dark};\\s*` +
        `--color-brand-darker: ${deep};\\s*--color-brand-light: ${light};\\s*` +
        `--color-navy: ${deep};\\s*--color-accent: ${accent};\\s*` +
        `--color-button-hover: ${dark};\\s*--color-subnav: ${pale};`);
      assert.match(css, block, `${rel} ${slug} palette`);
      assert.ok(css.includes(
        `url("../images/${slug}/${slug}-meeting.jpg")`), `${rel} ${slug} hero`);
      assert.ok(css.includes(
        `var(--${slug}-subheader-image, url("../images/${slug}/${slug}-community.jpg"))`),
        `${rel} ${slug} subheader`);
    }
  }
  // All nine selector cards show swatches + scheme name + hex.
  const theme = readFileSync(
    path.join(process.cwd(), "templates/admin/theme.html"), "utf8");
  const cards = theme.split(/data-vertical-theme-option="/).slice(1);
  assert.equal(cards.length, 9);
  const [def, civil, nonprofit, ...rest] = cards;
  for (const [card, name, primary, accent] of [
    [def, "TownHall Blue", "#2e7cc0", "#f59e0b"],
    [civil, "Civil &amp; Local Government", "#1b5e43", "#b9975b"],
    [nonprofit, "Non-Profit", "#665c99", "#8fbc6b"],
    ...NEW_THEMES.map(([, label, , primary, accent], i) =>
      [rest[i], label, primary, accent] as const),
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
  assert.deepEqual(effectiveColours(reset, "non-profit"),
    { preset: "non-profit", primary: "#665c99", accent: "#8fbc6b", explicit: false });
  for (const [slug, , , primary, accent] of NEW_THEMES) {
    assert.deepEqual(effectiveColours(reset, slug),
      { preset: slug, primary, accent, explicit: false }, slug);
  }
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
  assert.match(wiring, /Primary #665c99 · Accent #8fbc6b/);
  assert.match(wiring, /Primary #2e7cc0 · Accent #f59e0b/);
  for (const [, , , primary, accent] of NEW_THEMES) {
    assert.ok(wiring.includes(`Primary ${primary} · Accent ${accent}`), primary);
  }
});

test("non-profit overlay, settings validation and images are wired", () => {
  const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
  const overlay = read("public/js/vertical-theme.js");
  assert.match(overlay, /var NONPROFIT = "non-profit";/);
  assert.match(overlay, /images\/nonprofit\/nonprofit-volunteers\.jpg/);
  assert.match(overlay, /after-school tutoring/);
  assert.match(overlay, /food pantry/);
  assert.match(overlay, /volunteer mentor/);
  assert.match(overlay, /Bright Futures Foundation/);
  // Settings endpoint accepts every vertical theme (colour reset
  // on switch is theme-agnostic, covered above).
  const settings = read("app/api/admin/settings/route.ts");
  assert.match(settings, /VERTICAL_THEMES as readonly string\[\]\)\.includes\(v\)/);
  // Every non-profit image the overlay/CSS/OG reference exists.
  for (const img of ["nonprofit-volunteers.jpg", "nonprofit-community.jpg",
      "nonprofit-food-pantry.jpg", "nonprofit-mentoring.jpg",
      "nonprofit-supporters.jpg", "nonprofit-impact.jpg",
      "nonprofit-programs.jpg"]) {
    const bytes = readFileSync(
      path.join(process.cwd(), "public/images/nonprofit", img));
    assert.equal(bytes[0], 0xff, img);
    assert.equal(bytes[1], 0xd8, img);
    assert.ok(bytes.length > 10000, img);
  }
});

test("each new theme: server branding, overlay demo content and images", () => {
  const read = (rel: string) =>
    readFileSync(path.join(process.cwd(), rel), "utf8");
  const overlay = read("public/js/vertical-theme.js");
  const settingsHtml = read("templates/admin/settings.html");
  // Seeded petitions stay 0 votes / INCOMPLETE in every theme: the
  // overlay re-presents them, seed data is not duplicated per theme.
  const seed = read("prisma/seed.ts");
  const petitionVotes = [...seed.matchAll(/status: "ACTIVE", featured: (?:true|false), createdAt: "[^"]+", votes: (\d+)/g)];
  assert.ok(petitionVotes.length >= 15);
  assert.ok(petitionVotes.every((m) => m[1] === "0"));
  const keywords: Record<string, string[]> = {
    "credit-unions": ["Harbor Federal Credit Union", "auto and home loans", "financial education", "member savings dashboard"],
    "homeowners-associations": ["Maple Grove Homeowners Association", "clubhouse and pool", "architectural reviews", "homeowners"],
    healthcare: ["Willow Creek Health Alliance", "primary care", "telehealth", "patients"],
    education: ["Riverbend School District", "school board", "after-school", "families"],
    technology: ["Northstar Technology Collective", "open-source", "hack space", "guild"],
    "trade-associations": ["United Builders Trade Association", "apprenticeship", "safety training", "member companies"],
  };
  for (const [slug, label, org, primary, accent] of NEW_THEMES) {
    const theme = slug as keyof typeof VERTICAL_THEME_BRANDING;
    assert.equal(VERTICAL_THEME_BRANDING[theme].companyName, org, slug);
    assert.equal(VERTICAL_THEME_BRANDING[theme].label, label, slug);
    // Title / meta / OG / copyright / data attribute; logo untouched.
    const out = applyVerticalThemeToHtml(PAGE, theme);
    assert.ok(out.includes(`<title>${org} TownHall Petitions &amp; Voting — TownHall</title>`), slug);
    assert.ok(out.includes(`property="og:site_name" content="${org} TownHall"`), slug);
    assert.ok(out.includes(
      `property="og:image" content="/images/${slug}/${slug}-meeting.jpg"`), slug);
    assert.ok(out.includes(`Copyright © 2026 ${org}.`), slug);
    assert.ok(out.includes(`data-vertical-theme="${slug}"`), slug);
    assert.match(out, /src="images\/app-logo\.svg"/, slug);
    assert.doesNotMatch(out, /TownHall member platform/, slug);
    // Explicit Copyright Name still wins; blog/meeting titles themed.
    assert.ok(applyVerticalThemeToHtml(PAGE, theme, "Acme Cooperative", true)
      .includes("Copyright © 2026 <span data-vertical-keep>Acme Cooperative</span>."), slug);
    assert.ok(verticalThemeTitle(theme, "TownHall Blog — News").startsWith(`${org} Blog`), slug);
    assert.ok(!verticalThemeTitle(theme, "Board Meetings — TownHall")
      .startsWith("Board Meetings"), slug);
    // Overlay carries the vertical's demo content + imagery paths.
    for (const word of keywords[slug]) {
      assert.ok(overlay.toLowerCase().includes(word.toLowerCase()),
        `${slug} overlay mentions ${word}`);
    }
    assert.ok(overlay.includes(`"${slug}"`), slug);
    // Styles preset button for the theme's scheme.
    assert.ok(settingsHtml.includes(`data-style-preset="${slug}"`), slug);
    assert.ok(settingsHtml.includes(`${primary} · ${accent}`), slug);
    // Seven tinted images, real JPEGs.
    for (const role of ["meeting", "ballot", "community", "meetings",
        "members", "impact", "projects"]) {
      const bytes = readFileSync(path.join(
        process.cwd(), `public/images/${slug}/${slug}-${role}.jpg`));
      assert.equal(bytes[0], 0xff, `${slug}-${role}`);
      assert.equal(bytes[1], 0xd8, `${slug}-${role}`);
      assert.ok(bytes.length > 10000, `${slug}-${role}`);
    }
  }
  // Overlay accepts every theme id and refuses admin pages.
  assert.match(overlay, /var THEME_IDS = \["default", CIVIL, NONPROFIT, "credit-unions",/);
  assert.match(overlay, /isAdminPage/);
});
