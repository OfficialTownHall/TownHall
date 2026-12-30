/** Graphical installer + shared install-settings tests.
 *  Run: npx tsx --test tests/installer.test.ts
 *  Covers validation, .env building, default SiteSettings on a
 *  no-demo-data install, upgrade mode never resetting the admin
 *  password, seeded demo-profile clearing, and Zoom storage. The
 *  Prisma client is faked in memory; no database is touched. */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let server: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let apply: any;

before(async () => {
  server = await import("../installer/server.mjs");
  apply = await import("../scripts/apply-install-settings.mjs");
});

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

function validPayload() {
  return {
    database: { host: "127.0.0.1", port: 3306, name: "townhall", user: "townhall", password: "db-pass" },
    site: {
      siteName: "TownHall", companyName: "Example Cooperative",
      domain: "example.org", basePath: "", port: 3000,
      adminName: "Jane Admin", adminEmail: "jane@example.org",
      adminPassword: "admin-password", memberPassword: "",
      notificationFromEmail: "notifications@example.org",
      notificationFromName: "Example TownHall",
    },
    logo: { mode: "townhall", dataUrl: "" },
    layout: { header: "logo-left", footer: "standard" },
    options: {
      seed: false, demoDataAnswered: true, build: true,
      zoomAccountId: "", zoomClientId: "", zoomClientSecret: "",
    },
  };
}

test("nodeVersionOk: >=18.18 excluding 19.0-19.7", () => {
  for (const v of ["18.18.0", "18.20.1", "19.8.0", "20.11.0", "22.0.0", "v20.0.0"])
    assert.equal(server.nodeVersionOk(v), true, v);
  for (const v of ["16.20.0", "18.17.1", "19.0.0", "19.7.0", "", "banana"])
    assert.equal(server.nodeVersionOk(v), false, v);
});

test("domainOk: blank allowed, hyphen/dot label rules enforced", () => {
  for (const d of ["", "example.org", "townhall.example.co.uk", "a-b.example.org"])
    assert.equal(server.domainOk(d), true, d);
  for (const d of ["-example.org", "example-.org", ".example.org", "example.org.",
    "example..org", "example", "example.123", "exa mple.org", "example_org.com"])
    assert.equal(server.domainOk(d), false, d);
});

test("validate: company name, notification From, Zoom all-or-none + caps", () => {
  assert.equal(server.validate(validPayload()), "");

  const longCompany = validPayload();
  longCompany.site.companyName = "x".repeat(81);
  assert.match(server.validate(longCompany), /80 characters/);

  const markupCompany = validPayload();
  markupCompany.site.companyName = "Evil <Co>";
  assert.match(server.validate(markupCompany), /no < or >/);

  const badDomain = validPayload();
  badDomain.site.domain = "-bad-.example.org";
  assert.match(server.validate(badDomain), /valid domain/);

  const badFrom = validPayload();
  badFrom.site.notificationFromEmail = "not-an-email";
  assert.match(server.validate(badFrom), /notification From email/i);

  const badFromName = validPayload();
  badFromName.site.notificationFromName = 'Bad "Name"';
  assert.match(server.validate(badFromName), /notification From name/i);

  const partialZoom = validPayload();
  partialZoom.options.zoomAccountId = "acct";
  assert.match(server.validate(partialZoom), /all three/);

  const longZoom = validPayload();
  longZoom.options.zoomAccountId = "a".repeat(129);
  longZoom.options.zoomClientId = "client";
  longZoom.options.zoomClientSecret = "secret";
  assert.match(server.validate(longZoom), /128 characters/);

  const longSecret = validPayload();
  longSecret.options.zoomAccountId = "acct";
  longSecret.options.zoomClientId = "client";
  longSecret.options.zoomClientSecret = "s".repeat(513);
  assert.match(server.validate(longSecret), /512 characters/);

  // Build opt-out is accepted from old clients but ignored: the
  // server always builds (asserted in the source checks below).
  const noBuild = validPayload();
  noBuild.options.build = false;
  assert.equal(server.validate(noBuild), "");
});

test("buildEnvLines: NODE_ENV, APP_URL with domain+basePath, separate keys", () => {
  const site = { ...validPayload().site, domain: "example.org", basePath: "/townhall/demo" };
  const lines = server.buildEnvLines({
    dbUrl: "mysql://u:p@127.0.0.1:3306/townhall", site,
    memberPassword: "member-password", zoomKey: "zoom-key-value", totpKey: "totp-key-value",
  });
  assert.ok(lines.includes("NODE_ENV=production"));
  assert.ok(lines.includes('APP_URL="https://example.org/townhall/demo"'));
  assert.ok(lines.some((l: string) => l.startsWith('ZOOM_CONFIG_ENCRYPTION_KEY="zoom-key-value"')));
  assert.ok(lines.some((l: string) => l.startsWith('TOTP_ENCRYPTION_KEY="totp-key-value"')));

  const noDomain = server.buildEnvLines({
    dbUrl: "mysql://u:p@127.0.0.1:3306/townhall",
    site: { ...site, domain: "", basePath: "" },
    memberPassword: "member-password", zoomKey: "z", totpKey: "t",
  });
  assert.ok(!noDomain.some((l: string) => l.startsWith("APP_URL=")),
    "no APP_URL without a domain (finish screen warns instead)");
  assert.ok(noDomain.includes("NODE_ENV=production"));
});

test("parseInstallEnv: mode, admin, company, Zoom contract", () => {
  const first = apply.parseInstallEnv({
    INSTALL_ADMIN_NAME: "Jane", INSTALL_ADMIN_EMAIL: "Jane@Example.org",
    INSTALL_ADMIN_PASSWORD: "admin-password",
    INSTALL_NOTIFICATION_FROM_EMAIL: "notifications@example.org",
  });
  assert.equal(first.mode, "first");
  assert.equal(first.adminEmail, "jane@example.org");

  // Upgrade may omit the password (existing admin is never reset).
  const upgrade = apply.parseInstallEnv({
    INSTALL_MODE: "upgrade",
    INSTALL_ADMIN_NAME: "Jane", INSTALL_ADMIN_EMAIL: "jane@example.org",
  });
  assert.equal(upgrade.mode, "upgrade");

  assert.throws(() => apply.parseInstallEnv({ INSTALL_MODE: "sideways" }), /INSTALL_MODE/);
  assert.throws(() => apply.parseInstallEnv({
    INSTALL_ADMIN_NAME: "Jane", INSTALL_ADMIN_EMAIL: "jane@example.org",
  }), /INSTALL_ADMIN_PASSWORD is required/);
  assert.throws(() => apply.parseInstallEnv({
    INSTALL_COMPANY_NAME: "x".repeat(81),
  }), /80 characters/);
  assert.throws(() => apply.parseInstallEnv({
    INSTALL_ZOOM_ACCOUNT_ID: "acct",
  }), /all three/);
  assert.throws(() => apply.parseInstallEnv({
    INSTALL_ZOOM_ACCOUNT_ID: "a", INSTALL_ZOOM_CLIENT_ID: "c",
    INSTALL_ZOOM_CLIENT_SECRET: "s",
  }), /ZOOM_CONFIG_ENCRYPTION_KEY/);
  assert.throws(() => apply.parseInstallEnv({
    INSTALL_HEADER_LAYOUT: "diagonal",
  }), /INSTALL_HEADER_LAYOUT/);
});

test("DEFAULT_SETTINGS matches the prisma/seed.ts settings block", () => {
  const seed = read("prisma/seed.ts");
  const block = seed.slice(seed.indexOf("const settings"), seed.indexOf("for (const [key, value] of Object.entries(settings))"));
  // Keys before the nested-JSON settings (ticket_system_settings /
  // style_settings; several share a line in seed.ts), plus those two
  // themselves; their nested JSON keys are not settings.
  const nestedAt = Math.min(
    ...["ticket_system_settings:", "newsletter_settings:", "style_settings:"]
      .map((k) => block.indexOf(k)).filter((i) => i !== -1));
  const seedKeys = [
    ...[...block.slice(0, nestedAt)
      .split("\n").slice(1) // drop the `const settings ... = {` line
      .filter((l) => !l.trim().startsWith("//"))
      .join("\n").matchAll(/([a-z_]+):/g)].map((m) => m[1]),
    "ticket_system_settings",
    "newsletter_settings",
    "style_settings",
  ];
  // notification_from_email is seeded for the demo but is an
  // explicit installer setting (wizard/CLI From answer, else the
  // administrator-email fallback), never a baked-in default. The
  // display name IS a create-only default ("TownHall", as seeded).
  const comparable = [...new Set(seedKeys)]
    .filter((k) => k !== "notification_from_email");
  assert.deepEqual(Object.keys(apply.DEFAULT_SETTINGS).sort(), comparable.sort());
  assert.equal(apply.DEFAULT_SETTINGS.site_name, "TownHall");
  assert.equal(apply.DEFAULT_SETTINGS.blog_posts_per_page, "5");
  const ticket = JSON.parse(apply.DEFAULT_SETTINGS.ticket_system_settings);
  assert.equal(ticket.enabled, true);
  assert.equal(ticket.clientFormIntegration, true,
    "client forms create tickets by default (six switches on)");
  assert.equal(ticket.fromEmail, "", "ticket From blank = system email");
  const newsletter = JSON.parse(apply.DEFAULT_SETTINGS.newsletter_settings);
  assert.equal(newsletter.enabled, true);
  assert.equal(newsletter.replyEnabled, true);
  assert.match(newsletter.replyBody, /\{unsubscribe_url\}/);
  assert.equal(apply.DEFAULT_SETTINGS.notification_from_name, "TownHall");
  const styles = JSON.parse(apply.DEFAULT_SETTINGS.style_settings);
  assert.equal(styles.logoUrl, "/images/app-logo.svg");
  assert.equal(styles.footerLogoUrl, "/images/app-logo-footer.svg");
});

/* In-memory Prisma fake: just the surface applyInstallSettings uses. */
function fakePrisma() {
  const settings = new Map<string, string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const users: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const zoom: { row: any } = { row: null };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rolePermissions: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const notificationTemplates: any[] = [];
  let nextId = 1;
  const prisma = {
    siteSetting: {
      findUnique: async ({ where }: never) => {
        const { key } = where as { key: string };
        return settings.has(key) ? { key, value: settings.get(key) } : null;
      },
      create: async ({ data }: never) => {
        const d = data as { key: string; value: string };
        settings.set(d.key, d.value);
        return d;
      },
      upsert: async ({ where, create, update }: never) => {
        const { key } = where as { key: string };
        const value = settings.has(key)
          ? (update as { value: string }).value
          : (create as { value: string }).value;
        settings.set(key, value);
        return { key, value };
      },
    },
    user: {
      findUnique: async ({ where }: never) => {
        const w = where as Record<string, unknown>;
        return users.find((u) =>
          (w.email !== undefined && u.email === w.email) ||
          (w.username !== undefined && u.username === w.username) ||
          (w.profileUrl !== undefined && u.profileUrl === w.profileUrl)) || null;
      },
      create: async ({ data }: never) => {
        const user = { id: nextId++, ...(data as object) };
        users.push(user);
        return user;
      },
      update: async ({ where, data }: never) => {
        const user = users.find((u) => u.id === (where as { id: number }).id);
        Object.assign(user, data);
        return user;
      },
    },
    rolePermission: {
      findUnique: async ({ where }: never) => {
        const w = (where as { role_permission: { role: string; permission: string } }).role_permission;
        return rolePermissions.find((r) =>
          r.role === w.role && r.permission === w.permission) || null;
      },
      create: async ({ data }: never) => {
        rolePermissions.push({ ...(data as object) });
        return data;
      },
    },
    notificationTemplate: {
      findUnique: async ({ where }: never) =>
        notificationTemplates.find((t) =>
          t.key === (where as { key: string }).key) || null,
      create: async ({ data }: never) => {
        notificationTemplates.push({ ...(data as object) });
        return data;
      },
    },
    zoomConfig: {
      upsert: async ({ create, update }: never) => {
        zoom.row = zoom.row ? { ...zoom.row, ...(update as object) } : { ...(create as object) };
        return zoom.row;
      },
    },
  };
  return { prisma, settings, users, zoom, rolePermissions, notificationTemplates };
}

const fakeBcrypt = { hash: async (pw: string) => `hash:${pw}` };
const quiet = () => {};

test("apply: no-seed install gets full defaults + explicit choices + admin", async () => {
  const { prisma, settings, users, zoom, rolePermissions, notificationTemplates } = fakePrisma();
  const cfg = apply.parseInstallEnv({
    INSTALL_ADMIN_NAME: "Jane Admin", INSTALL_ADMIN_EMAIL: "jane@example.org",
    INSTALL_ADMIN_PASSWORD: "admin-password",
    INSTALL_SITE_NAME: "Example TownHall",
    INSTALL_COMPANY_NAME: "Example Cooperative",
    INSTALL_LOGO_URL: "/uploads/logo/installer-logo.png",
    INSTALL_HEADER_LAYOUT: "centered-logo", INSTALL_FOOTER_LAYOUT: "columns",
    INSTALL_NOTIFICATION_FROM_EMAIL: "notifications@example.org",
    INSTALL_NOTIFICATION_FROM_NAME: "Example TownHall",
    INSTALL_ZOOM_ACCOUNT_ID: "acct", INSTALL_ZOOM_CLIENT_ID: "client",
    INSTALL_ZOOM_CLIENT_SECRET: "zoom-secret-value",
    ZOOM_CONFIG_ENCRYPTION_KEY: "test-zoom-key",
  });
  await apply.applyInstallSettings(cfg, prisma, fakeBcrypt, quiet);

  for (const key of Object.keys(apply.DEFAULT_SETTINGS))
    assert.ok(settings.has(key), `default setting ${key} created`);
  assert.equal(settings.get("site_name"), "Example TownHall");
  assert.equal(settings.get("notification_from_email"), "notifications@example.org");
  assert.equal(settings.get("notification_from_name"), "Example TownHall");

  const styles = JSON.parse(settings.get("style_settings")!);
  assert.equal(styles.logoUrl, "/uploads/logo/installer-logo.png");
  assert.equal(styles.footerLogoUrl, "/uploads/logo/installer-logo.png",
    "uploaded logo is also the footer logo");

  const hf = JSON.parse(settings.get("header_footer_layout")!);
  assert.equal(hf.companyName, "Example Cooperative");
  assert.equal(hf.companyNameExplicit, true);
  assert.equal(hf.header, "centered-logo");
  assert.equal(hf.footer, "columns");

  assert.equal(users.length, 1);
  assert.equal(users[0].role, "ADMIN");
  assert.equal(users[0].username, "jane");
  assert.equal(users[0].passwordHash, "hash:admin-password");

  // No-demo defaults: full role matrix (Board gets ticket +
  // newsletter, Moderator tickets only) + notification templates,
  // so permission-gated admin sections and notification email work
  // without demo data.
  assert.equal(rolePermissions.length, 56, "4 roles x 14 permissions");
  const allowed = (role: string, permission: string) =>
    rolePermissions.find((r) => r.role === role && r.permission === permission)?.allowed;
  assert.equal(allowed("BOARD", "manage_tickets"), true);
  assert.equal(allowed("BOARD", "manage_newsletter"), true);
  assert.equal(allowed("BOARD", "manage_roles"), false);
  assert.equal(allowed("MODERATOR", "manage_tickets"), true);
  assert.equal(allowed("MODERATOR", "manage_newsletter"), false);
  assert.equal(allowed("MEMBER", "manage_tickets"), false);
  assert.equal(notificationTemplates.length, 10);
  assert.ok(notificationTemplates.every((t) => t.enabled));
  assert.equal(zoom.row.accountId, "acct");
  assert.match(zoom.row.clientSecretEncrypted, /^v1:/);
  assert.ok(!zoom.row.clientSecretEncrypted.includes("zoom-secret-value"));
});

test("apply: blank installer system email defaults to the administrator email", async () => {
  const { prisma, settings } = fakePrisma();
  const cfg = apply.parseInstallEnv({
    INSTALL_ADMIN_NAME: "Jane Admin", INSTALL_ADMIN_EMAIL: "jane@example.org",
    INSTALL_ADMIN_PASSWORD: "admin-password",
  });
  await apply.applyInstallSettings(cfg, prisma, fakeBcrypt, quiet);
  assert.equal(settings.get("notification_from_email"), "jane@example.org",
    "system email falls back to the installer/administrator email");
  // An existing saved system email is never overwritten on upgrade.
  const again = fakePrisma();
  again.settings.set("notification_from_email", "system@example.org");
  await apply.applyInstallSettings(cfg, again.prisma, fakeBcrypt, quiet);
  assert.equal(again.settings.get("notification_from_email"),
    "system@example.org");
});

test("apply: defaults are create-only; existing settings win", async () => {
  const { prisma, settings, rolePermissions, notificationTemplates } = fakePrisma();
  rolePermissions.push({ role: "BOARD", permission: "manage_newsletter", allowed: false });
  notificationTemplates.push({ key: "new_petitions", enabled: false });
  settings.set("site_name", "Admin Chose This");
  settings.set("maintenance_mode", "true");
  const cfg = apply.parseInstallEnv({});
  await apply.applyInstallSettings(cfg, prisma, fakeBcrypt, quiet);
  assert.equal(settings.get("site_name"), "Admin Chose This");
  assert.equal(settings.get("maintenance_mode"), "true");
  assert.equal(settings.get("blog_posts_per_page"), "5", "missing defaults still created");
  assert.equal(rolePermissions.length, 56, "only missing permission rows added");
  assert.equal(rolePermissions.find((r) =>
    r.role === "BOARD" && r.permission === "manage_newsletter").allowed, false,
    "customised permission row never overwritten");
  assert.equal(notificationTemplates.length, 10);
  assert.equal(notificationTemplates[0].enabled, false,
    "customised template never overwritten");
});

test("apply: upgrade never resets an existing admin; creates a missing one", async () => {
  const { prisma, users } = fakePrisma();
  users.push({
    id: 7, name: "Existing Admin", email: "jane@example.org",
    username: "jane", passwordHash: "hash:original", role: "ADMIN",
  });
  const cfg = apply.parseInstallEnv({
    INSTALL_MODE: "upgrade",
    INSTALL_ADMIN_NAME: "Changed Name", INSTALL_ADMIN_EMAIL: "jane@example.org",
    INSTALL_ADMIN_PASSWORD: "brand-new-password",
  });
  await apply.applyInstallSettings(cfg, prisma, fakeBcrypt, quiet);
  assert.equal(users[0].passwordHash, "hash:original", "password not reset");
  assert.equal(users[0].name, "Existing Admin", "profile untouched");

  const missing = apply.parseInstallEnv({
    INSTALL_MODE: "upgrade",
    INSTALL_ADMIN_NAME: "New Admin", INSTALL_ADMIN_EMAIL: "new@example.org",
    INSTALL_ADMIN_PASSWORD: "new-admin-password",
  });
  await apply.applyInstallSettings(missing, prisma, fakeBcrypt, quiet);
  assert.equal(users.length, 2);
  assert.equal(users[1].role, "ADMIN");

  const noPassword = apply.parseInstallEnv({
    INSTALL_MODE: "upgrade",
    INSTALL_ADMIN_NAME: "Ghost", INSTALL_ADMIN_EMAIL: "ghost@example.org",
  });
  await assert.rejects(
    apply.applyInstallSettings(noPassword, prisma, fakeBcrypt, quiet),
    /does not exist yet/);
});

test("apply: seeded demo profile cleared for a different administrator", async () => {
  const { prisma, users } = fakePrisma();
  users.push({
    id: 1, name: "Brian Modansky", email: "jane@example.org",
    passwordHash: "hash:seed", role: "ADMIN", status: "ACTIVE",
    ...apply.SEEDED_ADMIN_PROFILE,
  });
  // Username/profileUrl collisions for the derived handle "jane".
  users.push({ id: 2, name: "Other", email: "o@example.org", username: "jane", profileUrl: null });
  users.push({ id: 3, name: "Other2", email: "o2@example.org", username: "someone", profileUrl: "jane2" });

  const cfg = apply.parseInstallEnv({
    INSTALL_ADMIN_NAME: "Jane Admin", INSTALL_ADMIN_EMAIL: "jane@example.org",
    INSTALL_ADMIN_PASSWORD: "admin-password",
  });
  await apply.applyInstallSettings(cfg, prisma, fakeBcrypt, quiet);

  const admin = users[0];
  assert.equal(admin.name, "Jane Admin");
  assert.equal(admin.username, "jane3", "derived from email prefix, uniquified");
  assert.equal(admin.avatar, "/images/avatar-default.svg");
  for (const field of ["title", "location", "bio", "experience", "phone",
    "website", "githubUrl", "facebookUrl", "xUrl", "linkedinUrl",
    "redditUrl", "profileUrl", "coverPhoto", "experienceParagraph",
    "expertTags", "galleryPhotos", "portfolioUrl"])
    assert.equal(admin[field], null, `${field} cleared`);
});

test("apply: seeded profile kept when the administrator is Brian Modansky", async () => {
  const { prisma, users } = fakePrisma();
  users.push({
    id: 1, name: "Brian Modansky", email: "brian@example.org",
    passwordHash: "hash:seed", role: "ADMIN", status: "ACTIVE",
    ...apply.SEEDED_ADMIN_PROFILE,
  });
  const cfg = apply.parseInstallEnv({
    INSTALL_ADMIN_NAME: "Brian Modansky", INSTALL_ADMIN_EMAIL: "brian@example.org",
    INSTALL_ADMIN_PASSWORD: "admin-password",
  });
  await apply.applyInstallSettings(cfg, prisma, fakeBcrypt, quiet);
  assert.equal(users[0].username, "DavinciEffect");
  assert.equal(users[0].avatar, "/images/avatar-brian.jpg");
});

test("apply: Zoom upsert failure propagates (never swallowed)", async () => {
  const { prisma } = fakePrisma();
  prisma.zoomConfig.upsert = async () => { throw new Error("zoom table missing"); };
  const cfg = apply.parseInstallEnv({
    INSTALL_ZOOM_ACCOUNT_ID: "a", INSTALL_ZOOM_CLIENT_ID: "c",
    INSTALL_ZOOM_CLIENT_SECRET: "s", ZOOM_CONFIG_ENCRYPTION_KEY: "k",
  });
  await assert.rejects(
    apply.applyInstallSettings(cfg, prisma, fakeBcrypt, quiet),
    /zoom table missing/);
});

test("installer sources: mandatory build, dev deps, shim env, scrub, panel", () => {
  const srv = read("installer/server.mjs");
  assert.match(srv, /\["ci", "--include=dev"\]/);
  assert.match(srv, /package-lock\.json is missing/, "lockfile required, no npm install fallback");
  assert.match(srv, /rename-legacy-migrations\.mjs"\], \{ env: \{ DATABASE_URL: dbUrl \} \}/);
  assert.match(srv, /finally \{\s*scrubSeedPasswords\(\);/);
  assert.ok(!/if \(options\.build\)/.test(srv), "no build opt-out path");
  assert.match(srv, /const zoomKey = existingEnv\.get\("ZOOM_CONFIG_ENCRYPTION_KEY"\)\?\.value \|\| rand\(32\);/,
    "Zoom key preserved, generated only if absent");
  assert.match(srv, /const totpKey = existingEnv\.get\("TOTP_ENCRYPTION_KEY"\)\?\.value \|\| rand\(32\);/,
    "TOTP key preserved, generated only if absent");
  // A dedicated Mailchimp encryption key must survive reinstall /
  // force-env in every installer (dropping it orphans the stored
  // Mailchimp API key); none may generate a fresh one, which would
  // orphan a key stored under the Zoom/TOTP fallback.
  assert.match(srv, /"MAILCHIMP_CONFIG_ENCRYPTION_KEY",/);
  assert.match(read("install.sh"), /OLD_MAILCHIMP_KEY/);
  assert.match(read("install.ps1"), /MAILCHIMP_CONFIG_ENCRYPTION_KEY/);
  assert.match(srv, /panelPort:/);
  assert.match(srv, /panelBasePath:/);
  assert.match(srv, /MySQL 8 or MariaDB 10\.4\+/);
  assert.match(srv, /scripts\/apply-install-settings\.mjs/);
  assert.ok(!/temporary logo/i.test(srv));

  const html = read("installer/index.html");
  assert.match(html, /id="notificationFromEmail"/);
  assert.match(html, /notifications@'\+d/, "From email prefilled from domain");
  assert.match(html, /Admin → Notifications/);
  assert.match(html, /Admin → Template → Logo/);
  assert.match(html, /panelWarnings/);
  assert.ok(!/id="build"/.test(html), "no build checkbox to uncheck");
  assert.ok(!/temporary/i.test(html), "no temporary-logo wording");
  assert.match(html, /MySQL 8 or MariaDB 10\.4\+/);

  const sh = read("install-web.sh");
  assert.match(sh, /19\.0-19\.7/);
  assert.match(sh, /minor >= 18/);
});

// Regression (2026-12-18 installer verification): the CLI installers
// rely on ./.env for DATABASE_URL; leaving that to Prisma's own
// .env lookup resolves relative to the generated client and can
// silently pick up a different project's database. The shared
// script parses ./.env itself (environment still wins).
test("apply: DATABASE_URL parsed from .env text, last wins, quotes stripped", () => {
  assert.equal(
    apply.parseDatabaseUrl('DATABASE_URL="mysql://u:p@127.0.0.1:3316/townhall"\n'),
    "mysql://u:p@127.0.0.1:3316/townhall");
  assert.equal(
    apply.parseDatabaseUrl(
      "DATABASE_URL=mysql://u:p@old:3306/a\n# comment\nexport DATABASE_URL='mysql://u:p@new:3306/b'\n"),
    "mysql://u:p@new:3306/b");
  assert.equal(apply.parseDatabaseUrl("PORT=3000\n"), "");
  assert.equal(
    apply.parseDatabaseUrl("DATABASE_URL=`mysql://u:p\\$x@127.0.0.1:3306/townhall`\n"),
    "mysql://u:p$x@127.0.0.1:3306/townhall", "backtick quoting + \\$ unescape");
  assert.equal(
    apply.parseDatabaseUrl("DATABASE_URL='mysql://u:p\\$x@127.0.0.1:3306/townhall'\n"),
    "mysql://u:p$x@127.0.0.1:3306/townhall", "single quoting + \\$ unescape");
  const src = read("scripts/apply-install-settings.mjs");
  assert.match(src, /parseDatabaseUrl\(\s*fs\.readFileSync/);
});

// Regression (2026-12-18 installer verification audit): graphical
// validate() must reject seeded demo emails when seeding (unique
// constraint mid-seed), require the wipe confirmation, and reject
// decimal/out-of-range ports.
test("CLI installers pass effective DATABASE_URL explicitly (graphical parity)", () => {
  const sh = readFileSync("install.sh", "utf8");
  const ps1 = readFileSync("install.ps1", "utf8");
  assert.match(sh, /export DATABASE_URL="\$DATABASE_URL_EFFECTIVE"/);
  assert.match(ps1, /\$env:DATABASE_URL = \$databaseUrlEffective/);
});

test("validate: demo email, wipe confirmation, port shape", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p: any = validPayload();
  p.options.seed = true; p.options.demoDataAnswered = true;
  assert.match(server.validate(p), /replaces existing TownHall data/);
  p.options.confirmDemoWipe = true;
  assert.equal(server.validate(p), "");
  p.site.adminEmail = "Emily@TownHall.local";
  assert.match(server.validate(p), /demo-data account/);
  p.options.seed = false;
  assert.equal(server.validate(p), "", "demo email allowed without seed");
  p.site.adminEmail = "jane@example.org";
  p.site.port = 3000.5;
  assert.match(server.validate(p), /valid app port/);
  p.site.port = 70000;
  assert.match(server.validate(p), /valid app port/);
  p.site.port = "3000";
  assert.equal(server.validate(p), "");
  p.database.port = "3306.5";
  assert.match(server.validate(p), /database port/);
  p.database.port = 3306;
  p.site.adminPassword = 12345678;
  assert.match(server.validate(p), /text fields must be text/,
    "non-string password rejected by validation, not a throw");
  p.site.adminPassword = "admin-password";
  p.database.user = "u".repeat(129);
  assert.match(server.validate(p), /128 characters/);
});

// Regression (audit): envQuote must round-trip through @next/env
// (dotenv + expand), which only unescapes \$ and double-quoted
// \n/\r. Values with backslash/quote/backtick use single/backtick
// quoting instead of corrupting escapes.
test("envQuote: quoting rule per value shape", () => {
  assert.equal(server.envQuote("plain"), '"plain"');
  assert.equal(server.envQuote("pa$$word"), '"pa\\$\\$word"');
  assert.equal(server.envQuote("DOMAIN\\user"), "'DOMAIN\\user'");
  assert.equal(server.envQuote('say "hi"'), '\'say "hi"\'');
  assert.equal(server.envQuote("it's \\here"), "`it's \\here`");
  assert.equal(server.envQuote("a'b\"c"), "`a'b\"c`");
});

test("normalizeBasePath: dot segments rejected", () => {
  assert.equal(server.normalizeBasePath("/townhall/demo"), "/townhall/demo");
  assert.equal(server.normalizeBasePath("/."), null);
  assert.equal(server.normalizeBasePath("/townhall/../demo"), null);
  assert.equal(server.normalizeBasePath(""), "");
});

test("validPort: integer 1-65535 only", () => {
  assert.equal(server.validPort(3000), true);
  assert.equal(server.validPort("3306"), true);
  assert.equal(server.validPort(3000.5), false);
  assert.equal(server.validPort("3000.5"), false);
  assert.equal(server.validPort(0), false);
  assert.equal(server.validPort(65536), false);
});

// Regression (2026-12-26 installer audit): undefined --muted CSS
// variable, fixed-height logo overflowing phone widths, MariaDB
// client rejecting MySQL --ssl-mode, chunk-split UTF-8 corruption
// in readBody, invalid logo mode silently using the default, and
// the wizard treating a restarted installer's installed/idle
// status as failure. Installer logo asset is the supplied
// TownHall logo under its real name (temp-logo.svg renamed).
test("installer audit: themed logo, CSS vars, MariaDB TLS, logo mode", () => {
  const html = read("installer/index.html");
  assert.ok(!/var\(--muted\)/.test(html), "no undefined --muted variable");
  assert.match(html, /\.logo img\{width:min\(230px,56vw\)/,
    "header logo scales proportionally on phones");
  assert.match(html, /d\.state==='installed'/, "restarted installer finish handled");
  assert.match(html, /install\/townhall-logo\.svg\?v=20261230/, "supplied logo in wizard, cache-busted");
  const srv = read("installer/server.mjs");
  assert.match(srv, /assets", "townhall-logo\.svg"/, "renamed logo asset served");
  assert.match(srv, /isMaria \? \["--ssl"\]/, "MariaDB TLS flag, not --ssl-mode");
  assert.match(srv, /Buffer\.concat\(chunks\)/, "UTF-8-safe request body");
  const logo = readFileSync("installer/assets/townhall-logo.svg");
  const appLogo = readFileSync("public/images/app-logo.svg");
  assert.ok(logo.equals(appLogo), "installer logo is the supplied TownHall logo");
  const p: any = validPayload();
  p.logo = { mode: "bogus", dataUrl: "" };
  assert.match(server.validate(p), /Choose a logo/);
});

// Regression (2026-12-26 second installer audit): non-text Zoom
// fields passed validate() and crashed applySettings' .trim()
// mid-install; a truthy non-boolean database.ssl (e.g. "false")
// silently enabled TLS; testDatabase leaked raw Node TypeErrors
// for non-text fields; an oversized request body reset the
// connection with no status; Disk space showed "Optional" under
// 2 GB free; the wizard warned about a NaN app port and rejected
// SVG logos with an empty system file type.
test("installer audit 2: field types, TLS boolean, 413, disk label", async () => {
  const p: any = validPayload();
  p.options = { ...p.options, zoomAccountId: 123, zoomClientId: 456, zoomClientSecret: 789 };
  assert.match(server.validate(p), /text fields must be text/);
  const q: any = validPayload();
  q.database = { ...q.database, ssl: "false" };
  assert.match(server.validate(q), /database TLS must be on or off/);
  await assert.rejects(
    server.testDatabase({ host: 123, name: "townhall", user: 456, password: 789, port: 3306 }),
    /database fields must be text/);
  const srv = read("installer/server.mjs");
  assert.match(srv, /err\.statusCode = 413/, "oversized body is a clean 413");
  assert.ok(!/req\.destroy\(\)/.test(srv), "no socket reset on oversized body");
  assert.match(srv, /diskOk \? \{\} : \{ label: "Needed" \}/,
    "disk space says Needed under 2 GB");
  const html = read("installer/index.html");
  assert.match(html, /Number\.isInteger\(c\.site\.port\)/, "no NaN port warning");
  assert.match(html, /data:image\/svg\+xml;base64/, "empty-type SVG logo accepted");
});

test("installer SVG screening matches lib/svg-check (2026-12-30)", () => {
  const ok = (svg: string) => server.svgLogoOk(Buffer.from(svg));
  assert.equal(ok('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'), true);
  for (const bad of [
    '<svg><x:script>alert(1)</x:script></svg>',
    '<svg><listener event="load"/></svg>',
    '<!DOCTYPE svg><svg><rect/></svg>',
    '<svg><![CDATA[alert(1)]]></svg>',
    '<?xml-stylesheet href="evil.css"?><svg><rect/></svg>',
    '<svg><a href="java&tab;script:alert(1)"><rect/></a></svg>',
    '<svg><image href="https://evil.example/x.png"/></svg>',
    '<svg onload="alert(1)"><rect/></svg>',
  ]) assert.equal(ok(bad), false, bad);
});

test("hideExistingEnv moves .env out and restores/discards it", () => {
  const root = mkdtempSync(path.join(tmpdir(), "th-installer-test-"));
  writeFileSync(path.join(root, ".env"), "SECRET=1\n");
  const restore = server.hideExistingEnv(root);
  assert.equal(existsSync(path.join(root, ".env")), false);
  restore(false);
  assert.equal(readFileSync(path.join(root, ".env"), "utf8"), "SECRET=1\n");
  const discard = server.hideExistingEnv(root);
  discard(true);
  assert.equal(existsSync(path.join(root, ".env")), false);
  // No .env: a no-op restore.
  server.hideExistingEnv(root)(false);
});

test("installer token rotation retires the old private link", () => {
  const first = server.rotateInstallerToken();
  assert.equal(server.tokenMatches(first), true);
  const second = server.rotateInstallerToken();
  assert.notEqual(first, second);
  // The retired token no longer authenticates as the live token.
  assert.equal(server.tokenMatches(first), false);
  assert.equal(server.tokenMatches(second), true);
});
