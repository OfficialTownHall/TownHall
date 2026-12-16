#!/usr/bin/env node
// TownHall graphical installer — no dependencies, Node >= 18.
// Served at https://yourdomain.com/install — or under a subpath such as
// https://yourdomain.com/townhall/demo/install when TOWNHALL_BASE_PATH
// is set (no port in the URL either way) — by the
// app entrypoint (server.js) behind your domain, or standalone via
// ./install-web.sh. It prints a token-protected /install URL.
// After a successful install it writes install.lock and refuses to run
// again until that file is deleted on the server.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROD = process.env.NODE_ENV === "production";
const ROOT = (!PROD && process.env.INSTALLER_ROOT)
  ? path.resolve(process.env.INSTALLER_ROOT)
  : path.resolve(HERE, "..");
const STUB = !PROD && process.env.INSTALLER_STUB === "1"; // test mode: no real commands
const TOKEN = process.env.INSTALLER_TOKEN && process.env.INSTALLER_TOKEN.length >= 32
  ? process.env.INSTALLER_TOKEN
  : crypto.randomBytes(24).toString("hex");
const HOST = process.env.INSTALLER_HOST || "0.0.0.0";
const PORT = Number(process.env.INSTALLER_PORT || process.env.PORT || 3000);
const LOCK = path.join(ROOT, "install.lock");
// Subpath installs (cPanel Application URL yourdomain.com/townhall/demo):
// server.js strips the prefix before this handler runs; redirects, the
// installer cookie and printed URLs must still carry it.
function normalizeBasePath(raw) {
  const v = String(raw || "").trim();
  if (!v || v === "/") return "";
  if (!/^\/[A-Za-z0-9._~\/-]+$/.test(v) || v.includes("..") || v.includes("//")) return null;
  return v.replace(/\/+$/, "");
}
const BASE_PATH = normalizeBasePath(process.env.TOWNHALL_BASE_PATH) || "";

const job = { state: "idle", percent: 0, current: "", log: [], error: "", adminEmail: "", port: 3000, domain: "", basePath: BASE_PATH };
let secrets = [];
function redact(s) {
  let out = String(s);
  for (const secret of secrets) if (secret && secret.length > 2) out = out.split(secret).join("••••••");
  return out;
}
function log(line) {
  for (const part of redact(line).split(/\r?\n/)) if (part.trim()) job.log.push(part.slice(0, 500));
  if (job.log.length > 400) job.log.splice(0, job.log.length - 400);
}
function which(cmd) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8" });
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
    const child = spawn(cmd, args, {
      cwd: ROOT, shell: process.platform === "win32",
      env: { ...process.env, ...(opts.env || {}) },
    });
    let out = ""; const capOut = (t) => { out = (out + t).slice(-200_000); };
    const timer = setTimeout(() => { child.kill("SIGTERM"); reject(new Error(`${cmd} timed out`)); }, opts.timeout || 15 * 60 * 1000);
    child.stdout.on("data", (d) => { capOut(d); log(d.toString()); });
    child.stderr.on("data", (d) => { capOut(d); log(d.toString()); });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 || opts.allowFail) resolve(out);
      else reject(new Error(`${cmd} ${args[0] || ""} failed (exit ${code}). See the log above.`));
    });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (n = 24) => crypto.randomBytes(n).toString("base64url");
const ident = (v) => /^[A-Za-z0-9_]+$/.test(v || "");
const emailOk = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v || "");

function requirements() {
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const npm = which("npm"), mysql = which("mysql");
  let disk = "unknown";
  try {
    const s = fs.statfsSync(ROOT);
    disk = `${(Number(s.bavail) * Number(s.bsize) / 1e9).toFixed(1)} GB free`;
  } catch { /* older Node */ }
  let writable = false;
  try { fs.accessSync(ROOT, fs.constants.W_OK); writable = true; } catch { /* no */ }
  return {
    locked: fs.existsSync(LOCK),
    items: [
      { name: "Node.js 18.18+", ok: nodeMajor >= 18, required: true, detail: `Node ${process.versions.node}` },
      { name: "npm", ok: !!npm, required: true, detail: npm ? versionOf("npm") : "npm not found in PATH" },
      { name: "MySQL 8 database server", ok: false, required: false, detail: "Required — you will enter its host, database, username and password in the Database step" },
      { name: "Outbound internet (npm downloads)", ok: true, required: false, detail: "Needed so npm can download packages during installation" },
      { name: "MySQL client (for testing external DB)", ok: !!mysql, required: false, detail: mysql ? versionOf("mysql") : "Not found — connection test falls back to a TCP check" },
      { name: "Disk space", ok: true, required: false, detail: disk },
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

async function testDatabase(db) {
  if (!db || !ident(db.name)) throw new Error("Database name may contain only letters, numbers and underscores.");
  if (STUB) return { message: `[stub] Database “${db.name}” connection OK.` };
  if (!db.host || !db.user || !db.password) throw new Error("Enter the database host, username and password.");
  if (!hostOk(db.host)) throw new Error("Database host may contain only letters, numbers, dots, hyphens and underscores.");
  if (/^[\s-]/.test(db.user)) throw new Error("Database username must not start with a space or hyphen.");
  const port = Number(db.port) || 3306;
  if (which("mysql")) {
    // Password goes via MYSQL_PWD, never on the command line / in logs.
    const env = { MYSQL_PWD: db.password };
    const args = ["-h", db.host, "-P", String(port), "-u", db.user, "-e",
      `CREATE DATABASE IF NOT EXISTS \`${db.name}\`; SELECT 1;`];
    const r = spawnSync("mysql", args, { encoding: "utf8", env: { ...process.env, ...env }, timeout: 15000 });
    if (r.status !== 0) {
      const err = redact((r.stderr || r.stdout || "MySQL connection failed").trim().split(/\r?\n/)[0]);
      throw new Error(`Could not connect / create the database: ${err}`);
    }
    return { message: `Connected to MySQL at ${db.host}:${port}. Database “${db.name}” exists (created if it was missing).` };
  }
  const reachable = await tcpCheck(db.host, port);
  if (!reachable) throw new Error(`Nothing answered at ${db.host}:${port}. Check the host, port and firewall.`);
  return { message: `${db.host}:${port} is reachable. No MySQL client is installed here, so the login itself will be verified by Prisma during installation — make sure database “${db.name}” exists and the user can use it.` };
}

function validate(c) {
  if (!c || typeof c !== "object") return "Invalid request.";
  const { database: db, site, logo } = c;
  if (!db || !ident(db.name)) return "Database name may contain only letters, numbers and underscores.";
  if (!db.host || !db.user || !db.password) return "Enter the database host, username and password.";
  if (!hostOk(db.host)) return "Database host may contain only letters, numbers, dots, hyphens and underscores.";
  if (/^[\s-]/.test(db.user)) return "Database username must not start with a space or hyphen.";
  if (!domainOk(site?.domain)) return "Enter a valid domain name, or leave it blank.";
  if (normalizeBasePath(site?.basePath) === null) return "Application path must look like /townhall/demo (letters, numbers, hyphens, underscores, slashes), or be left blank for a domain-root install.";
  if (!site?.siteName?.trim() || !site?.companyName?.trim()) return "Enter the site name and company name.";
  if (!site.adminName?.trim()) return "Enter the administrator name.";
  if (!emailOk(site.adminEmail)) return "Enter a valid administrator email.";
  if (!site.adminPassword || site.adminPassword.length < 8) return "Administrator password must be at least 8 characters.";
  if (site.memberPassword && site.memberPassword.length < 8) return "Member password must be at least 8 characters, or leave it blank.";
  if (!(Number(site.port) >= 1 && Number(site.port) <= 65535)) return "Enter a valid app port.";
  if (logo?.mode === "upload" && !logo.dataUrl) return "Choose a logo file, or select the temporary logo.";
  const headers = ["logo-left", "centered-logo", "stacked", "logo-right"];
  const footers = ["standard", "columns", "centered", "minimal"];
  if (!headers.includes(c.layout?.header)) return "Choose a header layout.";
  if (!footers.includes(c.layout?.footer)) return "Choose a footer layout.";
  if (typeof c.options?.seed !== "boolean" || c.options?.demoDataAnswered !== true) return "Please answer: install demo data — yes or no?";
  return "";
}

const LOGO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg", "image/webp": "webp", "image/gif": "gif" };
function saveLogo(logo) {
  const dir = path.join(ROOT, "public", "uploads", "logo");
  fs.mkdirSync(dir, { recursive: true });
  if (logo.mode === "upload") {
    const m = /^data:([^;]+);base64,(.+)$/.exec(logo.dataUrl || "");
    if (!m || !LOGO_TYPES[m[1]]) throw new Error("Logo must be a PNG, JPG, SVG, WebP or GIF image.");
    let buf = Buffer.from(m[2], "base64");
    if (buf.length > 5 * 1024 * 1024) throw new Error("Logo is larger than 5 MB.");
    if (m[1] === "image/svg+xml") {
      const text = buf.toString("utf8");
      // Reject (do not try to scrub) anything executable or external:
      // unquoted event handlers and foreignObject bypass naive scrubbing.
      if (!/<svg[\s>]/i.test(text.slice(0, 4096)) ||
          /<\s*(script|style|foreignObject|iframe|object|embed|form|a[\s>])/i.test(text) ||
          /@import|url\s*\(/i.test(text) ||
          /\son\w+\s*=/i.test(text) ||
          /(javascript|vbscript|data)\s*:/i.test(text) ||
          /(?:href|src|xlink:href)\s*=\s*(?:["']\s*)?(?:https?:)?\/\//i.test(text) ||
          /<!ENTITY|<!DOCTYPE[^>]*\[/i.test(text)) {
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
    const file = `installer-logo.${LOGO_TYPES[m[1]]}`;
    fs.writeFileSync(path.join(dir, file), buf);
    return `/uploads/logo/${file}`;
  }
  fs.copyFileSync(path.join(HERE, "assets", "temp-logo.svg"), path.join(dir, "temp-logo.svg"));
  return "/uploads/logo/temp-logo.svg";
}

function envQuote(v) {
  // Escape every character dotenv treats specially inside double
  // quotes, including newlines (which would otherwise inject extra
  // environment variables into .env).
  return '"' + String(v)
    .replace(/\\/g, "\\\\").replace(/"/g, '\\"')
    .replace(/\$/g, "\\$").replace(/`/g, "\\`")
    .replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"';
}
const hostOk = (v) => /^[A-Za-z0-9._-]+$/.test(v || "") && !String(v).startsWith("-");
const domainOk = (v) => !v || (/^[A-Za-z0-9.-]+$/.test(v) && v.includes(".") && !v.startsWith("-") && !v.includes(".."));

async function install(c) {
  const { database: db, site, logo, options } = c;
  const memberPassword = site.memberPassword || rand(12);
  const zoomKey = rand(32);
  const dbUrl = `mysql://${encodeURIComponent(db.user)}:${encodeURIComponent(db.password)}@${db.host}:${Number(db.port) || 3306}/${db.name}`;
  secrets.push(site.adminPassword, memberPassword, db.password, options.zoomClientSecret, zoomKey, dbUrl);

  const step = (percent, current) => { job.percent = percent; job.current = current; log(`— ${current}`); };

  step(5, "Writing configuration (.env)");
  const lines = [
    "# Written by the TownHall graphical installer. Never commit this file.",
    `DATABASE_URL=${envQuote(dbUrl)}`,
    `PORT=${Number(site.port)}`,
    `TOWNHALL_DOMAIN=${envQuote(site.domain || "")}`,
    `TOWNHALL_BASE_PATH=${envQuote(normalizeBasePath(site.basePath) || "")}`,
    `SEED_ADMIN_EMAIL=${envQuote(site.adminEmail.toLowerCase())}`,
    `SEED_ADMIN_PASSWORD=${envQuote(site.adminPassword)}`,
    `SEED_MEMBER_PASSWORD=${envQuote(memberPassword)}`,
    `ZOOM_CONFIG_ENCRYPTION_KEY=${envQuote(zoomKey)}`,
    `TOTP_ENCRYPTION_KEY=${envQuote(zoomKey)}`,
  ];
  if (options.zoomAccountId || options.zoomClientId || options.zoomClientSecret) {
    lines.push("# Zoom keys from the installer — also enter them in Admin → Settings → Zoom.",
      `ZOOM_ACCOUNT_ID=${envQuote(options.zoomAccountId || "")}`,
      `ZOOM_CLIENT_ID=${envQuote(options.zoomClientId || "")}`,
      `ZOOM_CLIENT_SECRET=${envQuote(options.zoomClientSecret || "")}`);
  }
  fs.writeFileSync(path.join(ROOT, ".env"), lines.join("\n") + "\n", { mode: 0o600 });
  try { fs.chmodSync(path.join(ROOT, ".env"), 0o600); } catch { /* windows */ }

  step(12, logo.mode === "upload" ? "Saving your logo" : "Saving the temporary logo");
  const logoUrl = saveLogo(logo);

  step(20, "Checking the database connection");
  const t = await testDatabase(db);
  log(t.message);

  step(35, "Installing packages (npm ci) — this can take a few minutes");
  await run("npm", fs.existsSync(path.join(ROOT, "package-lock.json")) ? ["ci"] : ["install"]);

  step(55, "Creating database tables (Prisma migrations)");
  await run("npx", ["prisma", "migrate", "deploy"]);

  if (options.seed) {
    step(68, "Installing demo data (seed)");
    await run("npm", ["run", "db:seed"], {
      env: { SEED_ADMIN_EMAIL: site.adminEmail.toLowerCase(), SEED_ADMIN_PASSWORD: site.adminPassword, SEED_MEMBER_PASSWORD: memberPassword },
    });
  }

  step(76, "Applying site name, company name, logo and administrator");
  await applySettings({ site, logoUrl, layout: c.layout });

  if (options.build) {
    step(86, "Building TownHall for production (npm run build)");
    await run("npm", ["run", "build"]);
  }

  try {
    const envPath = path.join(ROOT, ".env");
    const kept = fs.readFileSync(envPath, "utf8").split(/\r?\n/)
      .filter((line) => !/^SEED_(ADMIN|MEMBER)_PASSWORD=/.test(line));
    fs.writeFileSync(envPath, kept.join("\n"), { mode: 0o600 });
    fs.chmodSync(envPath, 0o600);
  } catch { /* .env already written above; scrub is best-effort */ }

  step(95, "Writing deploy files (systemd / nginx / Caddy)");
  writeDeploy(site);

  fs.writeFileSync(LOCK, JSON.stringify({ installedAt: new Date().toISOString(), domain: site.domain || "", basePath: normalizeBasePath(site.basePath) || "", port: Number(site.port) }, null, 2) + "\n");
  job.percent = 100; job.current = "Done"; job.state = "done";
  job.adminEmail = site.adminEmail.toLowerCase(); job.port = Number(site.port); job.domain = site.domain || ""; job.basePath = normalizeBasePath(site.basePath) || "";
  log("Installation complete. Installer locked (install.lock).");
}

// Runs after npm ci + migrations, using the app's own Prisma client.
async function applySettings({ site, logoUrl, layout }) {
  if (STUB) { log("[stub] apply settings via Prisma"); return; }
  const script = `
    const { PrismaClient } = require("@prisma/client");
    const bcrypt = require("bcryptjs");
    const cfg = JSON.parse(process.env.INSTALLER_CFG);
    (async () => {
      const prisma = new PrismaClient();
      const set = (key, value) => prisma.siteSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      await set("site_name", cfg.siteName);
      const stylesRow = await prisma.siteSetting.findUnique({ where: { key: "style_settings" } }).catch(() => null);
      let styles = {}; try { styles = JSON.parse(stylesRow?.value || "{}"); } catch {}
      await set("style_settings", JSON.stringify({ preset: "townhall-blue", primary: "#2e7cc0", accent: "#f59e0b", font: "poppins", ...styles, logoUrl: cfg.logoUrl }));
      const hfRow = await prisma.siteSetting.findUnique({ where: { key: "header_footer_layout" } }).catch(() => null);
      let hf = {}; try { hf = JSON.parse(hfRow?.value || "{}"); } catch {}
      await set("header_footer_layout", JSON.stringify({ navigation: "horizontal", ...hf, header: cfg.headerLayout, footer: cfg.footerLayout, companyName: cfg.companyName }));
      const hash = await bcrypt.hash(cfg.adminPassword, 10);
      await prisma.user.upsert({
        where: { email: cfg.adminEmail },
        create: { name: cfg.adminName, email: cfg.adminEmail, username: cfg.adminEmail.split("@")[0].replace(/[^a-zA-Z0-9._-]/g, ""), passwordHash: hash, role: "ADMIN", status: "ACTIVE", settings: { create: {} } },
        update: { name: cfg.adminName, passwordHash: hash, role: "ADMIN", status: "ACTIVE" },
      });
      await prisma.$disconnect();
      console.log("Settings applied.");
    })().catch((e) => { console.error(e.message); process.exit(1); });`;
  await run("node", ["-e", script], {
    env: { INSTALLER_CFG: JSON.stringify({ siteName: site.siteName, companyName: site.companyName, logoUrl, adminName: site.adminName, adminEmail: site.adminEmail.toLowerCase(), adminPassword: site.adminPassword, headerLayout: layout.header, footerLayout: layout.footer }) },
  });
}

function writeDeploy(site) {
  const dir = path.join(ROOT, "deploy");
  fs.mkdirSync(dir, { recursive: true });
  const port = Number(site.port), domain = site.domain || "townhall.example.org";
  const basePath = normalizeBasePath(site.basePath) || "";
  fs.writeFileSync(path.join(dir, "townhall.service"), `[Unit]
Description=TownHall
After=network.target

[Service]
Type=simple
WorkingDirectory=${ROOT}
ExecStart=/usr/bin/npm start
Environment=NODE_ENV=production
Environment=PORT=${port}
${basePath ? `Environment=TOWNHALL_BASE_PATH=${basePath}\n` : ""}Restart=on-failure
User=${process.env.USER || "www-data"}

[Install]
WantedBy=multi-user.target
`);
  fs.writeFileSync(path.join(dir, "nginx.conf"), `server {
    listen 80;
    server_name ${domain};
    location ${basePath ? basePath + "/" : "/"} {
        proxy_pass http://127.0.0.1:${port}${basePath ? "/" : ""};
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
# Then add HTTPS, e.g.: sudo certbot --nginx -d ${domain}
`);
  fs.writeFileSync(path.join(dir, "Caddyfile"), basePath
    ? `${domain} {\n    handle_path ${basePath}/* {\n        reverse_proxy 127.0.0.1:${port}\n    }\n}\n`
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
    let data = "", size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 8 * 1024 * 1024) { reject(new Error("Request too large.")); req.destroy(); }
      else data += chunk;
    });
    req.on("end", () => { try { resolve(JSON.parse(data || "{}")); } catch { reject(new Error("Invalid JSON.")); } });
    req.on("error", reject);
  });
}

const authAttempts = new Map();
function tokenMatches(candidate) {
  if (!candidate) return false;
  const a = Buffer.from(String(candidate));
  const b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function cookieToken(req) {
  const match = /(?:^|;\s*)th_installer=([^;]+)/.exec(req.headers.cookie || "");
  return match ? decodeURIComponent(match[1]) : "";
}

export async function installerHandler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const queryToken = url.searchParams.get("token");
  const authed = tokenMatches(req.headers["x-installer-token"]) ||
    tokenMatches(cookieToken(req)) || tokenMatches(queryToken);
  if (authAttempts.size > 1000) {
    const now = Date.now();
    for (const [ip, rec] of authAttempts) if (rec.resetAt <= now) authAttempts.delete(ip);
  }
  if (!authed && (url.pathname.startsWith("/install") || url.pathname.startsWith("/api/"))) {
    const ip = req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const rec = authAttempts.get(ip);
    if (!rec || rec.resetAt <= now) authAttempts.set(ip, { count: 1, resetAt: now + 15 * 60_000 });
    else if (++rec.count > 30) return send(res, 429, { error: "Too many installer attempts. Wait 15 minutes and use the full private link." });
  }
  // Once installed, every installer API (including test-db) is dead,
  // even for a holder of the old token.
  // Status stays readable (token required below) so the wizard can
  // show its finish screen after install.lock is written.
  const isStatus = url.pathname === "/install/api/status" || url.pathname === "/api/status";
  if (!isStatus && fs.existsSync(LOCK) && (url.pathname.startsWith("/install/api/") || url.pathname.startsWith("/api/"))) {
    return send(res, 409, { error: "TownHall is already installed (install.lock exists). The installer is locked." });
  }
  try {
    if (url.pathname === "/" || url.pathname === "/index.html") {
      // Exchange a query token for an HttpOnly cookie immediately so it
      // does not linger in the address bar, history or proxy logs.
      const headers = { location: BASE_PATH + "/install", "cache-control": "no-store", "referrer-policy": "no-referrer" };
      if (tokenMatches(queryToken)) {
        const secure = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
        headers["set-cookie"] = `th_installer=${encodeURIComponent(TOKEN)}; Path=${BASE_PATH}/install; HttpOnly; SameSite=Strict; Max-Age=86400${secure ? "; Secure" : ""}`;
      }
      res.writeHead(302, headers);
      return res.end();
    }
    if (url.pathname === "/install" || url.pathname === "/install/") {
      if (tokenMatches(queryToken)) {
        const secure = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
        res.writeHead(302, {
          location: BASE_PATH + "/install", "cache-control": "no-store", "referrer-policy": "no-referrer",
          "set-cookie": `th_installer=${encodeURIComponent(TOKEN)}; Path=${BASE_PATH}/install; HttpOnly; SameSite=Strict; Max-Age=86400${secure ? "; Secure" : ""}`,
        });
        return res.end();
      }
      if (!authed) return send(res, 401, "<h1>TownHall Installer</h1><p>Open the full private installation link for your domain: <code>https://yourdomain.com/install?token=…</code> (with your own domain and the private token for your installation).</p>", "text/html");
      if (fs.existsSync(LOCK)) return send(res, 200, `<!doctype html><title>TownHall Installer</title><body style="font-family:system-ui;max-width:640px;margin:60px auto;padding:0 20px"><h1>TownHall is already installed</h1><p>The installer is locked (<code>install.lock</code> exists) so it cannot be run again by accident. Delete <code>install.lock</code> on the server only if you really want to reinstall.</p></body>`, "text/html");
      return send(res, 200, fs.readFileSync(path.join(HERE, "index.html"), "utf8"), "text/html; charset=utf-8");
    }
    if (url.pathname === "/install/temp-logo.svg" || url.pathname === "/temp-logo.svg") {
      return send(res, 200, fs.readFileSync(path.join(HERE, "assets", "temp-logo.svg"), "utf8"), "image/svg+xml");
    }
    if (!authed) return send(res, 401, { error: "Invalid installer token. Open the full private link: https://yourdomain.com/install?token=… with your own domain." });
    if ((url.pathname === "/install/api/requirements" || url.pathname === "/api/requirements")) return send(res, 200, requirements());
    if ((url.pathname === "/install/api/status" || url.pathname === "/api/status")) {
      return send(res, 200, { state: job.state, percent: job.percent, current: job.current, log: job.log, error: job.error, adminEmail: job.adminEmail, port: job.port, domain: job.domain, basePath: job.basePath });
    }
    if (req.method === "POST" && (url.pathname === "/install/api/test-db" || url.pathname === "/api/test-db")) {
      const body = await readBody(req);
      secrets.push(body.password);
      return send(res, 200, await testDatabase(body));
    }
    if (req.method === "POST" && (url.pathname === "/install/api/install" || url.pathname === "/api/install")) {
      if (fs.existsSync(LOCK)) return send(res, 409, { error: "TownHall is already installed (install.lock exists). Delete install.lock on the server to run the installer again." });
      if (job.state === "running") return send(res, 409, { error: "An installation is already running." });
      const body = await readBody(req);
      const problem = validate(body);
      if (problem) return send(res, 400, { error: problem });
      Object.assign(job, { state: "running", percent: 0, current: "Starting…", log: [], error: "" });
      install(body).catch((e) => {
        job.state = "failed"; job.error = redact(e.message || String(e)); job.current = "Failed";
        log(`ERROR: ${job.error}`);
      });
      return send(res, 202, { ok: true });
    }
    return send(res, 404, { error: "Not found." });
  } catch (e) {
    return send(res, 400, { error: redact(e.message || String(e)) });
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
