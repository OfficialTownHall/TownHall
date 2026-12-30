#!/usr/bin/env node
// TownHall graphical installer — no dependencies, Node >= 18.18
// (excluding 19.0-19.7, which Next.js does not support).
// Served at https://yourdomain.com/install — or under a subpath such as
// https://yourdomain.com/townhall/demo/install when TOWNHALL_BASE_PATH
// is set (no port in the URL either way) — by the
// app entrypoint (server.js) behind your domain, or standalone via
// ./install-web.sh. It prints a token-protected /install URL.
// After a successful install it writes both install markers
// (install.lock and .townhall-installed — the CLI installers write the
// same pair) and refuses to run again until both are deleted on the
// server. Either marker on its own also counts as installed, so an
// install made by install.sh/install.ps1 locks this wizard too.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Test hooks (alternate root, stubbed commands) are honoured only when
// NODE_ENV is explicitly "development" or "test" — never merely
// because it is unset or some other non-production value, so a panel
// that forgets NODE_ENV cannot accidentally enable them.
const DEV_OR_TEST = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
const ROOT = (DEV_OR_TEST && process.env.INSTALLER_ROOT)
  ? path.resolve(process.env.INSTALLER_ROOT)
  : path.resolve(HERE, "..");
const STUB = DEV_OR_TEST && process.env.INSTALLER_STUB === "1"; // test mode: no real commands
let TOKEN = process.env.INSTALLER_TOKEN && process.env.INSTALLER_TOKEN.length >= 32
  ? process.env.INSTALLER_TOKEN
  : crypto.randomBytes(24).toString("hex");
// After a successful install the token is rotated in memory
// (2026-12-30 audit): deleting the install markers in the same
// process must not resurrect the old private link. The retired
// token is honoured ONLY for the status poll of the just-finished
// install (the wizard's finish screen), never for installing
// again. An INSTALLER_TOKEN from the environment returns on
// restart by design — that is the operator re-arming the wizard,
// and the markers still block it until they are deleted.
let RETIRED_TOKEN = "";
export function rotateInstallerToken() {
  RETIRED_TOKEN = TOKEN;
  TOKEN = crypto.randomBytes(24).toString("hex");
  return TOKEN;
}
// Standalone installer is plain HTTP: loopback by default so the
// token/secrets are never exposed on the network. Panels that proxy
// to it on the same host keep working; exposing it requires an
// explicit INSTALLER_HOST=0.0.0.0 behind an HTTPS proxy.
const HOST = process.env.INSTALLER_HOST || "127.0.0.1";
const PORT = validPort(process.env.INSTALLER_PORT || process.env.PORT || 3000)
  ? Number(process.env.INSTALLER_PORT || process.env.PORT || 3000) : 3000;
const LOCK = path.join(ROOT, "install.lock");
const CLI_LOCK = path.join(ROOT, ".townhall-installed");
// Cross-process install lock, shared with install.sh/install.ps1:
// the in-process job flag cannot stop a second installer process
// (panel app + standalone wizard, or a CLI run) installing over
// this one. Created exclusively, removed when the install ends;
// a lock older than 2 hours is treated as stale (crashed install)
// and replaced. Not an install marker: it never locks the wizard
// by itself once removed.
const INSTALLING_LOCK = path.join(ROOT, ".townhall-installing");
let installLockOwner = "";
export function acquireInstallLock() {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = fs.openSync(INSTALLING_LOCK, "wx");
      installLockOwner = crypto.randomBytes(16).toString("hex");
      fs.writeSync(fd, `${process.pid} ${installLockOwner} ${new Date().toISOString()}\n`);
      fs.closeSync(fd);
      return true;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let stale = false;
      try { stale = Date.now() - fs.statSync(INSTALLING_LOCK).mtimeMs > 2 * 60 * 60 * 1000; }
      catch { stale = true; }
      if (!stale) return false;
      // Atomically claim the stale lock by renaming it: only one
      // contender wins the rename, the loser sees ENOENT and retries
      // against the winner's fresh lock instead of deleting it.
      const graveyard = `${INSTALLING_LOCK}.stale-${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
      try { fs.renameSync(INSTALLING_LOCK, graveyard); }
      catch { continue; }
      try { fs.unlinkSync(graveyard); } catch { /* ignore */ }
    }
  }
  return false;
}
export function releaseInstallLock() {
  // Only remove the lock we own: a >2h install whose lock was
  // replaced as stale must not delete its successor's lock.
  try {
    const content = fs.readFileSync(INSTALLING_LOCK, "utf8");
    if (installLockOwner && content.includes(installLockOwner))
      fs.unlinkSync(INSTALLING_LOCK);
  } catch { /* already gone */ }
  installLockOwner = "";
}
/** Installed = either marker exists (graphical install.lock or the
 *  CLI installers' .townhall-installed). */
export function isInstalled() {
  return fs.existsSync(LOCK) || fs.existsSync(CLI_LOCK);
}
// Subpath installs (cPanel Application URL yourdomain.com/townhall/demo):
// server.js strips the prefix before this handler runs; redirects, the
// installer cookie and printed URLs must still carry it.
export function normalizeBasePath(raw) {
  const v = String(raw || "").trim();
  if (!v || v === "/") return "";
  // Dot segments (/. and /..) are rejected outright: they would let
  // the prefix escape itself when a proxy or browser normalises it.
  if (!/^\/[A-Za-z0-9._~\/-]+$/.test(v) || v.includes("..") || v.includes("//") ||
      v.split("/").some((segment) => segment === "." || segment === "..")) return null;
  return v.replace(/\/+$/, "");
}
const BASE_PATH = normalizeBasePath(process.env.TOWNHALL_BASE_PATH) || "";

const job = { state: "idle", percent: 0, current: "", log: [], error: "", warnings: [], adminEmail: "", port: 3000, domain: "", basePath: BASE_PATH };
let secrets = [];
function redact(s) {
  let out = String(s);
  for (const secret of secrets) {
    if (!secret) continue;
    // Exact, URL-encoded and JSON-quoted forms: child-process errors
    // may echo any of them.
    for (const variant of [secret, encodeURIComponent(secret),
      JSON.stringify(secret).slice(1, -1)]) {
      if (variant) out = out.split(variant).join("••••••");
    }
  }
  return out;
}
function registerSecret(value) {
  if (value && !secrets.includes(value)) {
    secrets.push(value);
    if (secrets.length > 100) secrets.splice(0, secrets.length - 100);
  }
}
function log(line) {
  for (const part of redact(line).split(/\r?\n/)) if (part.trim()) job.log.push(part.slice(0, 500));
  if (job.log.length > 400) job.log.splice(0, job.log.length - 400);
}
function which(cmd) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8", timeout: 8000 });
  return r.status === 0 ? (r.stdout || "").trim().split(/\r?\n/)[0] : "";
}
function versionOf(cmd, args = ["--version"]) {
  try {
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 8000 });
    return ((r.stdout || "") + (r.stderr || "")).trim().split(/\r?\n/)[0] || "";
  } catch { return ""; }
}
function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    if (STUB) { log(`[stub] ${cmd} ${args.join(" ")}`); return resolve(""); }
    log(`$ ${cmd} ${args.join(" ")}`);
    // Dependency lifecycle scripts must not inherit installer/panel
    // secrets: strip known secret variables from the child env;
    // steps that need one receive it explicitly via opts.env.
    const childEnv = { ...process.env };
    for (const k of Object.keys(childEnv)) {
      if (/^(INSTALLER_TOKEN|DATABASE_URL|SMTP_PASS|SEED_.*_PASSWORD|INSTALL_.*(PASSWORD|SECRET)|.*_ENCRYPTION_KEY|TOWNHALL_.*(PASSWORD|SECRET|TOKEN))$/.test(k))
        delete childEnv[k];
    }
    const child = spawn(cmd, args, {
      cwd: ROOT, shell: process.platform === "win32",
      detached: process.platform !== "win32",
      env: { ...childEnv, ...(opts.env || {}) },
    });
    let out = ""; const capOut = (t) => { out = (out + t).slice(-200_000); };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      // Kill the whole tree, not just npm: grandchildren (prisma,
      // build workers) must not keep writing after we report failure.
      try {
        if (process.platform === "win32")
          spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
        else process.kill(-child.pid, "SIGTERM");
      } catch { try { child.kill("SIGTERM"); } catch { /* gone */ } }
      setTimeout(() => {
        try {
          if (process.platform !== "win32") process.kill(-child.pid, "SIGKILL");
        } catch { /* gone */ }
      }, 5000).unref?.();
    }, opts.timeout || 15 * 60 * 1000);
    child.stdout.on("data", (d) => { capOut(d); log(d.toString()); });
    child.stderr.on("data", (d) => { capOut(d); log(d.toString()); });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error(`${cmd} timed out`));
      else if (code === 0 || opts.allowFail) resolve(out);
      else reject(new Error(`${cmd} ${args[0] || ""} failed (exit ${code}). See the log above.`));
    });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (n = 24) => crypto.randomBytes(n).toString("base64url");
const ident = (v) => /^[A-Za-z0-9_]+$/.test(v || "");
const emailOk = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v || "");
/** A TCP port: an integer 1-65535, as a number or a digits-only
 *  string. Rejects 3000.5 and "3000.5", which Number() would
 *  otherwise wave through the range check. */
export function validPort(v) {
  if (typeof v === "string") {
    if (!/^\d+$/.test(v.trim())) return false;
    v = Number(v.trim());
  }
  return Number.isInteger(v) && v >= 1 && v <= 65535;
}
// Addresses the demo-data seed creates. If the administrator uses one
// of them, the seed and the admin creation collide on the same
// account, so validate() rejects the combination up front.
const DEMO_EMAILS = new Set([
  "sarah.lindqvist@example.com", "marcus.webb@example.com",
  "priya.nair@example.com", "diego.alvarez@example.com",
  "emily@townhall.local", "tom.becker@example.com",
  "aisha.rahman@example.com", "nora.fitzgerald@example.com",
  "ken.watanabe@example.com",
]);

/** Next.js needs Node >= 18.18, excluding 19.0-19.7. */
export function nodeVersionOk(version) {
  const [major, minor] = String(version || "").replace(/^v/, "").split(".").map(Number);
  if (!Number.isInteger(major) || !Number.isInteger(minor)) return false;
  if (major === 18) return minor >= 18;
  if (major === 19) return minor >= 8;
  return major > 19;
}

function requirements() {
  const npm = which("npm"), mysql = which("mysql");
  let disk = "unknown", diskOk = false;
  try {
    const s = fs.statfsSync(ROOT);
    const gb = Number(s.bavail) * Number(s.bsize) / 1e9;
    disk = `${gb.toFixed(1)} GB free (2 GB or more recommended)`;
    diskOk = gb >= 2;
  } catch { /* older Node */ }
  let writable = false;
  try { fs.accessSync(ROOT, fs.constants.W_OK); writable = true; } catch { /* no */ }
  return {
    locked: isInstalled(),
    // Hosting-panel values (cPanel sets PORT / TOWNHALL_BASE_PATH as
    // environment variables). null = panel did not provide one, so the
    // wizard cannot compare. The wizard warns when the entered app
    // port / application path differs from the panel's, because the
    // panel — not .env — decides where the app is actually served.
    panelPort: process.env.PORT ? Number(process.env.PORT) || null : null,
    panelBasePath: process.env.TOWNHALL_BASE_PATH !== undefined ? BASE_PATH : null,
    items: [
      { name: "Node.js 18.18+ (not 19.0–19.7)", ok: nodeVersionOk(process.versions.node), required: true, detail: `Node ${process.versions.node}` },
      { name: "npm", ok: !!npm, required: true, detail: npm ? versionOf("npm") : "npm not found in PATH" },
      { name: "MySQL 8 or MariaDB 10.4+ database server", ok: false, required: false, label: "Needed", detail: "Required — you will enter its host, database, username and password in the Database step" },
      { name: "Outbound internet (npm downloads)", ok: false, required: false, label: "Needed", detail: "Needed so npm can download packages during installation (not tested here)" },
      { name: "MySQL/MariaDB client (for testing external DB)", ok: !!mysql, required: false, detail: mysql ? versionOf("mysql") : "Not found — connection test falls back to a TCP check" },
      // Not "Optional": under 2 GB free the build can run out of
      // disk mid-install, so say Needed like the rows above.
      { name: "Disk space", ok: diskOk, required: false, ...(diskOk ? {} : { label: "Needed" }), detail: disk },
      { name: "App folder writable", ok: writable, required: true, detail: ROOT },
    ],
  };
}

function tcpCheck(host, port, timeout = 5000) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const done = (ok) => { sock.destroy(); resolve(ok); };
    sock.setTimeout(timeout, () => done(false));
    sock.on("connect", () => done(true));
    sock.on("error", () => done(false));
  });
}

export async function testDatabase(db) {
  // Type-check first: non-string host/user/password used to reach
  // spawnSync/net and leak a raw Node TypeError to the wizard.
  if (!db || typeof db !== "object" ||
      [db.host, db.name, db.user, db.password].some(
        (v) => v !== undefined && v !== null && typeof v !== "string"))
    throw new Error("Invalid request: database fields must be text.");
  if (db.ssl !== undefined && db.ssl !== null && typeof db.ssl !== "boolean")
    throw new Error("Invalid request: database TLS must be on or off.");
  if (!ident(db.name)) throw new Error("Database name may contain only letters, numbers and underscores.");
  if (db.port !== undefined && db.port !== null && db.port !== "" && !validPort(db.port))
    throw new Error("Enter a valid database port (a whole number from 1 to 65535).");
  if (STUB) return { message: `[stub] Database “${db.name}” connection OK.` };
  if (!db.host || !db.user || !db.password) throw new Error("Enter the database host, username and password.");
  if (!hostOk(db.host)) throw new Error("Database host may contain only letters, numbers, dots, hyphens and underscores.");
  if (/^[\s-]/.test(db.user) || db.user.length > 128) throw new Error("Database username must not start with a space or hyphen.");
  const port = Number(db.port) || 3306;
  if (which("mysql")) {
    // Password goes via MYSQL_PWD, never on the command line / in logs.
    // MariaDB's client has no --ssl-mode (that is MySQL syntax and
    // MariaDB rejects it); --ssl is its require-TLS switch.
    const isMaria = /mariadb/i.test(versionOf("mysql"));
    const sslArgs = db.ssl === true ? (isMaria ? ["--ssl"] : ["--ssl-mode=REQUIRED"]) : [];
    const args = ["-h", db.host, "-P", String(port), "-u", db.user,
      ...sslArgs, "-e",
      `CREATE DATABASE IF NOT EXISTS \`${db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; SELECT 1;`];
    const childEnv = { ...process.env, MYSQL_PWD: db.password };
    for (const k of Object.keys(childEnv))
      if (/^(INSTALLER_TOKEN|DATABASE_URL|SMTP_PASS|.*_ENCRYPTION_KEY)$/.test(k)) delete childEnv[k];
    const r = spawnSync("mysql", args, { encoding: "utf8", env: childEnv, timeout: 15000 });
    if (r.status !== 0) {
      const err = redact((r.stderr || r.stdout || "Database connection failed").trim().split(/\r?\n/)[0]);
      throw new Error(`Could not connect / create the database: ${err}`);
    }
    return { message: `Connected to the database server at ${db.host}:${port}. Database “${db.name}” exists (created if it was missing).` };
  }
  const reachable = await tcpCheck(db.host, port);
  if (!reachable) throw new Error(`Nothing answered at ${db.host}:${port}. Check the host, port and firewall.`);
  return { message: `${db.host}:${port} is reachable. No MySQL/MariaDB client is installed here, so the login itself will be verified by Prisma during installation — make sure database “${db.name}” exists and the user can use it.` };
}

export function validate(c) {
  if (!c || typeof c !== "object") return "Invalid request.";
  const { database: db, site, logo } = c;
  // Every text field must actually be a string: a JSON number/object
  // would otherwise slip past length checks (undefined < 8 is false)
  // and throw deep inside install() instead of failing validation.
  const textFields = [
    db?.host, db?.name, db?.user, db?.password,
    site?.siteName, site?.companyName, site?.domain, site?.basePath,
    site?.adminName, site?.adminEmail, site?.adminPassword,
    site?.memberPassword, site?.notificationFromEmail,
    site?.notificationFromName, logo?.mode, logo?.dataUrl,
    // Zoom fields too: a non-string here used to pass validation
    // (String() coercion below) and then crash applySettings'
    // .trim() mid-install, after packages/migrations/seed ran.
    c.options?.zoomAccountId, c.options?.zoomClientId,
    c.options?.zoomClientSecret,
  ];
  if (textFields.some((v) => v !== undefined && v !== null &&
      typeof v !== "string"))
    return "Invalid request: text fields must be text.";
  if (db?.user && db.user.length > 128)
    return "Database username must be 128 characters or fewer.";
  if (!db || !ident(db.name)) return "Database name may contain only letters, numbers and underscores.";
  if (!db.host || !db.user || !db.password) return "Enter the database host, username and password.";
  if (!hostOk(db.host)) return "Database host may contain only letters, numbers, dots, hyphens and underscores.";
  if (/^[\s-]/.test(db.user)) return "Database username must not start with a space or hyphen.";
  if (db.port !== undefined && db.port !== null && db.port !== "" && !validPort(db.port))
    return "Enter a valid database port (a whole number from 1 to 65535).";
  // A truthy non-boolean (e.g. the string "false") must not
  // silently turn database TLS on.
  if (db.ssl !== undefined && db.ssl !== null && typeof db.ssl !== "boolean")
    return "Invalid request: database TLS must be on or off.";
  if (!domainOk(site?.domain)) return "Enter a valid domain name, or leave it blank.";
  if (normalizeBasePath(site?.basePath) === null) return "Application path must look like /townhall/demo (letters, numbers, hyphens, underscores, slashes), or be left blank for a domain-root install.";
  if (!site?.siteName?.trim() || !site?.companyName?.trim()) return "Enter the site name and company name.";
  if (site.companyName.trim().length > 80 || /[<>]/.test(site.companyName))
    return "Company / copyright name must be 80 characters or fewer and contain no < or >.";
  if (site.notificationFromEmail?.trim() &&
      (!emailOk(site.notificationFromEmail.trim()) || site.notificationFromEmail.trim().length > 254))
    return "Enter a valid notification From email, or leave it blank.";
  if (site.notificationFromName?.trim() &&
      (site.notificationFromName.trim().length > 80 || /[<>"\r\n]/.test(site.notificationFromName)))
    return "Notification From name must be 80 characters or fewer and contain no <, > or quotes.";
  if (!site.adminName?.trim()) return "Enter the administrator name.";
  if (!emailOk(site.adminEmail)) return "Enter a valid administrator email.";
  if (c.options?.seed === true && DEMO_EMAILS.has(site.adminEmail.trim().toLowerCase()))
    return `That administrator email (${site.adminEmail.trim().toLowerCase()}) is used by a demo-data account, so installing demo data would collide with your administrator account. Choose a different administrator email, or install without demo data.`;
  if (!site.adminPassword || site.adminPassword.length < 8) return "Administrator password must be at least 8 characters.";
  if (Buffer.byteLength(site.adminPassword, "utf8") > 72) return "Administrator password must be 72 bytes or fewer.";
  if (site.memberPassword && site.memberPassword.length < 8) return "Member password must be at least 8 characters, or leave it blank.";
  if (site.memberPassword && Buffer.byteLength(site.memberPassword, "utf8") > 72) return "Member password must be 72 bytes or fewer.";
  if (site.siteName.trim().length > 200 ||
      site.adminName.trim().length > 120 || site.adminEmail.length > 254)
    return "Site/admin name or email is too long.";
  if (!validPort(site.port)) return "Enter a valid app port (a whole number from 1 to 65535).";
  if (!["upload", "townhall"].includes(logo?.mode)) return "Choose a logo: upload your own, or select the TownHall logo.";
  if (logo.mode === "upload" && !logo.dataUrl) return "Choose a logo file, or select the TownHall logo.";
  const headers = ["logo-left", "centered-logo", "stacked", "logo-right"];
  const footers = ["standard", "columns", "centered", "minimal"];
  if (!headers.includes(c.layout?.header)) return "Choose a header layout.";
  if (!footers.includes(c.layout?.footer)) return "Choose a footer layout.";
  if (typeof c.options?.seed !== "boolean" || c.options?.demoDataAnswered !== true) return "Please answer: install demo data — yes or no?";
  // Seeding replaces whatever TownHall data is already in the
  // database, so it needs an explicit confirmation, not just "yes".
  if (c.options.seed === true && c.options.confirmDemoWipe !== true)
    return "Please confirm you understand demo data replaces existing TownHall data in this database (tick the confirmation box in the Options step), or choose not to install demo data.";
  // Zoom: all three keys or none, with length caps (mirrors
  // scripts/apply-install-settings.mjs ZOOM_LIMITS). A partial set
  // would store a Zoom config that can never authenticate.
  const zoom = [c.options?.zoomAccountId, c.options?.zoomClientId, c.options?.zoomClientSecret]
    .map((v) => String(v || "").trim());
  const zoomGiven = zoom.filter(Boolean).length;
  if (zoomGiven !== 0 && zoomGiven !== 3)
    return "Zoom needs all three of account ID, client ID and client secret, or leave all three blank.";
  if (zoom[0].length > 128) return "Zoom account ID must be 128 characters or fewer.";
  if (zoom[1].length > 128) return "Zoom client ID must be 128 characters or fewer.";
  if (zoom[2].length > 512) return "Zoom client secret must be 512 characters or fewer.";
  // The production build is mandatory (see install()): an install
  // that skips it would lock itself without a .next build to serve,
  // so options.build is accepted for compatibility and ignored.
  return "";
}

const LOGO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg", "image/webp": "webp", "image/gif": "gif" };
/** SVG logo screening — mirrors lib/svg-check.ts exactly
 *  (2026-12-30 audit: namespaced tags, <listener>, any DOCTYPE,
 *  CDATA, processing instructions and &tab;/&newline; entities
 *  were missing here). Reject, never scrub. */
export function svgLogoOk(buf) {
  const raw = buf.toString("utf8");
  if (!/<svg[\s>]/i.test(raw.slice(0, 4096))) return false;
  const text = raw
    .replace(/&#x([0-9a-fA-F]+);?/g, (_m, h) => {
      const n = parseInt(h, 16);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/&#(\d+);?/g, (_m, d) => {
      const n = parseInt(d, 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/&colon;/gi, ":").replace(/&sol;/gi, "/")
    .replace(/&tab;/gi, "\t").replace(/&newline;/gi, "\n");
  if (/<\s*(?:[A-Za-z_][\w.-]*:)?(script|style|foreignObject|iframe|object|embed|form|a[\s>]|animate|set|handler|listener)/i.test(text)) return false;
  if (/\son\w+\s*=/i.test(text)) return false;
  if (/(javascript|vbscript|data)\s*:/i.test(text)) return false;
  if (/@import|url\s*\(/i.test(text)) return false;
  if (/<!ENTITY|<!DOCTYPE|<!\[CDATA|<!ATTLIST|<!ELEMENT/i.test(text)) return false;
  if (/<\?xml-stylesheet/i.test(text)) return false;
  for (const m of text.matchAll(/(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const v = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (v && !v.startsWith("#")) return false;
  }
  return true;
}

export function saveLogo(logo) {
  const dir = path.join(ROOT, "public", "uploads", "logo");
  fs.mkdirSync(dir, { recursive: true });
  if (logo.mode === "upload") {
    const m = /^data:([^;]+);base64,(.+)$/.exec(logo.dataUrl || "");
    if (!m || !LOGO_TYPES[m[1]]) throw new Error("Logo must be a PNG, JPG, SVG, WebP or GIF image.");
    let buf = Buffer.from(m[2], "base64");
    if (buf.length > 5 * 1024 * 1024) throw new Error("Logo is larger than 5 MB.");
    if (m[1] === "image/svg+xml") {
      if (!svgLogoOk(buf)) {
        throw new Error("That SVG logo contains scripts or external links and was rejected. Use a clean SVG, PNG or JPG.");
      }
    } else {
      const sig = {
        "image/png": buf.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])),
        "image/jpeg": buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
        "image/gif": /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("ascii")),
        "image/webp": buf.subarray(0,4).toString("ascii") === "RIFF" && buf.subarray(8,12).toString("ascii") === "WEBP",
      }[m[1]];
      if (!sig) throw new Error("That logo file does not match its image type.");
    }
    // Content-hash suffix: uploaded logos are served with immutable
    // caching, so a fixed filename would keep showing the previous
    // logo after a reinstall with a different one. Same content
    // keeps the same name; different content gets a new URL.
    const hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
    const file = `installer-logo-${hash}.${LOGO_TYPES[m[1]]}`;
    fs.writeFileSync(path.join(dir, file), buf);
    return `/uploads/logo/${file}`;
  }
  // Default logo = the promotional townhall.software logo shipped
  // with the app (public/images/app-logo.svg); nothing to copy.
  return "/images/app-logo.svg";
}

export function envQuote(v) {
  // Quote a value for .env so @next/env/dotenv reads back exactly
  // what was written. dotenv only unescapes \$ (plus \n/\r inside
  // double quotes), so escaping \\, \" or \` the way a shell would
  // corrupts the value with literal backslashes. Instead pick a
  // quote character the value does not contain and escape only $
  // (which dotenv would otherwise expand as a variable reference).
  const s = String(v);
  const escapeDollar = (t) => t.replace(/\$/g, "\\$");
  if (!/[\\"`\n\r]/.test(s)) return '"' + escapeDollar(s) + '"';
  if (!/['\n\r]/.test(s)) return "'" + escapeDollar(s) + "'";
  if (!/[`\n\r]/.test(s)) return "`" + escapeDollar(s) + "`";
  // Legacy fallback: the value contains every quote kind and/or a
  // newline, so no clean quoting exists. Double-quote it, escaping
  // $ and encoding newlines as \n/\r (which dotenv does expand
  // back inside double quotes) and " as \".
  return '"' + escapeDollar(s)
    .replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/"/g, '\\"') + '"';
}
const hostOk = (v) => /^[A-Za-z0-9._-]+$/.test(v || "") && !String(v).startsWith("-");
/** Blank is allowed; otherwise a real hostname: dot-separated labels
 *  of letters/numbers/hyphens, no label starting or ending with a
 *  hyphen, no leading/trailing dot, alphabetic TLD. */
export function domainOk(v) {
  if (!v) return true;
  const domain = String(v).trim();
  if (domain.length > 253 || domain !== v) return false;
  const labels = domain.split(".");
  if (labels.length < 2) return false;
  if (!labels.every((l) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(l)))
    return false;
  return /^[A-Za-z]{2,63}$/.test(labels[labels.length - 1]);
}

/** Parse an existing .env into a Map of name -> { line, value },
 *  keeping the raw line (for carry-over) and the unquoted value
 *  (for reusing encryption keys). Last occurrence wins, matching
 *  dotenv. Unquoting mirrors envQuote: \$ is a literal $, and
 *  \n/\r expand only inside double quotes. */
export function parseExistingEnv(text) {
  const entries = new Map();
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(rawLine);
    if (!m) continue;
    const [, name, rest] = m;
    let value = rest.trim();
    const quoted = /^"([\s\S]*)"$/.exec(value) || /^'([\s\S]*)'$/.exec(value) || /^`([\s\S]*)`$/.exec(value);
    if (quoted) {
      value = quoted[1].replace(/\\\$/g, "$");
      if (rest.trim().startsWith('"'))
        value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\"/g, '"');
    } else {
      // Unquoted: drop a trailing comment the way dotenv does.
      value = value.replace(/\s+#.*$/, "").replace(/\\\$/g, "$");
    }
    entries.set(name, { line: rawLine.trim(), value });
  }
  return entries;
}

function readExistingEnv() {
  try { return parseExistingEnv(fs.readFileSync(path.join(ROOT, ".env"), "utf8")); }
  catch { return new Map(); }
}

// Operator settings a reinstall must not silently drop: mail
// transport and the site URL are configured outside the wizard, so
// their existing .env lines are carried over verbatim.
const PRESERVED_ENV_KEYS = [
  "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_SECURE",
  "MAIL_FROM", "MAIL_FROM_NAME", "SITE_URL",
  // APP_URL is only written by the wizard when a domain was
  // entered (buildEnvLines), so a preserved APP_URL fills the gap
  // on a no-domain reinstall instead of being silently dropped;
  // HOSTNAME / sendmail path are operator settings the wizard
  // never asks about.
  "APP_URL", "HOSTNAME", "TOWNHALL_SENDMAIL_PATH",
  // A dedicated Mailchimp encryption key, when the operator set
  // one, encrypts the stored Mailchimp API key; dropping it on
  // reinstall would make that key undecryptable (the fallback
  // Zoom/TOTP key is a different value). Never generate one here:
  // a fresh dedicated key would likewise orphan a key stored
  // under the fallback.
  "MAILCHIMP_CONFIG_ENCRYPTION_KEY",
  // Marketplace API key verification settings (Admin > Templates /
  // Plugins). The default Marketplace URL needs no setting; preserve
  // operator overrides across reinstalls. Demo mode is deliberately
  // NOT preserved: a reinstall returns to live verification.
  "MARKETPLACE_API_URL", "MARKETPLACE_API_TIMEOUT_MS",
  "TOWNHALL_PACKAGE_STORAGE_DIR",
];

/** .env lines for a graphical install. APP_URL (the trusted origin
 *  email links are built from) is written only when a domain was
 *  entered; without it the app falls back to the request Host header
 *  until an operator sets APP_URL, which the finish screen warns
 *  about. Zoom/TOTP keys are independent random values, unless
 *  install() passes back the keys already in .env (rotating them
 *  would make stored Zoom/TOTP secrets undecryptable).
 *  preservedLines (existing SMTP/MAIL/SITE_URL lines) are appended
 *  unless the wizard writes that key itself. */
export function buildEnvLines({ dbUrl, site, memberPassword, zoomKey, totpKey, preservedLines = [] }) {
  const basePath = normalizeBasePath(site.basePath) || "";
  const lines = [
    "# Written by the TownHall graphical installer. Never commit this file.",
    "NODE_ENV=production",
    `DATABASE_URL=${envQuote(dbUrl)}`,
    `PORT=${Number(site.port)}`,
    `TOWNHALL_DOMAIN=${envQuote(site.domain || "")}`,
    `TOWNHALL_BASE_PATH=${envQuote(basePath)}`,
  ];
  if (site.domain) lines.push(`APP_URL=${envQuote(`https://${site.domain}${basePath}`)}`);
  lines.push(
    `SEED_ADMIN_EMAIL=${envQuote(site.adminEmail.toLowerCase())}`,
    `SEED_ADMIN_PASSWORD=${envQuote(site.adminPassword)}`,
    `SEED_MEMBER_PASSWORD=${envQuote(memberPassword)}`,
    `ZOOM_CONFIG_ENCRYPTION_KEY=${envQuote(zoomKey)}`,
    `TOTP_ENCRYPTION_KEY=${envQuote(totpKey)}`,
  );
  const written = new Set(lines.map((line) => /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(line)?.[1]).filter(Boolean));
  for (const line of preservedLines) {
    const name = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(line)?.[1];
    if (name && !written.has(name)) { lines.push(line); written.add(name); }
  }
  return lines;
}

/** Remove the install-time seed passwords from .env. Runs in a
 *  finally block so a failed install does not leave them behind
 *  either. */
function scrubSeedPasswords() {
  try {
    const envPath = path.join(ROOT, ".env");
    const kept = fs.readFileSync(envPath, "utf8").split(/\r?\n/)
      .filter((line) => !/^SEED_(ADMIN|MEMBER)_PASSWORD=/.test(line));
    fs.writeFileSync(envPath, kept.join("\n"), { mode: 0o600 });
    try { fs.chmodSync(envPath, 0o600); } catch { /* windows */ }
  } catch { /* .env may not have been written yet */ }
}

/** Move an existing .env OUTSIDE the app root while npm ci runs
 *  (2026-12-30 audit): the new .env is already written only after
 *  npm ci, but on a reinstall the OLD .env sat in the root where
 *  dependency lifecycle scripts could read its secrets. Returns a
 *  restore function: call with true once the new .env is written
 *  (the stashed copy is deleted), or false to put the old .env
 *  back (npm ci failed). Exported for tests with an explicit root. */
export function hideExistingEnv(root = ROOT) {
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return () => {};
  const stash = path.join(os.tmpdir(),
    `townhall-env-${crypto.randomBytes(12).toString("hex")}`);
  try {
    fs.renameSync(envPath, stash);
  } catch {
    // Cross-device tmpdir: copy with owner-only mode, then remove.
    fs.copyFileSync(envPath, stash);
    try { fs.chmodSync(stash, 0o600); } catch { /* windows */ }
    fs.unlinkSync(envPath);
  }
  let settled = false;
  return (discard) => {
    if (settled) return;
    settled = true;
    try {
      if (discard) fs.unlinkSync(stash);
      else {
        try { fs.renameSync(stash, envPath); }
        catch {
          fs.copyFileSync(stash, envPath);
          try { fs.chmodSync(envPath, 0o600); } catch { /* windows */ }
          fs.unlinkSync(stash);
        }
      }
    } catch { /* best effort: never mask the install result */ }
  };
}

async function install(c) {
  if (!acquireInstallLock())
    throw new Error("Another TownHall installation is already running on this server (.townhall-installing exists). Wait for it to finish; if it crashed more than 2 hours ago the lock is treated as stale, or delete .townhall-installing on the server and try again.");
  try {
  const { database: db, site, logo, options } = c;
  const memberPassword = site.memberPassword || rand(12);
  // Read any existing .env BEFORE overwriting it: encryption keys
  // already in use must be reused, never rotated (stored Zoom and
  // TOTP secrets would become undecryptable), and operator mail /
  // site-URL settings the wizard does not ask about are carried
  // over instead of being silently dropped on a reinstall.
  const existingEnv = readExistingEnv();
  // Independent keys: sharing one value would let a leak of either
  // decrypt both the Zoom secret and members' TOTP secrets.
  const zoomKey = existingEnv.get("ZOOM_CONFIG_ENCRYPTION_KEY")?.value || rand(32);
  const totpKey = existingEnv.get("TOTP_ENCRYPTION_KEY")?.value || rand(32);
  const preservedLines = PRESERVED_ENV_KEYS
    .filter((name) => existingEnv.has(name))
    .map((name) => existingEnv.get(name).line);
  const dbUrl = `mysql://${encodeURIComponent(db.user)}:${encodeURIComponent(db.password)}@${db.host}:${Number(db.port) || 3306}/${db.name}` +
    (db.ssl === true ? "?sslaccept=strict" : "");
  for (const s of [site.adminPassword, memberPassword, db.password,
    options.zoomClientSecret, zoomKey, totpKey, dbUrl,
    encodeURIComponent(db.password),
    existingEnv.get("SMTP_PASS")?.value,
    existingEnv.get("MAILCHIMP_CONFIG_ENCRYPTION_KEY")?.value])
    registerSecret(s);
  job.warnings = (site.domain || existingEnv.get("APP_URL")?.value) ? [] : [
    "No domain was entered, so APP_URL was not written to .env. " +
    "Until you set APP_URL=https://yourdomain.com (plus your application path, if any) in .env and restart, " +
    "links in notification and password-reset emails are built from the incoming request's Host header, " +
    "which a visitor can spoof. Set APP_URL before inviting members.",
  ];

  const step = (percent, current) => { job.percent = percent; job.current = current; log(`— ${current}`); };

  step(5, "Preparing configuration (.env is written after packages install)");
  // Zoom keys are NOT written to .env (the secret would sit there in
  // plaintext and nothing reads it): applySettings stores them in
  // ZoomConfig with the secret AES-256-GCM encrypted, like the
  // Admin > Settings > Zoom form.
  const envContent =
    buildEnvLines({ dbUrl, site, memberPassword, zoomKey, totpKey, preservedLines }).join("\n") + "\n";

  try {
    step(12, logo.mode === "upload" ? "Saving your logo" : "Using the TownHall logo");
    const logoUrl = saveLogo(logo);

    step(20, "Checking the database connection");
    const t = await testDatabase(db);
    log(t.message);

    step(35, "Installing packages (npm ci) — this can take a few minutes");
    // --include=dev: prisma, tsx and typescript are devDependencies
    // and the migration/seed/build steps below need them, even when
    // the panel runs this process with NODE_ENV=production.
    if (!fs.existsSync(path.join(ROOT, "package-lock.json")))
      throw new Error("package-lock.json is missing, so packages cannot be installed exactly as tested. Restore it from the TownHall download and run the installer again.");
    // Hide any existing .env outside the app root for the whole
    // npm ci, and write the new .env only after it: dependency
    // lifecycle scripts must not read either file's secrets. On
    // failure the old .env goes back exactly where it was.
    const restoreEnv = hideExistingEnv();
    try {
      await run("npm", ["ci", "--include=dev"]);
    } catch (e) {
      restoreEnv(false);
      throw e;
    }
    try {
      fs.writeFileSync(path.join(ROOT, ".env"), envContent, { mode: 0o600 });
      try { fs.chmodSync(path.join(ROOT, ".env"), 0o600); } catch { /* windows */ }
    } catch (e) {
      restoreEnv(false);
      throw e;
    }
    restoreEnv(true);

    step(55, "Creating database tables (Prisma migrations)");
    // Existing databases recorded migrations 0-9 under unpadded names;
    // rename those records first (no-op on a fresh database).
    // DATABASE_URL is passed explicitly: the shim's own .env parsing
    // cannot unescape the quoted value written above.
    await run("node", ["scripts/rename-legacy-migrations.mjs"], { env: { DATABASE_URL: dbUrl } });
    await run("npx", ["prisma", "migrate", "deploy"], { env: { DATABASE_URL: dbUrl } });

    if (options.seed) {
      step(68, "Installing demo data (seed)");
      await run("npm", ["run", "db:seed"], {
        env: { DATABASE_URL: dbUrl, SEED_ADMIN_EMAIL: site.adminEmail.toLowerCase(), SEED_ADMIN_PASSWORD: site.adminPassword, SEED_MEMBER_PASSWORD: memberPassword },
      });
    }

    step(76, "Applying site name, company name, logo and administrator");
    await applySettings({ site, logoUrl, layout: c.layout, options, zoomKey, dbUrl });

    // Mandatory: without a production build there is no .next for
    // `npm start` to serve, and the install markers would then lock the
    // wizard out of fixing it. There is no opt-out.
    step(86, "Building TownHall for production (npm run build)");
    await run("npm", ["run", "build"], { env: { NODE_ENV: "production" } });

    step(95, "Writing deploy files (systemd / nginx / Caddy)");
    writeDeploy(site);

    // Both markers, mirroring the CLI installers, so either
    // installer recognises the other's install as already-installed.
    fs.writeFileSync(LOCK, JSON.stringify({ installedAt: new Date().toISOString(), domain: site.domain || "", basePath: normalizeBasePath(site.basePath) || "", port: Number(site.port) }, null, 2) + "\n");
    fs.writeFileSync(CLI_LOCK, "");
    job.percent = 100; job.current = "Done"; job.state = "done";
    job.adminEmail = site.adminEmail.toLowerCase(); job.port = Number(site.port); job.domain = site.domain || ""; job.basePath = normalizeBasePath(site.basePath) || "";
    for (const warning of job.warnings) log(`WARNING: ${warning}`);
    log("Installation complete. Installer locked (install.lock + .townhall-installed).");
    // Retire the private link that ran this install.
    rotateInstallerToken();
  } finally {
    scrubSeedPasswords();
  }
  } finally {
    releaseInstallLock();
  }
}

// Runs after npm ci + migrations, using the app's own Prisma client
// via the shared scripts/apply-install-settings.mjs (the CLI
// installers call the same script; see its header for the env
// contract). It also creates the full default SiteSettings on a
// no-demo-data install, so seeded and unseeded sites match. A Zoom
// upsert failure inside it exits non-zero and fails this step
// visibly in the log — it is never swallowed.
async function applySettings({ site, logoUrl, layout, options, zoomKey, dbUrl }) {
  const env = {
    DATABASE_URL: dbUrl,
    INSTALL_MODE: "first",
    INSTALL_ADMIN_NAME: site.adminName,
    INSTALL_ADMIN_EMAIL: site.adminEmail.toLowerCase(),
    INSTALL_ADMIN_PASSWORD: site.adminPassword,
    INSTALL_SITE_NAME: site.siteName,
    INSTALL_COMPANY_NAME: site.companyName,
    INSTALL_LOGO_URL: logoUrl,
    INSTALL_HEADER_LAYOUT: layout.header,
    INSTALL_FOOTER_LAYOUT: layout.footer,
    INSTALL_NOTIFICATION_FROM_EMAIL: (site.notificationFromEmail || "").trim().toLowerCase(),
    INSTALL_NOTIFICATION_FROM_NAME: (site.notificationFromName || "").trim(),
    INSTALL_ZOOM_ACCOUNT_ID: (options?.zoomAccountId || "").trim(),
    INSTALL_ZOOM_CLIENT_ID: (options?.zoomClientId || "").trim(),
    INSTALL_ZOOM_CLIENT_SECRET: (options?.zoomClientSecret || "").trim(),
    ZOOM_CONFIG_ENCRYPTION_KEY: zoomKey,
  };
  if (STUB) {
    // Non-secret summary only, so a stubbed run still proves the
    // wiring (notification From, layouts, Zoom all-or-none).
    log(`[stub] apply settings via scripts/apply-install-settings.mjs ` +
      `(mode=first, logo=${logoUrl}, header=${layout.header}, footer=${layout.footer}, ` +
      `notificationFrom=${env.INSTALL_NOTIFICATION_FROM_EMAIL || "(none)"}, ` +
      `zoom=${env.INSTALL_ZOOM_ACCOUNT_ID ? "provided" : "none"})`);
    return;
  }
  await run("node", ["scripts/apply-install-settings.mjs"], { env });
}

export function writeDeploy(site) {
  const dir = path.join(ROOT, "deploy");
  fs.mkdirSync(dir, { recursive: true });
  const port = Number(site.port), domain = site.domain || "townhall.example.org";
  const basePath = normalizeBasePath(site.basePath) || "";
  // systemd needs an absolute ExecStart; npm is not always in
  // /usr/bin (nvm, panel Node installs), so resolve it from PATH.
  const npmPath = which("npm") || "/usr/bin/npm";
  // systemd escaping: % is a specifier, spaces split arguments,
  // newlines would inject directives. Never emit User=root.
  const sd = (v) => String(v).replace(/[%\r\n]/g, (c) => c === "%" ? "%%" : " ");
  const serviceUser = /^[A-Za-z0-9._-]+$/.test(process.env.USER || "") &&
    process.env.USER !== "root" ? process.env.USER : "www-data";
  fs.writeFileSync(path.join(dir, "townhall.service"), `[Unit]
Description=TownHall
After=network.target

[Service]
Type=simple
WorkingDirectory=${sd(ROOT)}
ExecStart="${sd(npmPath)}" start
Environment=NODE_ENV=production
Environment=PORT=${port}
Environment=HOSTNAME=127.0.0.1
${basePath ? `Environment=TOWNHALL_BASE_PATH=${basePath}\n` : ""}Restart=on-failure
User=${serviceUser}
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=${sd(ROOT)}

[Install]
WantedBy=multi-user.target
`);
  // proxy_pass WITHOUT a URI part forwards the original path
  // unchanged, prefix included — server.js strips the base path
  // itself, so the proxy must not strip it first. The exact-match
  // location sends the bare base path (no trailing slash) to the
  // slash form, which the prefix location alone would not match.
  const proxyHeaders = `        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;`;
  fs.writeFileSync(path.join(dir, "nginx.conf"), basePath ? `server {
    listen 80;
    server_name ${domain};
    client_max_body_size 64m;
    location = ${basePath} {
        return 308 ${basePath}/$is_args$args;
    }
    location ${basePath}/ {
        proxy_pass http://127.0.0.1:${port};
${proxyHeaders}
    }
}
# Then add HTTPS, e.g.: sudo certbot --nginx -d ${domain}
` : `server {
    listen 80;
    server_name ${domain};
    client_max_body_size 64m;
    location / {
        proxy_pass http://127.0.0.1:${port};
${proxyHeaders}
    }
}
# Then add HTTPS, e.g.: sudo certbot --nginx -d ${domain}
`);
  // handle (not handle_path): handle_path strips the matched prefix
  // before proxying, but server.js expects the full base path. The
  // exact handle forwards the bare base path too, so server.js can
  // redirect it to the trailing-slash form.
  fs.writeFileSync(path.join(dir, "Caddyfile"), basePath
    ? `${domain} {\n    handle ${basePath} {\n        reverse_proxy 127.0.0.1:${port}\n    }\n    handle ${basePath}/* {\n        reverse_proxy 127.0.0.1:${port}\n    }\n}\n`
    : `${domain} {\n    reverse_proxy 127.0.0.1:${port}\n}\n`);
}

function send(res, code, body, type = "application/json", extraHeaders = {}) {
  res.writeHead(code, {
    ...extraHeaders,
    "content-type": type, "cache-control": "no-store",
    "x-content-type-options": "nosniff", "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0, settled = false, tooLarge = false;
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      // Over the cap: keep draining but discard, so the wizard
      // gets a clean 413 response. Destroying the socket here
      // reset the connection with no status or message at all.
      if (size > 8 * 1024 * 1024) { tooLarge = true; chunks.length = 0; }
      else if (!tooLarge) chunks.push(chunk);
    });
    req.on("end", () => { if (settled) return; settled = true;
      if (tooLarge) {
        const err = new Error("Request too large (8 MB maximum — a logo file must be 5 MB or smaller).");
        err.statusCode = 413;
        return reject(err);
      }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch { reject(new Error("Invalid JSON.")); } });
    req.on("error", reject);
  });
}

const authAttempts = new Map();
function tokenMatches(candidate, against = TOKEN) {
  if (!candidate || !against) return false;
  const a = Buffer.from(String(candidate));
  const b = Buffer.from(against);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export { tokenMatches };

function cookieToken(req) {
  const match = /(?:^|;\s*)th_installer=([^;]+)/.exec(req.headers.cookie || "");
  if (!match) return "";
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

function installerCookieHeader(req) {
  const secure = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https" ||
    Boolean(process.env.TOWNHALL_DOMAIN);
  return `th_installer=${encodeURIComponent(TOKEN)}; Path=${BASE_PATH}/install; HttpOnly; SameSite=Strict; Max-Age=86400${secure ? "; Secure" : ""}`;
}

export async function installerHandler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const queryToken = url.searchParams.get("token");
  // Query token is only for the initial /install exchange into a
  // cookie; APIs require the cookie/header so the token does not
  // ride in API URLs (proxy/browser logs).
  const isApi = url.pathname.startsWith("/install/api/") || url.pathname.startsWith("/api/");
  const isStatusPath = url.pathname === "/install/api/status" || url.pathname === "/api/status";
  // The retired (pre-rotation) token may only read the status of
  // the install it just completed — the wizard finish screen —
  // and only while the markers say installed. It can never start
  // another install, even if the markers are deleted.
  const retiredStatusAuth = isStatusPath && isInstalled() &&
    job.state === "done" &&
    (tokenMatches(req.headers["x-installer-token"], RETIRED_TOKEN) ||
     tokenMatches(cookieToken(req), RETIRED_TOKEN));
  const authed = retiredStatusAuth ||
    tokenMatches(req.headers["x-installer-token"]) ||
    tokenMatches(cookieToken(req)) || (!isApi && tokenMatches(queryToken));
  if (authAttempts.size > 1000) {
    const now = Date.now();
    for (const [ip, rec] of authAttempts) if (rec.resetAt <= now) authAttempts.delete(ip);
    // Still oversized (many distinct IPs inside the window): evict
    // the oldest entries so the map itself cannot grow unbounded.
    while (authAttempts.size > 1000) {
      const oldest = authAttempts.keys().next().value;
      if (oldest === undefined) break;
      authAttempts.delete(oldest);
    }
  }
  if (!authed && (url.pathname.startsWith("/install") || url.pathname.startsWith("/api/"))) {
    const ip = req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const rec = authAttempts.get(ip);
    if (!rec || rec.resetAt <= now) authAttempts.set(ip, { count: 1, resetAt: now + 15 * 60_000 });
    else if (++rec.count > 30) return send(res, 429, { error: "Too many installer attempts. Wait 15 minutes and use the full private link." });
  }
  // Once installed (either marker), every installer API (including
  // test-db) is dead, even for a holder of the old token.
  // Status stays readable (token required below) so the wizard can
  // show its finish screen after the markers are written.
  const isStatus = url.pathname === "/install/api/status" || url.pathname === "/api/status";
  if (!isStatus && isInstalled() && (url.pathname.startsWith("/install/api/") || url.pathname.startsWith("/api/"))) {
    return send(res, 409, { error: "TownHall is already installed (an install marker — install.lock or .townhall-installed — exists). The installer is locked." });
  }
  try {
    if (url.pathname === "/" || url.pathname === "/index.html") {
      // Exchange a query token for an HttpOnly cookie immediately so it
      // does not linger in the address bar, history or proxy logs.
      const headers = { location: BASE_PATH + "/install", "cache-control": "no-store", "referrer-policy": "no-referrer" };
      if (tokenMatches(queryToken)) headers["set-cookie"] = installerCookieHeader(req);
      res.writeHead(302, headers);
      return res.end();
    }
    if (url.pathname === "/install/") {
      // Canonicalise to /install (no trailing slash): the wizard's
      // relative URLs (install/api/…, install/townhall-logo.svg)
      // would resolve under /install/ and break. A query token is
      // still exchanged for the cookie, and an already-authed
      // cookie request redirects the same way.
      const headers = { location: BASE_PATH + "/install", "cache-control": "no-store", "referrer-policy": "no-referrer" };
      if (tokenMatches(queryToken)) headers["set-cookie"] = installerCookieHeader(req);
      res.writeHead(302, headers);
      return res.end();
    }
    if (url.pathname === "/install") {
      if (tokenMatches(queryToken)) {
        res.writeHead(302, {
          location: BASE_PATH + "/install", "cache-control": "no-store", "referrer-policy": "no-referrer",
          "set-cookie": installerCookieHeader(req),
        });
        return res.end();
      }
      if (!authed) return send(res, 401, "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>TownHall Installer</title><meta name=\"theme-color\" content=\"#0d1b2e\"><style>body{margin:0;font-family:Poppins,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#f4f8fc;color:#16283c}.topbar{background:#0d1b2e;color:#cfe3f5;font-size:14px;padding:9px 22px}header{background:#fff;border-bottom:4px solid #80b0dc;padding:14px 22px}header img{width:min(230px,78vw);height:auto;max-height:54px;display:block}.hero{background:linear-gradient(115deg,#0d1b2e,#155282);color:#fff;padding:44px 22px 56px}.hero h1{margin:0;font-size:34px}.card{max-width:680px;margin:-32px auto 48px;background:#fff;border:1px solid #dbe7f3;border-radius:24px;padding:28px;box-shadow:0 24px 60px rgba(13,27,46,.14);line-height:1.65}code{background:#eaf4fc;padding:1px 5px;border-radius:5px}a{color:#155282}</style></head><body><div class=\"topbar\">Democratic governance for member organizations</div><header><img src=\"install/townhall-logo.svg?v=20261230\" alt=\"TownHall\"></header><section class=\"hero\"><h1>TownHall Installer</h1></section><main class=\"card\"><p>Open the full private installation link for your domain: <code>https://yourdomain.com/install?token=…</code> (with your own domain and the private token for your installation).</p></main></body></html>", "text/html");
      if (isInstalled()) return send(res, 200, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TownHall is already installed</title><meta name="theme-color" content="#0d1b2e"><style>body{margin:0;font-family:Poppins,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#f4f8fc;color:#16283c}.topbar{background:#0d1b2e;color:#cfe3f5;font-size:14px;padding:9px 22px}header{background:#fff;border-bottom:4px solid #80b0dc;padding:14px 22px}header img{width:min(230px,78vw);height:auto;max-height:54px;display:block}.hero{background:linear-gradient(115deg,#0d1b2e,#155282);color:#fff;padding:44px 22px 56px}.hero h1{margin:0;font-size:34px}.card{max-width:680px;margin:-32px auto 48px;background:#fff;border:1px solid #dbe7f3;border-radius:24px;padding:28px;box-shadow:0 24px 60px rgba(13,27,46,.14);line-height:1.65}code{background:#eaf4fc;padding:1px 5px;border-radius:5px}a{color:#155282}</style></head><body><div class="topbar">Democratic governance for member organizations</div><header><img src="install/townhall-logo.svg?v=20261230" alt="TownHall"></header><section class="hero"><h1>TownHall is already installed</h1></section><main class="card"><p>The installer is locked (an install marker — <code>install.lock</code> or <code>.townhall-installed</code> — exists) so it cannot be run again by accident. Delete both <code>install.lock</code> and <code>.townhall-installed</code> on the server only if you really want to reinstall.</p></main></body></html>`, "text/html");
      return send(res, 200, fs.readFileSync(path.join(HERE, "index.html"), "utf8"), "text/html; charset=utf-8");
    }
    if (url.pathname === "/install/townhall-logo.svg" || url.pathname === "/townhall-logo.svg" ||
        url.pathname === "/install/temp-logo.svg" || url.pathname === "/temp-logo.svg") {
      return send(res, 200, fs.readFileSync(path.join(HERE, "assets", "townhall-logo.svg"), "utf8"), "image/svg+xml");
    }
    if (!authed) return send(res, 401, { error: "Invalid installer token. Open the full private link: https://yourdomain.com/install?token=… with your own domain." });
    if ((url.pathname === "/install/api/requirements" || url.pathname === "/api/requirements")) {
      if (req.method !== "GET") return send(res, 405, { error: "Method not allowed." });
      return send(res, 200, requirements());
    }
    if ((url.pathname === "/install/api/status" || url.pathname === "/api/status")) {
      if (req.method !== "GET") return send(res, 405, { error: "Method not allowed." });
      // After a restart on an installed site there is no finish
      // screen to show: do not disclose log/admin email to a holder
      // of a stale token.
      if (isInstalled() && job.state === "idle")
        return send(res, 200, { state: "installed", percent: 100, current: "Installed", log: [], error: "", warnings: [], adminEmail: "", port: job.port, domain: "", basePath: job.basePath });
      return send(res, 200, { state: job.state, percent: job.percent, current: job.current, log: job.log, error: job.error, warnings: job.warnings, adminEmail: job.adminEmail, port: job.port, domain: job.domain, basePath: job.basePath });
    }
    if (req.method === "POST") {
      // CSRF: cookie is SameSite=Strict, but a same-site subdomain
      // could still POST; require a same-host Origin/Referer when
      // the browser sends one.
      const src = req.headers.origin || req.headers.referer;
      if (src) {
        let srcHost = "";
        try { srcHost = new URL(src).host.toLowerCase(); } catch { /* reject below */ }
        const hosts = [req.headers.host, String(req.headers["x-forwarded-host"] || "").split(",")[0]]
          .map((h) => String(h || "").trim().toLowerCase()).filter(Boolean);
        if (!srcHost || (hosts.length && !hosts.includes(srcHost)))
          return send(res, 403, { error: "Cross-origin request rejected." });
      }
      // Rate-limit the powerful POSTs even with a valid token
      // (test-db is a TCP/MySQL probe; install runs commands).
      const ip = req.socket?.remoteAddress || "unknown";
      const key = "post:" + ip;
      const now = Date.now();
      const rec = authAttempts.get(key);
      if (!rec || rec.resetAt <= now) authAttempts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
      else if (++rec.count > 60) return send(res, 429, { error: "Too many installer requests. Wait 15 minutes." });
    }
    if (req.method === "POST" && (url.pathname === "/install/api/test-db" || url.pathname === "/api/test-db")) {
      const body = await readBody(req);
      registerSecret(body.password);
      return send(res, 200, await testDatabase(body));
    }
    if (req.method === "POST" && (url.pathname === "/install/api/install" || url.pathname === "/api/install")) {
      if (isInstalled()) return send(res, 409, { error: "TownHall is already installed (an install marker — install.lock or .townhall-installed — exists). Delete both markers on the server to run the installer again." });
      if (job.state === "running") return send(res, 409, { error: "An installation is already running." });
      // Reserve the job synchronously, BEFORE awaiting the request
      // body: checking "running" and only setting it after readBody
      // let two concurrent POSTs both pass the check and install
      // over each other. A second POST now sees state "running"
      // and gets 409. Validation/read errors release the
      // reservation back to idle so the wizard can retry.
      Object.assign(job, { state: "running", percent: 0, current: "Starting…", log: [], error: "", warnings: [] });
      let started = false;
      try {
        const body = await readBody(req);
        const problem = validate(body);
        if (problem) {
          Object.assign(job, { state: "idle", percent: 0, current: "", error: "" });
          return send(res, 400, { error: problem });
        }
        if (isInstalled()) {
          Object.assign(job, { state: "idle", percent: 0, current: "", error: "" });
          return send(res, 409, { error: "TownHall is already installed (an install marker — install.lock or .townhall-installed — exists). Delete both markers on the server to run the installer again." });
        }
        started = true;
        install(body).catch((e) => {
          job.state = "failed"; job.error = redact(e.message || String(e)); job.current = "Failed";
          log(`ERROR: ${job.error}`);
        });
        return send(res, 202, { ok: true });
      } catch (e) {
        if (!started) Object.assign(job, { state: "idle", percent: 0, current: "", error: "" });
        throw e;
      }
    }
    return send(res, 404, { error: "Not found." });
  } catch (e) {
    return send(res, e.statusCode || 400, { error: redact(e.message || String(e)) });
  }
}

export function installerUrl() {
  const domain = process.env.TOWNHALL_DOMAIN || "yourdomain.com";
  return `https://${domain}${BASE_PATH}/install?token=${TOKEN}`;
}

export function startInstallerServer() {
  const server = http.createServer(installerHandler);
  server.headersTimeout = 30_000;
  server.requestTimeout = 120_000;
  server.listen(PORT, HOST, () => {
    console.log("");
    console.log("  TownHall graphical installer");
    console.log("  Open this URL in your browser (keep it private; replace");
    console.log("  yourdomain.com with your own domain):");
    console.log("    " + installerUrl());
    if (HOST !== "127.0.0.1" && HOST !== "localhost") {
      console.log("  WARNING: standalone installer is plain HTTP on " + HOST + ".");
      console.log("  Use it only behind your domain's HTTPS proxy, or set INSTALLER_HOST=127.0.0.1.");
    }
    console.log("");
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startInstallerServer();
}
