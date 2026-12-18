// TownHall app entrypoint — set this as your host's Node.js startup file
// for your domain. It serves the graphical installer at
// https://yourdomain.com/install (no port in the URL: your domain /
// reverse proxy forwards to this process on the host-provided PORT),
// and, once installed, serves the TownHall app itself on the same domain.
// Before installation it has no dependencies, so /install works straight
// after uploading the files via FTP and starting the Node.js app.
//
// Subpath installs (e.g. cPanel Application URL
// yourdomain.com/townhall/demo): set TOWNHALL_BASE_PATH=/townhall/demo
// as a hosting-panel environment variable before first start (the
// graphical installer also writes it to .env from its Application path
// field). The prefix is stripped here before Next.js / the installer
// see the request; generated URLs and cookies stay under the subpath.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
// Installed = either marker exists: the graphical installer and the
// CLI installers both write install.lock + .townhall-installed, and
// older CLI installs may have only .townhall-installed.
const installed = () =>
  fs.existsSync(path.join(root, "install.lock")) ||
  fs.existsSync(path.join(root, ".townhall-installed"));

function normalizeBasePath(raw) {
  const v = String(raw || "").trim();
  if (!v || v === "/") return "";
  // Dot segments (/. and /..) are rejected outright (returning ""
  // = domain root, as for any other invalid value): they would let
  // the prefix escape itself when a proxy or browser normalises it.
  if (!/^\/[A-Za-z0-9._~\/-]+$/.test(v) || v.includes("..") || v.includes("//") ||
      v.split("/").some((segment) => segment === "." || segment === "..")) return "";
  return v.replace(/\/+$/, "");
}
// Next.js loads .env itself, but the routing values (and the listen
// port/host) must be known here before routing, so read them
// directly when the hosting panel did not provide them as real
// environment variables. The graphical installer writes PORT,
// HOSTNAME (when set), TOWNHALL_BASE_PATH and TOWNHALL_DOMAIN to
// .env; a panel-provided environment variable always wins.
function envFileValue(name) {
  try {
    const text = fs.readFileSync(path.join(root, ".env"), "utf8");
    let found = "";
    for (const line of text.split(/\r?\n/)) {
      const m = new RegExp("^" + name + "=(.*)$").exec(line.trim());
      if (m) {
        // Last occurrence wins, matching dotenv. Strip any of the
        // quote kinds the installer may write and unescape \$.
        found = m[1].trim()
          .replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1").replace(/^`(.*)`$/, "$1")
          .replace(/\\\$/g, "$");
      }
    }
    return found;
  } catch { /* no .env yet */ }
  return "";
}
const rawPort = process.env.PORT || envFileValue("PORT") || 3000;
const port = Number.isInteger(Number(rawPort)) && Number(rawPort) >= 1 && Number(rawPort) <= 65535
  ? Number(rawPort) : 3000;
const hostname = process.env.HOSTNAME || envFileValue("HOSTNAME") || "0.0.0.0";
const BASE_PATH = normalizeBasePath(
  process.env.TOWNHALL_BASE_PATH || envFileValue("TOWNHALL_BASE_PATH"));
if (BASE_PATH && !process.env.TOWNHALL_BASE_PATH) {
  process.env.TOWNHALL_BASE_PATH = BASE_PATH;
}
const DOMAIN = process.env.TOWNHALL_DOMAIN || envFileValue("TOWNHALL_DOMAIN") || "yourdomain.com";

let installerHandler = null;
async function getInstallerHandler() {
  if (!installerHandler) {
    const mod = await import("./installer/server.mjs");
    installerHandler = mod.installerHandler;
    if (!installed()) {
      console.log("Full private installation link (keep it private):");
      console.log("  " + mod.installerUrl());
    }
  }
  return installerHandler;
}

let nextHandler = null;
let nextReady = null;
function getNextHandler() {
  if (!nextReady) {
    // Required lazily: Next.js is only present after the installer has
    // run npm ci, so this file must load without it beforehand.
    const next = require("next");
    const app = next({ dev: false, hostname, port });
    nextHandler = app.getRequestHandler();
    nextReady = app.prepare();
  }
  return nextReady.then(() => nextHandler);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "yourdomain.com"}`);
    if (BASE_PATH && (url.pathname === BASE_PATH ||
        url.pathname.startsWith(BASE_PATH + "/"))) {
      // Bare subpath -> trailing slash so relative template links and
      // assets resolve underneath it.
      if (url.pathname === BASE_PATH) {
        res.writeHead(308, { location: BASE_PATH + "/" + url.search });
        return res.end();
      }
      url.pathname = url.pathname.slice(BASE_PATH.length) || "/";
      req.url = url.pathname + url.search;
    }
    const isInstall = url.pathname === "/install" || url.pathname.startsWith("/install/");
    if (isInstall || !installed()) {
      // Installer (locked page once either install marker exists). Root redirects
      // to /install, preserving the private token, until installed.
      const handler = await getInstallerHandler();
      return handler(req, res);
    }
    const handler = await getNextHandler();
    return handler(req, res);
  } catch (err) {
    console.error(err);
    res.writeHead(500, { "content-type": "text/html", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; frame-ancestors 'none'" });
    res.end("<h1>TownHall</h1><p>Something went wrong starting TownHall. Check the Node.js app log in your hosting panel.</p>");
  }
});

server.headersTimeout = 30_000;
server.requestTimeout = 120_000;
server.listen(port, hostname, () => {
  if (!installed()) {
    console.log("TownHall is not installed yet.");
    console.log("Open the graphical installer on your own domain:");
    console.log(`  https://${DOMAIN}${BASE_PATH}/install`);
    console.log("(Use the full private link with its token — see INSTALL.md.)");
  } else {
    console.log(`TownHall running for https://${DOMAIN}${BASE_PATH}`);
  }
});
