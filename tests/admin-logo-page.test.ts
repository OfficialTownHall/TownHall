import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const read = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

const LOGO_IDS = [
  "style-logo-preview", "style-logo-file", "style-logo-status",
  "style-logo-upload-btn", "style-logo-remove-btn",
  "style-footer-logo-preview", "style-footer-logo-file",
  "style-footer-logo-status", "style-footer-logo-upload-btn",
  "style-footer-logo-remove-btn",
];
const LOGO_ACTIONS = [
  "style-logo-upload", "style-logo-remove",
  "style-footer-logo-upload", "style-footer-logo-remove",
];

test("Template > Logo page owns the primary + footer logo uploaders", () => {
  const logo = read("templates/admin/logo.html");
  assert.match(logo, /<title>Logo — TownHall Admin<\/title>/);
  assert.match(logo, /id="logo-section"/);
  assert.match(logo, />Primary Logo</);
  assert.match(logo, />Footer Logo</);
  for (const id of LOGO_IDS) assert.match(logo, new RegExp(`id="${id}"`), id);
  for (const action of LOGO_ACTIONS) {
    assert.match(logo, new RegExp(`data-action="${action}"`), action);
  }
  // Inline status line for upload/remove feedback.
  assert.match(logo, /id="style-status-msg"/);
  // Admin sidebar logo stays the permanent promo logo.
  assert.match(logo, /<img src="\.\.\/images\/admin-logo\.svg\?v=20261226d" alt="TownHall logo"/);
});

test("Settings > Styles no longer carries the logo uploaders", () => {
  const settings = read("templates/admin/settings.html");
  assert.doesNotMatch(settings, /style-logo|style-footer-logo/);
  assert.match(settings, /id="styles-section"/);
  assert.match(settings, />Colour Scheme</);
  assert.match(settings, /id="style-fonts"/);
});

test("every admin sidebar TEMPLATE order is Logo, Theme, Styles, Navigation, Header & Footer, Login / Register", () => {
  const dir = path.join(process.cwd(), "templates/admin");
  const pages = readdirSync(dir).filter((f) => f.endsWith(".html"));
  assert.ok(pages.includes("logo.html"));
  for (const page of pages) {
    const html = readFileSync(path.join(dir, page), "utf8");
    const block = html.match(/>Template<\/p>([\s\S]*?)>Support<\/p>/);
    assert.ok(block, `${page}: TEMPLATE block`);
    const links = [...block[1].matchAll(/<a href="([^"]+)"([^>]*)>[\s\S]*?<span>([^<]+)<\/span>/g)]
      .map((m) => ({ href: m[1], attrs: m[2], label: m[3] }));
    assert.deepEqual(
      links.map((l) => [l.label, l.href]),
      [
        ["Logo", "logo.html"],
        ["Theme", "theme.html"],
        ["Styles", "settings.html#styles-section"],
        ["Navigation", "navigation.html"],
        ["Header &amp; Footer", "header-footer.html"],
        ["Login / Register", "theme.html#login-register-section"],
        ["All Templates", "templates.html"],
        ["Upload Template", "templates.html#upload"],
        ["Purchase Templates", "https://marketplace.townhall.software"],
        ["All Plugins", "plugins.html"],
        ["Installed Plugins", "plugins.html#installed"],
        ["Upload Plugin", "plugins.html#upload"],
        ["Purchase Plugins", "https://marketplace.townhall.software"],
      ],
      page,
    );
    // Exactly the page's own TEMPLATE link (if any) is current.
    const current = links.filter((l) => l.attrs.includes('aria-current="page"'));
    const own = links.filter((l) => l.href === page);
    assert.deepEqual(current.map((l) => l.label), own.map((l) => l.label), page);
    for (const l of current) assert.match(l.attrs, /bg-brand/, page);
  }
});

test("admin wiring loads logo settings on logo.html and routes its actions", () => {
  const wiring = read("public/js/admin-wiring.js");
  assert.match(wiring, /"logo\.html": loadStyles/);
  assert.match(wiring, /getElementById\("logo-section"\)/);
  for (const action of LOGO_ACTIONS) {
    assert.match(
      wiring,
      new RegExp(`page === "logo\\.html" && action === "${action}"`),
      action,
    );
  }
  // Same endpoints as before the move.
  assert.match(wiring, /\/api\/admin\/styles\/logo/);
  assert.match(wiring, /api\("GET", bp\("\/api\/admin\/styles"\)\)/);
});
