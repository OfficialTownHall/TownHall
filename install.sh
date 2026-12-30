#!/usr/bin/env bash
# TownHall installer — run this on the server after uploading/unzipping
# the TownHall Next.js project:
#
#   chmod +x install.sh
#   ./install.sh                 # interactive install
#   ./install.sh --start         # install, then start + health-check
#   ./install.sh --help          # all options / environment variables
#
# What it does (idempotent — safe to re-run):
#   1. Lists server requirements and checks Node.js (18.18+, 19.8+ or
#      20+; 19.0-19.7 excluded) and npm.
#   2. Asks for domain, app port, your MySQL 8 / MariaDB 10.4+
#      database details, header/footer layout, whether to install
#      demo data, and the admin/demo passwords — or takes them from
#      flags/environment variables for unattended installs.
#   3. Generates secrets (independent Zoom + TOTP encryption keys),
#      writes .env with mode 600. An existing .env is kept (only
#      missing/blank keys are backfilled; existing secrets are never
#      rotated) unless --force-env is given.
#   4. Connects to your MySQL/MariaDB server (no Docker install option).
#   5. npm ci --include=dev (or npm install), prisma migrate deploy,
#      seed (only when demo data is explicitly chosen), then
#      scripts/apply-install-settings.mjs creates the admin account +
#      default settings (also on a no-seed first install; on an
#      upgrade re-run it never resets the admin password and only
#      applies layout when explicitly requested), production build.
#   6. Scrubs seed passwords from .env and writes BOTH install
#      markers (install.lock + .townhall-installed), the same markers
#      the graphical installer uses — either marker means "already
#      installed", so a CLI re-run never wipes a graphical install.
#   7. Writes deploy/ snippets: systemd unit, nginx and Caddy reverse
#      proxy examples. Optionally installs the systemd unit (--systemd)
#      and/or starts the app and health-checks it (--start).
#
# There are no default passwords anywhere: passwords are prompted
# for, taken from the environment, or generated and shown once.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

# ---------------------------------------------------------------- options
DOMAIN="${TOWNHALL_DOMAIN:-}";            DOMAIN_EXPLICIT=0;  [ -n "$DOMAIN" ] && DOMAIN_EXPLICIT=1
BASE_PATH="${TOWNHALL_BASE_PATH:-}";      BASE_PATH_EXPLICIT=0; [ -n "$BASE_PATH" ] && BASE_PATH_EXPLICIT=1
PORT_EXPLICIT=0; [ -n "${PORT:-}" ] && PORT_EXPLICIT=1; PORT="${PORT:-3000}"
APP_URL="${APP_URL:-${SITE_URL:-}}";      APP_URL_EXPLICIT=0; [ -n "$APP_URL" ] && APP_URL_EXPLICIT=1
HEADER_LAYOUT="${TOWNHALL_HEADER_LAYOUT:-${INSTALL_HEADER_LAYOUT:-}}"
HEADER_LAYOUT_EXPLICIT=0; [ -n "$HEADER_LAYOUT" ] && HEADER_LAYOUT_EXPLICIT=1
FOOTER_LAYOUT="${TOWNHALL_FOOTER_LAYOUT:-${INSTALL_FOOTER_LAYOUT:-}}"
FOOTER_LAYOUT_EXPLICIT=0; [ -n "$FOOTER_LAYOUT" ] && FOOTER_LAYOUT_EXPLICIT=1
DEMO_DATA="${TOWNHALL_DEMO_DATA:-}"   # yes | no
DB_HOST="${TOWNHALL_DB_HOST:-127.0.0.1}"; DB_HOST_EXPLICIT=0; [ -n "${TOWNHALL_DB_HOST:-}" ] && DB_HOST_EXPLICIT=1
DB_PORT="${TOWNHALL_DB_PORT:-3306}";      DB_PORT_EXPLICIT=0; [ -n "${TOWNHALL_DB_PORT:-}" ] && DB_PORT_EXPLICIT=1
DB_NAME="${TOWNHALL_DB_NAME:-townhall}";  DB_NAME_EXPLICIT=0; [ -n "${TOWNHALL_DB_NAME:-}" ] && DB_NAME_EXPLICIT=1
DB_USER="${TOWNHALL_DB_USER:-townhall}";  DB_USER_EXPLICIT=0; [ -n "${TOWNHALL_DB_USER:-}" ] && DB_USER_EXPLICIT=1
DB_PASSWORD="${TOWNHALL_DB_PASSWORD:-}"
DB_SSL=0; [ "${TOWNHALL_DB_SSL:-}" = 1 ] && DB_SSL=1
SMTP_HOST="${SMTP_HOST:-}";               SMTP_HOST_EXPLICIT=0; [ -n "$SMTP_HOST" ] && SMTP_HOST_EXPLICIT=1
SMTP_PORT_EXPLICIT=0; [ -n "${SMTP_PORT:-}" ] && SMTP_PORT_EXPLICIT=1; SMTP_PORT="${SMTP_PORT:-587}"
SMTP_USER="${SMTP_USER:-}";               SMTP_USER_EXPLICIT=0; [ -n "$SMTP_USER" ] && SMTP_USER_EXPLICIT=1
SMTP_PASS="${SMTP_PASS:-}"                # env/prompt only — never a flag
SMTP_SECURE="${SMTP_SECURE:-}";           SMTP_SECURE_EXPLICIT=0; [ -n "$SMTP_SECURE" ] && SMTP_SECURE_EXPLICIT=1
MAIL_FROM="${MAIL_FROM:-${INSTALL_NOTIFICATION_FROM_EMAIL:-}}"
MAIL_FROM_EXPLICIT=0; [ -n "$MAIL_FROM" ] && MAIL_FROM_EXPLICIT=1
MAIL_FROM_NAME_ENV="${MAIL_FROM_NAME:-${INSTALL_NOTIFICATION_FROM_NAME:-}}"
MAIL_FROM_NAME="${MAIL_FROM_NAME_ENV:-TownHall}"
MAIL_FROM_NAME_EXPLICIT=0; [ -n "$MAIL_FROM_NAME_ENV" ] && MAIL_FROM_NAME_EXPLICIT=1
ADMIN_NAME="${INSTALL_ADMIN_NAME:-}";     ADMIN_NAME_EXPLICIT=0; [ -n "$ADMIN_NAME" ] && ADMIN_NAME_EXPLICIT=1
SITE_NAME="${INSTALL_SITE_NAME:-}"
COMPANY_NAME="${INSTALL_COMPANY_NAME:-}"
LOGO_URL="${INSTALL_LOGO_URL:-}"
FOOTER_LOGO_URL="${INSTALL_FOOTER_LOGO_URL:-}"
ADMIN_EMAIL="${SEED_ADMIN_EMAIL:-${INSTALL_ADMIN_EMAIL:-admin@townhall.local}}"
ADMIN_EMAIL_EXPLICIT=0; { [ -n "${SEED_ADMIN_EMAIL:-}" ] || [ -n "${INSTALL_ADMIN_EMAIL:-}" ]; } && ADMIN_EMAIL_EXPLICIT=1
ADMIN_PASSWORD="${SEED_ADMIN_PASSWORD:-${INSTALL_ADMIN_PASSWORD:-}}"
MEMBER_PASSWORD="${SEED_MEMBER_PASSWORD:-}"
DRY_RUN=0; ASSUME_YES=0; START=0; SYSTEMD=0; FORCE_ENV=0
SKIP_SEED=0; FORCE_SEED=0; SKIP_BUILD=0; GENERATED_PASSWORDS=()
BACKFILL_KEYS=""

usage() {
  cat <<'EOF'
TownHall installer

Usage: ./install.sh [options]

  --domain <name>        Public domain (e.g. yourdomain.com)
  --base-path <path>     Subpath install, e.g. /townhall/demo (blank = domain root)
  --app-url <url>        Public app URL (default https://<domain><base-path>)
  --port <n>             App port (default 3000)
  --db-host <host>       MySQL 8 / MariaDB 10.4+ host (default 127.0.0.1)
  --db-port <n>          Database port (default 3306)
  --db-name <name>       Database name (default townhall)
  --db-user <user>       Database user (default townhall)
  --db-ssl               Require TLS to the database (?sslaccept=strict)
  --header-layout <id>   logo-left|centered-logo|stacked|logo-right
  --footer-layout <id>   standard|columns|centered|minimal
  --demo-data yes|no     Install demo data? (non-interactive: only when
                         explicitly yes/--seed; unspecified = no demo data)
  --admin-email <email>  ADMIN email (default admin@townhall.local)
  --admin-name <name>    ADMIN display name (default Administrator; prompted on first install)
  --site-name <name>     Site name (first install; explicit on upgrade)
  --company-name <name>  Company/organization name
  --logo-url <path>      Header logo: /uploads/logo/<file> or a shipped
                         default (/images/app-logo.svg,
                         /images/app-logo-footer.svg)
  --footer-logo-url <path> Footer logo (same accepted paths)
  --smtp-host <host>     SMTP host for outgoing mail (blank = sendmail/localhost)
  --smtp-port <n>        SMTP port (default 587; 465 = implicit TLS)
  --smtp-user <user>     SMTP username (password: SMTP_PASS env or prompt only)
  --smtp-secure          Force implicit TLS for SMTP (SMTP_SECURE=1)
  --mail-from <email>    Notification From address (default notifications@<domain>)
  --mail-from-name <n>   Notification From name (default TownHall)
  --start                Start the app after installing + health-check
  --systemd              Install + enable the systemd unit (needs root/sudo)
  --seed                 (Re-)run the seed — DESTRUCTIVE: wipes app tables
  --skip-seed            Do not seed demo data (admin + defaults still created)
  --skip-build           Skip the production build (first install: only
                         when .next/BUILD_ID already exists)
  --force-env            Rewrite .env even if one already exists
                         (existing Zoom/TOTP/Mailchimp keys are still preserved)
  --yes                  Non-interactive: never prompt (env/flags/defaults)
  --dry-run              Print what would happen; change nothing
  -h, --help             This help

Re-running on an installed site (install.lock or .townhall-installed
present) is an upgrade: no seed/wipe, the admin password is never
reset, and the header/footer layout is only changed when
--header-layout/--footer-layout (or their env vars) are given.

Environment variables (preferred over flags for secrets):
  TOWNHALL_DOMAIN, TOWNHALL_BASE_PATH, APP_URL (or SITE_URL), PORT,
  TOWNHALL_DB_HOST, TOWNHALL_DB_PORT, TOWNHALL_DB_NAME, TOWNHALL_DB_USER,
  TOWNHALL_DB_PASSWORD, TOWNHALL_DB_SSL=1,
  TOWNHALL_HEADER_LAYOUT, TOWNHALL_FOOTER_LAYOUT, TOWNHALL_DEMO_DATA,
  SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_MEMBER_PASSWORD,
  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE,
  MAIL_FROM, MAIL_FROM_NAME,
  INSTALL_ADMIN_NAME, INSTALL_SITE_NAME, INSTALL_COMPANY_NAME,
  INSTALL_LOGO_URL, INSTALL_FOOTER_LOGO_URL

Examples:
  ./install.sh
  ./install.sh --domain yourdomain.com --start
  TOWNHALL_DB_HOST=db.internal \
    TOWNHALL_DB_PASSWORD='...' SEED_ADMIN_PASSWORD='...' \
    SEED_MEMBER_PASSWORD='...' ./install.sh --yes --systemd
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain|--base-path|--app-url|--port|--db|--header-layout|--footer-layout|\
    --demo-data|--db-host|--db-port|--db-name|--db-user|--db-password|\
    --admin-email|--admin-name|--site-name|--company-name|--logo-url|\
    --footer-logo-url|--smtp-host|--smtp-port|--smtp-user|--mail-from|--mail-from-name)
      [ $# -ge 2 ] || { echo "ERROR: $1 needs a value (see --help)" >&2; exit 2; };;
  esac
  case "$1" in
    --domain) DOMAIN="$2"; DOMAIN_EXPLICIT=1; shift 2;;
    --base-path) BASE_PATH="$2"; BASE_PATH_EXPLICIT=1; shift 2;;
    --app-url) APP_URL="$2"; APP_URL_EXPLICIT=1; shift 2;;
    --port) PORT="$2"; PORT_EXPLICIT=1; shift 2;;
    --db) [ "$2" = external ] || { echo "ERROR: the Docker install option has been removed — provide your own MySQL 8 or MariaDB 10.4+ server." >&2; exit 2; }; shift 2;;
    --header-layout) HEADER_LAYOUT="$2"; HEADER_LAYOUT_EXPLICIT=1; shift 2;;
    --footer-layout) FOOTER_LAYOUT="$2"; FOOTER_LAYOUT_EXPLICIT=1; shift 2;;
    --demo-data) DEMO_DATA="$2"; shift 2;;
    --db-host) DB_HOST="$2"; DB_HOST_EXPLICIT=1; shift 2;;
    --db-port) DB_PORT="$2"; DB_PORT_EXPLICIT=1; shift 2;;
    --db-name) DB_NAME="$2"; DB_NAME_EXPLICIT=1; shift 2;;
    --db-user) DB_USER="$2"; DB_USER_EXPLICIT=1; shift 2;;
        --db-ssl) DB_SSL=1; shift;;
    --admin-email) ADMIN_EMAIL="$2"; ADMIN_EMAIL_EXPLICIT=1; shift 2;;
    --admin-name) ADMIN_NAME="$2"; ADMIN_NAME_EXPLICIT=1; shift 2;;
    --site-name) SITE_NAME="$2"; shift 2;;
    --company-name) COMPANY_NAME="$2"; shift 2;;
    --logo-url) LOGO_URL="$2"; shift 2;;
    --footer-logo-url) FOOTER_LOGO_URL="$2"; shift 2;;
    --smtp-host) SMTP_HOST="$2"; SMTP_HOST_EXPLICIT=1; shift 2;;
    --smtp-port) SMTP_PORT="$2"; SMTP_PORT_EXPLICIT=1; shift 2;;
    --smtp-user) SMTP_USER="$2"; SMTP_USER_EXPLICIT=1; shift 2;;
    --smtp-secure) SMTP_SECURE=1; SMTP_SECURE_EXPLICIT=1; shift;;
    --smtp-pass|--admin-password|--member-password|--db-password)
      echo "ERROR: $1 is not accepted — pass secrets via environment variables (TOWNHALL_DB_PASSWORD / SMTP_PASS / SEED_ADMIN_PASSWORD / SEED_MEMBER_PASSWORD) or the prompt, never as flags (flags leak into shell history and process lists)." >&2; exit 2;;
    --mail-from) MAIL_FROM="$2"; MAIL_FROM_EXPLICIT=1; shift 2;;
    --mail-from-name) MAIL_FROM_NAME="$2"; MAIL_FROM_NAME_EXPLICIT=1; shift 2;;
    --start) START=1; shift;;
    --systemd) SYSTEMD=1; shift;;
    --seed) FORCE_SEED=1; shift;;
    --skip-seed) SKIP_SEED=1; shift;;
    --skip-build) SKIP_BUILD=1; shift;;
    --force-env) FORCE_ENV=1; shift;;
    --yes|--non-interactive) ASSUME_YES=1; shift;;
    --dry-run) DRY_RUN=1; shift;;
    -h|--help) usage; exit 0;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2;;
  esac
done

say()  { printf '\n==> %s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
run()  { if [ "$DRY_RUN" = 1 ]; then printf '[dry-run] %s\n' "$*"; else "$@"; fi; }

interactive() { [ "$ASSUME_YES" = 0 ] && [ -t 0 ]; }
prompt() { # prompt VAR "Question" "default"
  local var="$1" q="$2" def="${3:-}" ans=""
  if interactive; then
    if [ -n "$def" ]; then read -r -p "$q [$def]: " ans || true; else read -r -p "$q: " ans || true; fi
  fi
  printf -v "$var" '%s' "${ans:-$def}"
}
prompt_secret() { # prompt_secret VAR "Question" ["(suffix)"]
  local var="$1" q="$2" suffix="${3:-(leave empty to generate)}" ans=""
  if interactive; then read -r -s -p "$q $suffix: " ans || true; echo; fi
  printf -v "$var" '%s' "$ans"
}
gen_secret() { # 32 url-safe chars
  if command -v openssl >/dev/null 2>&1; then openssl rand -base64 24 | tr -d '\n' | tr '+/' '-_';
  else head -c 24 /dev/urandom | base64 | tr -d '\n' | tr '+/' '-_'; fi
}
urlencode() { TH_ENCODE_VALUE="$1" node -e 'process.stdout.write(encodeURIComponent(process.env.TH_ENCODE_VALUE || ""))'; }
# dotenv-safe quoting. @next/env/dotenv only unescapes \$ (plus \n/\r
# in double quotes) — it does NOT unescape \\, \" or \`, so escaping
# those would corrupt the value the app reads. Pick a quote character
# the value does not contain and escape $ only; only a value that
# defeats all three quote styles (newline/CR plus quote characters)
# falls back to double quotes escaping $, newline, CR and ".
env_quote() { TH_ENV_VALUE="$1" node -e '
const v = process.env.TH_ENV_VALUE || "";
const escDollar = v.replace(/\$/g, "\\$");
if (!/[\\"`\n\r]/.test(v)) process.stdout.write("\"" + escDollar + "\"");
else if (!/[\x27\n\r]/.test(v)) process.stdout.write("\x27" + escDollar + "\x27");
else if (!/[`\n\r]/.test(v)) process.stdout.write("`" + escDollar + "`");
else process.stdout.write("\"" + v.replace(/[$\n\r"]/g,
  (c) => c === "$" ? "\\$" : c === "\n" ? "\\n" : c === "\r" ? "\\r" : "\\\"") + "\"");'; }
json_quote() { TH_ENV_VALUE="$1" node -e 'process.stdout.write(JSON.stringify(process.env.TH_ENV_VALUE || ""))'; }
valid_domain() { case "$1" in ''|*[!A-Za-z0-9.-]*|-*|*..*|.*|*-|*.) return 1;; *.*) return 0;; *) return 1;; esac; }
valid_email() {
  case "$1" in ''|*[!A-Za-z0-9@._%+-]*|*@*@*|@*|*@|*..*|.*|*.|*@.*|*@*.) return 1;; *@*.*) return 0;; *) return 1;; esac
}
valid_app_url() {
  # Absolute http(s), no credentials, no query/fragment, and the path
  # must equal the base path (blank path when the base path is blank),
  # or the app would generate URLs that do not match its routing.
  TH_URL="$1" TH_BASE_PATH="${BASE_PATH:-}" node -e '
try {
  const raw = process.env.TH_URL; const u = new URL(raw);
  const path = u.pathname.replace(/\/+$/, "");
  process.exit((u.protocol === "http:" || u.protocol === "https:") && u.host
    && !u.username && !u.password && !/[?#]/.test(raw)
    && path === (process.env.TH_BASE_PATH || "") ? 0 : 1);
} catch { process.exit(1); }'
}
validate_port() { # validate_port "--port" "$value" — integer 1-65535
  local n="$2"
  case "$n" in ''|*[!0-9]*) die "$1 must be an integer between 1 and 65535 (got '$2').";; esac
  while [ "${#n}" -gt 1 ]; do case "$n" in 0*) n="${n#0}";; *) break;; esac; done
  if [ "${#n}" -gt 5 ] || [ "$n" -lt 1 ] || [ "$n" -gt 65535 ]; then
    die "$1 must be an integer between 1 and 65535 (got '$2')."
  fi
}
validate_logo_url() { # validate_logo_url "--logo-url" "$value"
  # The app only honours an uploaded logo or the shipped defaults;
  # anything else is silently ignored there, so refuse it here.
  case "$2" in
    ''|/images/app-logo.svg|/images/app-logo-footer.svg) return 0;;
    /uploads/logo/*)
      local file="${2#/uploads/logo/}"
      case "$file" in
        ''|.|..|*/*|*[!A-Za-z0-9._-]*)
          die "$1 must be /uploads/logo/<file> or a shipped default (/images/app-logo.svg, /images/app-logo-footer.svg) (got '$2').";;
      esac
      [ "${#2}" -le 500 ] \
        || die "$1 must be /uploads/logo/<file> or a shipped default (/images/app-logo.svg, /images/app-logo-footer.svg) (got '$2')."
      ;;
    *) die "$1 must be /uploads/logo/<file> or a shipped default (/images/app-logo.svg, /images/app-logo-footer.svg) (got '$2').";;
  esac
}
byte_len() { printf '%s' "$1" | wc -c | tr -d ' '; }
validate_password() { # validate_password "Label" "$value"
  # At least 8 characters AND 8-72 bytes (bcrypt): a 2-emoji password
  # is 8 bytes but only 2 characters, and must fail here, not later.
  local bytes chars
  bytes="$(byte_len "$2")"
  chars="$(TH_PW="$2" node -e 'process.stdout.write(String([...(process.env.TH_PW || "")].length))')"
  [ "$chars" -ge 8 ] && [ "$bytes" -ge 8 ] && [ "$bytes" -le 72 ] \
    || die "$1 must be at least 8 characters and 8-72 bytes long (got $chars characters, $bytes bytes; bcrypt ignores anything past 72 bytes, and multi-byte characters count as more than one byte)."
}
# Seeded demo accounts (prisma/seed.ts): the ADMIN email must not collide
# with one of them, or the seed/apply step would fight over the account.
DEMO_EMAILS="sarah.lindqvist@example.com marcus.webb@example.com priya.nair@example.com diego.alvarez@example.com emily@townhall.local tom.becker@example.com aisha.rahman@example.com nora.fitzgerald@example.com ken.watanabe@example.com"
validate_admin_email() { # validate_admin_email email [seed] — the demo
  # collision only exists when demo data will actually be seeded
  # (the graphical wizard allows a demo email on a no-demo install).
  local lower; lower="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
  valid_email "$lower" || die "Enter a valid ADMIN email address (got '$1')."
  if [ "${2:-}" = seed ]; then
    case " $DEMO_EMAILS " in
      *" $lower "*) die "ADMIN email '$lower' is one of the seeded demo accounts — choose a different admin email, or install without demo data.";;
    esac
  fi
}
# Read one key from .env (parsed, not sourced, so passwords with shell
# metacharacters are safe; last occurrence wins, like dotenv).
env_get() {
  [ -f .env ] || return 0
  TH_ENV_KEY="$1" node -e '
const fs = require("fs"); const key = process.env.TH_ENV_KEY; let out = "";
for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
  if (!m || m[1] !== key) continue;
  let v = m[2].trim();
  // Read exactly what the app (@next/env/dotenv) reads: strip matching
  // quotes (double, single or backtick), unescape only \$ -> $, plus
  // \n/\r in double-quoted values. Doubled backslashes stay as-is.
  const q = v.length >= 2 ? v[0] : "";
  if ((q === "\"" || q === "\x27" || q === "`") && v.endsWith(q)) {
    v = v.slice(1, -1);
    v = q === "\""
      ? v.replace(/\\(.)/g, (s, c) => c === "$" ? "$" : c === "n" ? "\n" : c === "r" ? "\r" : c === "\"" ? "\"" : s)
      : v.replace(/\\\$/g, "$$");
  } else {
    // Unquoted: drop a trailing comment the way dotenv does.
    v = v.replace(/\s+#.*$/, "").replace(/\\\$/g, "$$");
  }
  out = v;
}
process.stdout.write(out);'
}
db_url_part() { # db_url_part host|port|name|user — from existing DATABASE_URL
  TH_DB_URL="$(env_get DATABASE_URL)" TH_PART="$1" node -e '
try { const u = new URL(process.env.TH_DB_URL); const p = process.env.TH_PART;
  process.stdout.write(p === "host" ? u.hostname : p === "port" ? (u.port || "3306")
    : p === "name" ? decodeURIComponent(u.pathname.replace(/^\//, ""))
    : decodeURIComponent(u.username));
} catch { /* unparseable DATABASE_URL: print nothing */ }'
}
warn_conflict() { # warn_conflict "--flag" explicit kept ENV_KEY
  if [ -n "$2" ] && [ -n "$3" ] && [ "$2" != "$3" ]; then
    warn "$1 '$2' ignored — keeping $4='$3' from the existing .env (use --force-env to rewrite .env)."
  fi
}
queue_backfill() { # queue_backfill KEY value — fill only missing/blank .env keys
  BACKFILL_KEYS="${BACKFILL_KEYS:+$BACKFILL_KEYS }$1"
  export "TH_BF_$1=$2"
}
apply_backfill() {
  [ -n "$BACKFILL_KEYS" ] || return 0
  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] would backfill missing/blank .env keys (values not shown): $BACKFILL_KEYS"
    return 0
  fi
  echo "Backfilling missing/blank .env keys: $BACKFILL_KEYS"
  TH_BF_KEYS="$BACKFILL_KEYS" node -e '
const fs = require("fs");
// Same quoting rule as env_quote (dotenv only unescapes \$ and, in
// double quotes, \n/\r): pick an unused quote char, escape $ only.
const quote = (raw) => {
  const v = String(raw);
  const escDollar = v.replace(/\$/g, "\\$");
  if (!/[\\"`\n\r]/.test(v)) return "\"" + escDollar + "\"";
  if (!/[\x27\n\r]/.test(v)) return "\x27" + escDollar + "\x27";
  if (!/[`\n\r]/.test(v)) return "`" + escDollar + "`";
  return "\"" + v.replace(/[$\n\r"]/g,
    (c) => c === "$" ? "\\$" : c === "\n" ? "\\n" : c === "\r" ? "\\r" : "\\\"") + "\"";
};
const lines = fs.readFileSync(".env", "utf8").split(/\r?\n/);
for (const k of process.env.TH_BF_KEYS.split(" ").filter(Boolean)) {
  const line = k + "=" + quote(process.env["TH_BF_" + k] || "");
  // dotenv is last-occurrence-wins, so replace the LAST matching line.
  let i = -1;
  lines.forEach((l, idx) => {
    if (new RegExp("^\\s*(?:export\\s+)?" + k + "\\s*=").test(l)) i = idx;
  });
  if (i >= 0) lines[i] = line; else lines.push(line);
}
while (lines.length && lines[lines.length - 1] === "") lines.pop();
fs.writeFileSync(".env", lines.join("\n") + "\n", { mode: 0o600 });'
  chmod 600 .env
}
SEED_PASSWORDS_SCRUBBED=0
scrub_seed_passwords() {
  # The seed passwords must not sit in .env — scrubbed on success AND
  # on failure (EXIT trap below). Preserves the file mode (600).
  [ "$SEED_PASSWORDS_SCRUBBED" = 1 ] && return 0
  SEED_PASSWORDS_SCRUBBED=1
  [ -f .env ] || return 0
  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] would remove SEED_ADMIN_PASSWORD/SEED_MEMBER_PASSWORD lines from .env"
    return 0
  fi
  local tmp; tmp="$(mktemp .env.tmp.XXXXXX)"
  grep -v -E '^[[:space:]]*(export[[:space:]]+)?SEED_(ADMIN|MEMBER)_PASSWORD=' .env > "$tmp" || true
  chmod 600 "$tmp"
  mv "$tmp" .env
  chmod 600 .env
}
INSTALL_LOCK_HELD=0
acquire_install_lock() {
  # Cross-process install lock shared with the graphical installer
  # and install.ps1: two installers must never run over each other.
  # A lock older than 2 hours is stale (crashed install) and is
  # replaced. Dry-run changes nothing, so it takes no lock.
  [ "$DRY_RUN" = 1 ] && return 0
  INSTALL_LOCK_OWNER="$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  if [ -e .townhall-installing ]; then
    if [ -n "$(find .townhall-installing -mmin +120 2>/dev/null)" ]; then
      # Atomic claim of the stale lock: only one contender's mv wins.
      mv .townhall-installing ".townhall-installing.stale-$$" 2>/dev/null \
        && rm -f ".townhall-installing.stale-$$" || true
    else
      die "Another TownHall installation is already running (.townhall-installing exists). Wait for it to finish; if it crashed, delete .townhall-installing and re-run (a lock older than 2 hours is treated as stale automatically)."
    fi
  fi
  ( set -C; printf '%s %s %s\n' "$$" "$INSTALL_LOCK_OWNER" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > .townhall-installing ) 2>/dev/null \
    || die "Another TownHall installation is already running (.townhall-installing exists). Wait for it to finish, then re-run."
  INSTALL_LOCK_HELD=1
}
release_install_lock() {
  # Only remove our own lock (a stale-replaced successor keeps theirs).
  if [ "$INSTALL_LOCK_HELD" = 1 ]; then
    if grep -q "${INSTALL_LOCK_OWNER:-none}" .townhall-installing 2>/dev/null; then
      rm -f .townhall-installing
    fi
    INSTALL_LOCK_HELD=0
  fi
}
scrub_seed_passwords_on_exit() {
  # EXIT trap: scrub on failure too, preserving the exit code. A
  # dry-run changes nothing, and a successful install has already
  # scrubbed (SEED_PASSWORDS_SCRUBBED), so both are no-ops here.
  local rc=$?
  # If we died mid-npm-ci with .env stashed outside the app root,
  # put it back before scrubbing so it is never stranded in /tmp.
  if [ -n "${ENV_STASH:-}" ] && [ -f "$ENV_STASH" ] && [ ! -f .env ]; then
    mv "$ENV_STASH" .env 2>/dev/null && chmod 600 .env || true
  fi
  if [ "$DRY_RUN" = 0 ]; then scrub_seed_passwords || true; fi
  release_install_lock
  exit "$rc"
}
write_markers() {
  # BOTH markers, same JSON shape as the graphical installer, so either
  # installer recognises the other's install as already-installed.
  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] would write install.lock (installedAt/domain/basePath/port) and .townhall-installed"
    return 0
  fi
  printf '{\n  "installedAt": %s,\n  "domain": %s,\n  "basePath": %s,\n  "port": %s\n}\n' \
    "$(json_quote "$(date -u +%Y-%m-%dT%H:%M:%SZ)")" \
    "$(json_quote "$DOMAIN")" "$(json_quote "$BASE_PATH")" "$PORT" > install.lock
  touch .townhall-installed
}
# Generate a password if none was supplied (shown once at the end).
ensure_password() { # ensure_password VAR "LABEL for generated list"
  local var="$1" label="$2" current="${!1}"
  if [ -z "$current" ]; then
    if [ "$DRY_RUN" = 1 ]; then
      printf -v "$var" '%s' 'dry-run-placeholder'
    else
      current="$(gen_secret)"
      printf -v "$var" '%s' "$current"
      GENERATED_PASSWORDS+=("$label  $current")
    fi
  fi
}

# Scrub seed passwords from .env on failure as well as success.
trap scrub_seed_passwords_on_exit EXIT

# ------------------------------------------- early validation (flag/env)
# Die on invalid flag/env values before prompting, writing or migrating.
case "$DEMO_DATA" in ''|yes|no) ;; *) die "--demo-data must be yes or no.";; esac
[ -z "$HEADER_LAYOUT" ] || case "$HEADER_LAYOUT" in logo-left|centered-logo|stacked|logo-right) ;; *) die "--header-layout must be logo-left, centered-logo, stacked or logo-right.";; esac
[ -z "$FOOTER_LAYOUT" ] || case "$FOOTER_LAYOUT" in standard|columns|centered|minimal) ;; *) die "--footer-layout must be standard, columns, centered or minimal.";; esac
validate_port --port "$PORT"
validate_port --db-port "$DB_PORT"
validate_port --smtp-port "$SMTP_PORT"
validate_logo_url --logo-url "$LOGO_URL"
validate_logo_url --footer-logo-url "$FOOTER_LOGO_URL"

# ------------------------------------------------------------ sanity checks
[ -f package.json ] && [ -f prisma/schema.prisma ] \
  || die "Run install.sh from inside the TownHall project folder (package.json not found)."

# TownHall banner in townhall.software colours (navy/blue/amber), TTY only.
if [ -t 1 ]; then
  printf '\033[1;38;2;46;124;192mTownHall\033[0m \033[38;2;245;158;11mInstaller\033[0m — democratic governance for member organizations (townhall.software)\n'
else
  echo "TownHall Installer — democratic governance for member organizations (townhall.software)"
fi

say "Server requirements"
cat <<'REQ'
  * Node.js 18.18+ or 19.8+ or 20+ (19.0-19.7 excluded; 20 LTS recommended) with npm
  * MySQL 8 or MariaDB 10.4+ database server + database/user that can
    create/alter tables
  * Writable app folder, 2 GB+ free disk recommended
  * Outbound internet for npm package downloads
  * Free TCP port for the app; domain + HTTPS reverse proxy for public use
REQ
say "Checking prerequisites"
command -v node >/dev/null 2>&1 || die "Node.js not found. Install Node.js 20 LTS (18.18+, 19.8+ or 20+ required; 19.0-19.7 excluded): https://nodejs.org"
command -v npm  >/dev/null 2>&1 || die "npm not found. It normally ships with Node.js."
NODE_VER="$(node -p 'process.versions.node')"
# Next.js 15 engines: ^18.18.0 || ^19.8.0 || >=20.0.0 — 19.0-19.7 rejected.
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit((a===18&&b>=18)||(a===19&&b>=8)||a>=20?0:1)' \
  || die "Node.js $NODE_VER is not supported — TownHall (Next.js 15) needs 18.18+, 19.8+ or 20+ (19.0-19.7 are excluded; 20 LTS recommended)."
echo "Node.js $NODE_VER, npm $(npm --version)"
echo "Database: your own MySQL 8 or MariaDB 10.4+ server"

# Either marker = already installed (graphical installer writes
# install.lock; older CLI installs wrote .townhall-installed).
ALREADY_INSTALLED=0; MARKERS_FOUND=""
[ -f install.lock ] && { ALREADY_INSTALLED=1; MARKERS_FOUND="$MARKERS_FOUND install.lock"; }
[ -f .townhall-installed ] && { ALREADY_INSTALLED=1; MARKERS_FOUND="$MARKERS_FOUND .townhall-installed"; }
if [ "$ALREADY_INSTALLED" = 1 ]; then
  echo "Existing TownHall install detected ($MARKERS_FOUND) — running as an upgrade:"
  echo "  no seed/wipe, admin password unchanged, layout kept unless explicitly given."
fi

# --skip-build on a first install would write install markers for an
# app that has never been built; only allow it with an existing build.
if [ "$SKIP_BUILD" = 1 ] && [ "$ALREADY_INSTALLED" = 0 ] && [ ! -f .next/BUILD_ID ]; then
  die "--skip-build cannot be used on a first install unless a production build already exists (.next/BUILD_ID not found). Re-run without --skip-build so the app is built before the install markers are written."
fi
if [ "$SKIP_BUILD" = 1 ] && [ "$ALREADY_INSTALLED" = 1 ] && [ ! -f .next/BUILD_ID ]; then
  warn "--skip-build given but no production build found (.next/BUILD_ID missing) — the app will not start until you run: npm run build"
fi

# ------------------------------------------------------------- seed decision
case "$DEMO_DATA" in ''|yes|no) ;; *) die "--demo-data must be yes or no.";; esac
[ "$DEMO_DATA" = no ] && SKIP_SEED=1
[ "$DEMO_DATA" = yes ] && FORCE_SEED=1
if [ -z "$DEMO_DATA" ] && [ "$SKIP_SEED" = 0 ] && [ "$FORCE_SEED" = 0 ] \
   && [ "$ALREADY_INSTALLED" = 0 ] && interactive; then
  while :; do
    prompt DEMO_DATA "Install demo data? (yes/no)" ""
    case "$DEMO_DATA" in yes|no) break;; *) echo "Please answer yes or no.";; esac
  done
  [ "$DEMO_DATA" = no ] && SKIP_SEED=1
  [ "$DEMO_DATA" = yes ] && FORCE_SEED=1
fi
# Seed only when explicitly chosen (--demo-data yes /
# TOWNHALL_DEMO_DATA=yes / --seed / interactive yes). A non-interactive
# first install with no demo-data choice installs NO demo data.
DO_SEED=0
if [ "$SKIP_SEED" = 1 ]; then DO_SEED=0
elif [ "$FORCE_SEED" = 1 ]; then DO_SEED=1; fi
if [ "$ALREADY_INSTALLED" = 0 ] && [ -z "$DEMO_DATA" ] \
   && [ "$SKIP_SEED" = 0 ] && [ "$FORCE_SEED" = 0 ] && ! interactive; then
  echo "Demo data: not specified in this non-interactive install, so NO demo data will be installed."
  echo "  To install demo data, use --demo-data yes (or TOWNHALL_DEMO_DATA=yes, or --seed)."
fi
if [ "$DO_SEED" = 1 ] && [ "$ALREADY_INSTALLED" = 1 ]; then
  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] re-seeding an installed site would require typing 'seed' (interactive) or TOWNHALL_FORCE_SEED=1 (non-interactive)."
  elif interactive; then
    prompt CONFIRM "Seeding WIPES all TownHall tables and recreates sample data. Type 'seed' to continue" ""
    [ "$CONFIRM" = seed ] || { echo "Seed skipped — continuing as an upgrade."; DO_SEED=0; }
  elif [ "${TOWNHALL_FORCE_SEED:-}" != 1 ]; then
    die "Refusing to re-seed (destructive) an already-installed site non-interactively. Set TOWNHALL_FORCE_SEED=1 only if you intend to wipe TownHall tables."
  fi
fi
# first = create admin + defaults (incl. after a destructive re-seed);
# upgrade = never reset the admin password, layout only if explicit.
if [ "$DO_SEED" = 1 ] || [ "$ALREADY_INSTALLED" = 0 ]; then INSTALL_MODE=first; else INSTALL_MODE=upgrade; fi
NEED_ADMIN_CREDS=0; [ "$INSTALL_MODE" = first ] && NEED_ADMIN_CREDS=1

# ------------------------------------------------------------------- layout
if [ "$INSTALL_MODE" = first ]; then
  if [ -z "$HEADER_LAYOUT" ]; then
    HEADER_LAYOUT=logo-left
    if interactive; then
      echo "Header layout: 1) Logo Left + Nav Right (default)  2) Centered Logo  3) Stacked  4) Logo Right + Nav Left"
      prompt _hl "Choose header layout (1-4)" "1"
      case "$_hl" in 1) HEADER_LAYOUT=logo-left;; 2) HEADER_LAYOUT=centered-logo;; 3) HEADER_LAYOUT=stacked;; 4) HEADER_LAYOUT=logo-right;; *) die "Choose 1, 2, 3 or 4.";; esac
    fi
  fi
  if [ -z "$FOOTER_LAYOUT" ]; then
    FOOTER_LAYOUT=standard
    if interactive; then
      echo "Footer layout: 1) Standard (default)  2) Columns  3) Centered  4) Minimal"
      prompt _fl "Choose footer layout (1-4)" "1"
      case "$_fl" in 1) FOOTER_LAYOUT=standard;; 2) FOOTER_LAYOUT=columns;; 3) FOOTER_LAYOUT=centered;; 4) FOOTER_LAYOUT=minimal;; *) die "Choose 1, 2, 3 or 4.";; esac
    fi
  fi
  echo "Header layout: $HEADER_LAYOUT; footer layout: $FOOTER_LAYOUT"
else
  if [ "$HEADER_LAYOUT_EXPLICIT" = 1 ] || [ "$FOOTER_LAYOUT_EXPLICIT" = 1 ]; then
    echo "Upgrade: applying explicitly requested layout (header: ${HEADER_LAYOUT:-unchanged}, footer: ${FOOTER_LAYOUT:-unchanged})."
  else
    echo "Upgrade: keeping the existing header/footer layout (pass --header-layout/--footer-layout to change it)."
  fi
fi
[ -z "$HEADER_LAYOUT" ] || case "$HEADER_LAYOUT" in logo-left|centered-logo|stacked|logo-right) ;; *) die "--header-layout must be logo-left, centered-logo, stacked or logo-right.";; esac
[ -z "$FOOTER_LAYOUT" ] || case "$FOOTER_LAYOUT" in standard|columns|centered|minimal) ;; *) die "--footer-layout must be standard, columns, centered or minimal.";; esac

# ------------------------------------------------- existing .env (if any)
ENV_EXISTS=0; [ -f .env ] && ENV_EXISTS=1
OLD_DOMAIN=""; OLD_BASE_PATH=""; OLD_PORT=""; OLD_APP_URL=""
OLD_SMTP_HOST=""; OLD_SMTP_PORT=""; OLD_SMTP_USER=""; OLD_SMTP_PASS=""; OLD_SMTP_SECURE=""
OLD_MAIL_FROM=""; OLD_MAIL_FROM_NAME=""; OLD_ADMIN_EMAIL=""
OLD_ADMIN_PASSWORD=""; OLD_MEMBER_PASSWORD=""; OLD_ZOOM_KEY=""; OLD_TOTP_KEY=""
OLD_NODE_ENV=""; OLD_DATABASE_URL=""; OLD_HOSTNAME=""; OLD_SENDMAIL_PATH=""
OLD_ZOOM_KEY=""; OLD_TOTP_KEY=""; OLD_MAILCHIMP_KEY=""
OLD_MARKETPLACE_API_URL=""; OLD_MARKETPLACE_API_TIMEOUT_MS=""; OLD_PACKAGE_STORAGE_DIR=""
if [ "$ENV_EXISTS" = 1 ]; then
  OLD_DOMAIN="$(env_get TOWNHALL_DOMAIN)"
  OLD_BASE_PATH="$(env_get TOWNHALL_BASE_PATH)"
  OLD_PORT="$(env_get PORT)"
  OLD_APP_URL="$(env_get APP_URL)"; [ -n "$OLD_APP_URL" ] || OLD_APP_URL="$(env_get SITE_URL)"
  OLD_SMTP_HOST="$(env_get SMTP_HOST)"; OLD_SMTP_PORT="$(env_get SMTP_PORT)"
  OLD_SMTP_USER="$(env_get SMTP_USER)"; OLD_SMTP_PASS="$(env_get SMTP_PASS)"
  OLD_SMTP_SECURE="$(env_get SMTP_SECURE)"
  OLD_MAIL_FROM="$(env_get MAIL_FROM)"; OLD_MAIL_FROM_NAME="$(env_get MAIL_FROM_NAME)"
  OLD_ADMIN_EMAIL="$(env_get SEED_ADMIN_EMAIL)"
  OLD_ADMIN_PASSWORD="$(env_get SEED_ADMIN_PASSWORD)"
  OLD_MEMBER_PASSWORD="$(env_get SEED_MEMBER_PASSWORD)"
  OLD_ZOOM_KEY="$(env_get ZOOM_CONFIG_ENCRYPTION_KEY)"
  OLD_TOTP_KEY="$(env_get TOTP_ENCRYPTION_KEY)"
  OLD_MAILCHIMP_KEY="$(env_get MAILCHIMP_CONFIG_ENCRYPTION_KEY)"
  OLD_MARKETPLACE_API_URL="$(env_get MARKETPLACE_API_URL)"
  OLD_MARKETPLACE_API_TIMEOUT_MS="$(env_get MARKETPLACE_API_TIMEOUT_MS)"
  OLD_PACKAGE_STORAGE_DIR="$(env_get TOWNHALL_PACKAGE_STORAGE_DIR)"
  OLD_NODE_ENV="$(env_get NODE_ENV)"
  OLD_DATABASE_URL="$(env_get DATABASE_URL)"
  OLD_HOSTNAME="$(env_get HOSTNAME)"
  OLD_SENDMAIL_PATH="$(env_get TOWNHALL_SENDMAIL_PATH)"
fi
KEEP_ENV=0; [ "$ENV_EXISTS" = 1 ] && [ "$FORCE_ENV" = 0 ] && KEEP_ENV=1

# Resolve a setting: kept .env wins (with a conflict warning); otherwise
# explicit flag/env, then the old .env value as default, then fallback.
# Echoes the resolved value; warnings go to stderr.
resolve_kept() { # resolve_kept "--flag" explicit_flag explicit_value old_value ENV_KEY fallback
  if [ "$KEEP_ENV" = 1 ] && [ -n "$4" ]; then
    [ "$2" = 1 ] && warn_conflict "$1" "$3" "$4" "$5"
    printf '%s' "$4"
  elif [ "$2" = 1 ]; then printf '%s' "$3"
  elif [ -n "$4" ]; then printf '%s' "$4"
  else printf '%s' "$6"; fi
}

DOMAIN="$(resolve_kept --domain "$DOMAIN_EXPLICIT" "$DOMAIN" "$OLD_DOMAIN" TOWNHALL_DOMAIN "")"
BASE_PATH="$(resolve_kept --base-path "$BASE_PATH_EXPLICIT" "$BASE_PATH" "$OLD_BASE_PATH" TOWNHALL_BASE_PATH "")"
PORT="$(resolve_kept --port "$PORT_EXPLICIT" "$PORT" "$OLD_PORT" PORT 3000)"
SMTP_HOST="$(resolve_kept --smtp-host "$SMTP_HOST_EXPLICIT" "$SMTP_HOST" "$OLD_SMTP_HOST" SMTP_HOST "")"
SMTP_PORT="$(resolve_kept --smtp-port "$SMTP_PORT_EXPLICIT" "$SMTP_PORT" "$OLD_SMTP_PORT" SMTP_PORT 587)"
SMTP_USER="$(resolve_kept --smtp-user "$SMTP_USER_EXPLICIT" "$SMTP_USER" "$OLD_SMTP_USER" SMTP_USER "")"
SMTP_SECURE="$(resolve_kept --smtp-secure "$SMTP_SECURE_EXPLICIT" "$SMTP_SECURE" "$OLD_SMTP_SECURE" SMTP_SECURE "")"
MAIL_FROM="$(resolve_kept --mail-from "$MAIL_FROM_EXPLICIT" "$MAIL_FROM" "$OLD_MAIL_FROM" MAIL_FROM "")"
MAIL_FROM_NAME="$(resolve_kept --mail-from-name "$MAIL_FROM_NAME_EXPLICIT" "$MAIL_FROM_NAME" "$OLD_MAIL_FROM_NAME" MAIL_FROM_NAME TownHall)"
# A kept .env value wins over an explicit flag/env value (warned
# above), so that explicit choice must not be pushed to the database
# settings on an upgrade either — the kept value is not a new choice.
if [ "$KEEP_ENV" = 1 ] && [ -n "$OLD_MAIL_FROM" ]; then MAIL_FROM_EXPLICIT=0; fi
if [ "$KEEP_ENV" = 1 ] && [ -n "$OLD_MAIL_FROM_NAME" ]; then MAIL_FROM_NAME_EXPLICIT=0; fi
# SMTP password: kept .env wins; env SMTP_PASS fills a blank; never a flag.
if [ "$KEEP_ENV" = 1 ] && [ -n "$OLD_SMTP_PASS" ]; then
  [ -n "$SMTP_PASS" ] && [ "$SMTP_PASS" != "$OLD_SMTP_PASS" ] \
    && warn "SMTP_PASS from the environment ignored — keeping the SMTP_PASS already in .env (use --force-env to rewrite .env)."
  SMTP_PASS="$OLD_SMTP_PASS"
elif [ -z "$SMTP_PASS" ]; then
  SMTP_PASS="$OLD_SMTP_PASS"
fi
# APP_URL: kept wins; explicit next; default https://<domain><base-path>.
if [ "$KEEP_ENV" = 1 ] && [ -n "$OLD_APP_URL" ]; then
  [ "$APP_URL_EXPLICIT" = 1 ] && warn_conflict --app-url "$APP_URL" "$OLD_APP_URL" APP_URL
  APP_URL="$OLD_APP_URL"
elif [ "$APP_URL_EXPLICIT" = 0 ] && [ -n "$OLD_APP_URL" ] && [ "$FORCE_ENV" = 1 ]; then
  APP_URL="$OLD_APP_URL"
fi
# Admin email: explicit wins on first install; kept .env is the default.
if [ "$ADMIN_EMAIL_EXPLICIT" = 0 ] && [ -n "$OLD_ADMIN_EMAIL" ]; then ADMIN_EMAIL="$OLD_ADMIN_EMAIL"; fi
if [ "$KEEP_ENV" = 1 ] && [ "$ADMIN_EMAIL_EXPLICIT" = 1 ] && [ -n "$OLD_ADMIN_EMAIL" ] \
   && [ "$ADMIN_EMAIL" != "$OLD_ADMIN_EMAIL" ] && [ "$INSTALL_MODE" = upgrade ]; then
  warn "--admin-email '$ADMIN_EMAIL' noted, but an upgrade never changes the existing admin account (sign in with the current admin; use Admin > Users to change it)."
fi
# Seed/admin passwords already in .env are reused when needed (they are
# scrubbed after a successful install, so usually absent on a re-run).
[ -n "$ADMIN_PASSWORD" ] || ADMIN_PASSWORD="$OLD_ADMIN_PASSWORD"
[ -n "$MEMBER_PASSWORD" ] || MEMBER_PASSWORD="$OLD_MEMBER_PASSWORD"

# ------------------------------------------------------------------- inputs
if [ "$KEEP_ENV" = 0 ]; then
  [ -n "$DOMAIN" ] || prompt DOMAIN "Public domain (blank if none yet)" ""
  prompt PORT "App port" "$PORT"
elif [ -z "$DOMAIN" ] && interactive; then
  prompt DOMAIN "Public domain (blank if none yet)" ""
fi
[ -z "$DOMAIN" ] || valid_domain "$DOMAIN" || die "Enter a valid domain name, or leave it blank."
validate_port --port "$PORT"
case "$BASE_PATH" in ''|/*) ;; *) die "Base path must start with / (e.g. /townhall/demo), or be blank.";; esac
case "$BASE_PATH" in *[!A-Za-z0-9._~/-]*|*..*|*//*) die "Base path may contain only letters, numbers, dots, hyphens, underscores and slashes.";; esac
# Dot segments (/townhall/./demo, /townhall/.) would not match routing.
case "$BASE_PATH" in */./*|*/.|/.) die "Base path must not contain dot segments (. or ..), e.g. /townhall/demo.";; esac
BASE_PATH="${BASE_PATH%/}"

# APP_URL default + validation (before anything is written/migrated).
if [ -z "$APP_URL" ] && [ -n "$DOMAIN" ]; then APP_URL="https://$DOMAIN$BASE_PATH"; fi
if [ "$KEEP_ENV" = 0 ] && [ "$APP_URL_EXPLICIT" = 0 ] && interactive; then
  prompt APP_URL "Public app URL (blank if none yet)" "$APP_URL"
fi
if [ -n "$APP_URL" ]; then
  valid_app_url "$APP_URL" || die "--app-url must be an absolute http(s) URL without credentials, query or fragment, whose path equals the base path '${BASE_PATH:-<blank>}' (got '$APP_URL'; set --base-path to match the URL path, or fix --app-url)."
  APP_URL="$(printf '%s' "$APP_URL" | sed 's:/*$::')"
fi
# Mail defaults.
if [ -z "$MAIL_FROM" ] && [ -n "$DOMAIN" ]; then MAIL_FROM="notifications@$DOMAIN"; fi
if [ "$KEEP_ENV" = 0 ] && interactive; then
  prompt SMTP_HOST "SMTP host (blank = sendmail/localhost fallback)" "$SMTP_HOST"
  if [ -n "$SMTP_HOST" ]; then
    prompt SMTP_PORT "SMTP port" "$SMTP_PORT"
    prompt SMTP_USER "SMTP username (blank = no SMTP auth)" "$SMTP_USER"
    if [ -z "$SMTP_PASS" ] && [ -n "$SMTP_USER" ]; then
      prompt_secret SMTP_PASS "SMTP password" "(leave empty for none)"
    fi
  fi
  prompt MAIL_FROM "Notification From email (blank if none yet)" "$MAIL_FROM"
  prompt MAIL_FROM_NAME "Notification From name" "$MAIL_FROM_NAME"
elif [ "$SMTP_HOST_EXPLICIT" = 1 ] && [ -n "$SMTP_USER" ] && [ -z "$SMTP_PASS" ] && interactive; then
  prompt_secret SMTP_PASS "SMTP password" "(leave empty for none)"
fi
validate_port --smtp-port "$SMTP_PORT"
case "$SMTP_HOST" in *[!A-Za-z0-9._-]*|-*) die "SMTP host may contain only letters, numbers, dots, hyphens and underscores.";; esac
if [ -n "$SMTP_HOST" ] && [ "$SMTP_PORT" = 465 ] && [ -z "$SMTP_SECURE" ]; then SMTP_SECURE=1; fi
if [ -n "$MAIL_FROM" ]; then
  valid_email "$MAIL_FROM" || die "Notification From must be a valid email address (got '$MAIL_FROM')."
fi
if [ -n "$SMTP_HOST" ] && [ -n "$SMTP_USER" ] && [ -z "$SMTP_PASS" ]; then
  warn "SMTP user '$SMTP_USER' set but no SMTP password (SMTP_PASS) — mail sending may fail unless your relay allows unauthenticated sending from this server."
fi

# Admin/demo credentials — collected whenever they will be used: a
# first install (seeded or not, the shared script creates the admin)
# or a destructive re-seed. An upgrade never asks for / resets them.
if [ "$NEED_ADMIN_CREDS" = 1 ]; then
  # The shared script requires a name whenever an admin email is given.
  [ -n "$ADMIN_NAME" ] || ADMIN_NAME="Administrator"
  if interactive; then
    prompt ADMIN_NAME "ADMIN name" "$ADMIN_NAME"
    prompt ADMIN_EMAIL "ADMIN email" "$ADMIN_EMAIL"
  fi
  [ -n "$ADMIN_NAME" ] && [ "${#ADMIN_NAME}" -le 120 ] \
    || die "ADMIN name must be 1-120 characters." 
  ADMIN_EMAIL="$(printf '%s' "$ADMIN_EMAIL" | tr '[:upper:]' '[:lower:]')"
  if [ "$DO_SEED" = 1 ]; then validate_admin_email "$ADMIN_EMAIL" seed; else validate_admin_email "$ADMIN_EMAIL"; fi
  [ -n "$ADMIN_PASSWORD" ] || prompt_secret ADMIN_PASSWORD "ADMIN password (at least 8 characters, 8-72 bytes)"
  ensure_password ADMIN_PASSWORD "ADMIN  $ADMIN_EMAIL"
  validate_password "ADMIN password" "$ADMIN_PASSWORD"
fi
if [ "$DO_SEED" = 1 ]; then
  [ -n "$MEMBER_PASSWORD" ] || prompt_secret MEMBER_PASSWORD \
    "Demo member password — shared by ALL seeded demo accounts, incl. Board/Moderator (at least 8 characters, 8-72 bytes)"
  ensure_password MEMBER_PASSWORD \
    "DEMO MEMBER (shared by ALL seeded demo accounts, incl. Board/Moderator — change/delete demo accounts before real use)  emily@townhall.local"
  validate_password "Demo member password" "$MEMBER_PASSWORD"
fi

[ "${#SITE_NAME}" -le 200 ] || die "--site-name must be 200 characters or fewer."
if [ "${#COMPANY_NAME}" -gt 80 ]; then die "--company-name must be 80 characters or fewer."; fi
case "$COMPANY_NAME" in *'<'*|*'>'*) die "--company-name must not contain < or >.";; esac
if [ "${#MAIL_FROM_NAME}" -gt 80 ]; then die "--mail-from-name must be 80 characters or fewer."; fi
case "$MAIL_FROM_NAME" in *'<'*|*'>'*|*'"'*) die "--mail-from-name must not contain <, > or quotes.";; esac

# The shared settings script must exist before we write/migrate anything.
APPLY_SCRIPT="scripts/apply-install-settings.mjs"
if [ ! -f "$APPLY_SCRIPT" ]; then
  if [ "$DRY_RUN" = 1 ]; then
    warn "$APPLY_SCRIPT not found — a real install would stop here (it creates the admin account + default settings)."
  else
    die "$APPLY_SCRIPT not found. It is part of the TownHall package and creates the admin account + default settings; re-upload the complete project and re-run."
  fi
fi

# Take the cross-process install lock before anything is written.
acquire_install_lock

# ------------------------------------------------------------ .env handling
if [ "$KEEP_ENV" = 1 ]; then
  say "Existing .env found — keeping it (use --force-env to rewrite)"
  [ -n "$OLD_NODE_ENV" ] && [ "$OLD_NODE_ENV" != production ] \
    && warn "NODE_ENV in .env is '$OLD_NODE_ENV', not 'production' — leaving it as-is."
  if [ -z "$OLD_DATABASE_URL" ]; then
    # Kept .env with a missing/blank DATABASE_URL: backfill it from
    # the supplied database settings — the DB flags/env are USED here,
    # never silently ignored. Only the password is prompted for.
    echo "Existing .env has no DATABASE_URL — backfilling it from the supplied database settings ($DB_USER@$DB_HOST:$DB_PORT/$DB_NAME)."
    case "$DB_HOST" in ''|*[!A-Za-z0-9._-]*|-*) die "Database host may contain only letters, numbers, dots, hyphens and underscores.";; esac
    case "$DB_NAME" in ''|*[!A-Za-z0-9_]*) die "Database name may contain only letters, numbers and underscores.";; esac
    case "$DB_USER" in ''|*[!A-Za-z0-9._-]*|-*) die "Database user may contain only letters, numbers, dots, hyphens and underscores.";; esac
    validate_port --db-port "$DB_PORT"
    [ -n "$DB_PASSWORD" ] || prompt_secret DB_PASSWORD "Database password" "(required — the existing .env has no DATABASE_URL)"
    [ -n "$DB_PASSWORD" ] || die "The existing .env has no DATABASE_URL and no database password was supplied, so DATABASE_URL cannot be backfilled. Supply it via TOWNHALL_DB_PASSWORD (or --db-password), together with any --db-host/--db-port/--db-name/--db-user settings, and re-run."
    DATABASE_URL_VALUE="mysql://$(urlencode "$DB_USER"):$(urlencode "$DB_PASSWORD")@$DB_HOST:$DB_PORT/$DB_NAME"
    [ "$DB_SSL" = 1 ] && DATABASE_URL_VALUE="$DATABASE_URL_VALUE?sslaccept=strict"
    queue_backfill DATABASE_URL "$DATABASE_URL_VALUE"
    DATABASE_URL_EFFECTIVE="$DATABASE_URL_VALUE"
  else
    DATABASE_URL_EFFECTIVE="$OLD_DATABASE_URL"
    # Database flags cannot change a kept DATABASE_URL; say so plainly.
    if [ "$DB_HOST_EXPLICIT" = 1 ]; then warn_conflict --db-host "$DB_HOST" "$(db_url_part host)" DATABASE_URL; fi
    if [ "$DB_PORT_EXPLICIT" = 1 ]; then warn_conflict --db-port "$DB_PORT" "$(db_url_part port)" DATABASE_URL; fi
    if [ "$DB_NAME_EXPLICIT" = 1 ]; then warn_conflict --db-name "$DB_NAME" "$(db_url_part name)" DATABASE_URL; fi
    if [ "$DB_USER_EXPLICIT" = 1 ]; then warn_conflict --db-user "$DB_USER" "$(db_url_part user)" DATABASE_URL; fi
    if [ "$DB_SSL" = 1 ]; then
      case "$OLD_DATABASE_URL" in
        *sslaccept=*) ;;
        *) warn "--db-ssl ignored — the DATABASE_URL in the existing .env has no sslaccept parameter (use --force-env to rewrite .env).";;
      esac
    fi
  fi
  # Backfill only missing/blank keys. Existing secrets are never rotated;
  # Zoom and TOTP keys are independent values on a fresh install.
  [ -n "$OLD_ZOOM_KEY" ] || queue_backfill ZOOM_CONFIG_ENCRYPTION_KEY "$(gen_secret)$(gen_secret)"
  [ -n "$OLD_TOTP_KEY" ] || queue_backfill TOTP_ENCRYPTION_KEY "$(gen_secret)$(gen_secret)"
  [ -n "$OLD_NODE_ENV" ] || queue_backfill NODE_ENV production
  if [ -z "$OLD_DOMAIN" ] && [ -n "$DOMAIN" ]; then queue_backfill TOWNHALL_DOMAIN "$DOMAIN"; fi
  if [ -z "$OLD_BASE_PATH" ] && [ -n "$BASE_PATH" ]; then queue_backfill TOWNHALL_BASE_PATH "$BASE_PATH"; fi
  if [ -z "$OLD_PORT" ]; then queue_backfill PORT "$PORT"; fi
  if [ -z "$OLD_APP_URL" ] && [ -n "$APP_URL" ]; then queue_backfill APP_URL "$APP_URL"; fi
  if [ -z "$OLD_SMTP_HOST" ] && [ -n "$SMTP_HOST" ]; then queue_backfill SMTP_HOST "$SMTP_HOST"; fi
  if [ -z "$OLD_SMTP_PORT" ] && [ -n "$SMTP_HOST" ]; then queue_backfill SMTP_PORT "$SMTP_PORT"; fi
  if [ -z "$OLD_SMTP_USER" ] && [ -n "$SMTP_USER" ]; then queue_backfill SMTP_USER "$SMTP_USER"; fi
  if [ -z "$OLD_SMTP_PASS" ] && [ -n "$SMTP_PASS" ]; then queue_backfill SMTP_PASS "$SMTP_PASS"; fi
  if [ -z "$OLD_SMTP_SECURE" ] && [ -n "$SMTP_SECURE" ]; then queue_backfill SMTP_SECURE "$SMTP_SECURE"; fi
  if [ -z "$OLD_MAIL_FROM" ] && [ -n "$MAIL_FROM" ]; then queue_backfill MAIL_FROM "$MAIL_FROM"; fi
  if [ -z "$OLD_MAIL_FROM_NAME" ] && [ -n "$MAIL_FROM" ]; then queue_backfill MAIL_FROM_NAME "$MAIL_FROM_NAME"; fi
  if [ "$NEED_ADMIN_CREDS" = 1 ] && [ -z "$OLD_ADMIN_EMAIL" ]; then
    queue_backfill SEED_ADMIN_EMAIL "$ADMIN_EMAIL"
  fi
  apply_backfill
else
  # Fresh .env (or --force-env). Old Zoom/TOTP keys are preserved even
  # here: rotating them would orphan the encrypted Zoom secret / TOTP
  # secrets. Missing ones are generated independently.
  prompt DB_HOST "MySQL/MariaDB host" "$DB_HOST"
  prompt DB_PORT "MySQL/MariaDB port" "$DB_PORT"
  prompt DB_NAME "Database name" "$DB_NAME"
  prompt DB_USER "Database user" "$DB_USER"
  [ -n "$DB_PASSWORD" ] || prompt_secret DB_PASSWORD "Database password" "(required)"
  [ -n "$DB_PASSWORD" ] || die "External database needs a password (TOWNHALL_DB_PASSWORD or prompt). Create the database/user first — see INSTALL.md."
  case "$DB_HOST" in ''|*[!A-Za-z0-9._-]*|-*) die "Database host may contain only letters, numbers, dots, hyphens and underscores.";; esac
  case "$DB_NAME" in ''|*[!A-Za-z0-9_]*) die "Database name may contain only letters, numbers and underscores.";; esac
  case "$DB_USER" in ''|*[!A-Za-z0-9._-]*|-*) die "Database user may contain only letters, numbers, dots, hyphens and underscores.";; esac
  validate_port --db-port "$DB_PORT"
  ZOOM_KEY="$OLD_ZOOM_KEY"; [ -n "$ZOOM_KEY" ] || ZOOM_KEY="$(gen_secret)$(gen_secret)"
  TOTP_KEY="$OLD_TOTP_KEY"; [ -n "$TOTP_KEY" ] || TOTP_KEY="$(gen_secret)$(gen_secret)"
  DATABASE_URL_VALUE="mysql://$(urlencode "$DB_USER"):$(urlencode "$DB_PASSWORD")@$DB_HOST:$DB_PORT/$DB_NAME"
  [ "$DB_SSL" = 1 ] && DATABASE_URL_VALUE="$DATABASE_URL_VALUE?sslaccept=strict"

  DATABASE_URL_EFFECTIVE="$DATABASE_URL_VALUE"
  say "Writing .env (mode 600)"
  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] would write .env with DATABASE_URL=mysql://$DB_USER:****@$DB_HOST:$DB_PORT/$DB_NAME, PORT=$PORT, APP_URL=${APP_URL:-<blank>}, SMTP_HOST=${SMTP_HOST:-<blank>}, MAIL_FROM=${MAIL_FROM:-<blank>}, generated/preserved Zoom+TOTP keys"
  else
    umask 077
    {
      echo "# Written by install.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ). Never commit this file."
      echo "DATABASE_URL=$(env_quote "$DATABASE_URL_VALUE")"
      echo "PORT=$PORT"
      if [ -n "$OLD_HOSTNAME" ]; then echo "HOSTNAME=$(env_quote "$OLD_HOSTNAME")"
      else echo "# HOSTNAME=0.0.0.0  # optional listen address (default: all interfaces via server.js)"; fi
      echo "TOWNHALL_DOMAIN=$(env_quote "$DOMAIN")"
      echo "TOWNHALL_BASE_PATH=$(env_quote "$BASE_PATH")"
      echo "APP_URL=$(env_quote "$APP_URL")"
      echo "# SITE_URL=  # optional alias for APP_URL (APP_URL wins when both are set)"
      echo "SEED_ADMIN_EMAIL=$(env_quote "$ADMIN_EMAIL")"
      # Seed passwords are written only when seeding (the seed reads them
      # from the environment either way) and scrubbed after success.
      if [ "$DO_SEED" = 1 ]; then
        echo "SEED_ADMIN_PASSWORD=$(env_quote "$ADMIN_PASSWORD")"
        echo "SEED_MEMBER_PASSWORD=$(env_quote "$MEMBER_PASSWORD")"
      fi
      echo "SMTP_HOST=$(env_quote "$SMTP_HOST")"
      echo "SMTP_PORT=$SMTP_PORT"
      echo "SMTP_USER=$(env_quote "$SMTP_USER")"
      echo "SMTP_PASS=$(env_quote "$SMTP_PASS")"
      echo "SMTP_SECURE=$(env_quote "$SMTP_SECURE")"
      echo "MAIL_FROM=$(env_quote "$MAIL_FROM")"
      echo "MAIL_FROM_NAME=$(env_quote "$MAIL_FROM_NAME")"
      if [ -n "$OLD_SENDMAIL_PATH" ]; then echo "TOWNHALL_SENDMAIL_PATH=$(env_quote "$OLD_SENDMAIL_PATH")"
      else echo "# TOWNHALL_SENDMAIL_PATH=/usr/lib/sendmail  # optional sendmail override when SMTP_HOST is blank"; fi
      echo "ZOOM_CONFIG_ENCRYPTION_KEY=$(env_quote "$ZOOM_KEY")"
      echo "TOTP_ENCRYPTION_KEY=$(env_quote "$TOTP_KEY")"
      # Preserve a dedicated Mailchimp key if one was set (dropping
      # it orphans the stored Mailchimp API key); never generate one
      # here, or a key stored under the Zoom/TOTP fallback breaks.
      if [ -n "$OLD_MAILCHIMP_KEY" ]; then echo "MAILCHIMP_CONFIG_ENCRYPTION_KEY=$(env_quote "$OLD_MAILCHIMP_KEY")"; fi
      # Marketplace API key verification overrides (default URL needs
      # no setting). Demo mode is not preserved: reinstall = live.
      if [ -n "$OLD_MARKETPLACE_API_URL" ]; then echo "MARKETPLACE_API_URL=$(env_quote "$OLD_MARKETPLACE_API_URL")"; fi
      if [ -n "$OLD_MARKETPLACE_API_TIMEOUT_MS" ]; then echo "MARKETPLACE_API_TIMEOUT_MS=$(env_quote "$OLD_MARKETPLACE_API_TIMEOUT_MS")"; fi
      if [ -n "$OLD_PACKAGE_STORAGE_DIR" ]; then echo "TOWNHALL_PACKAGE_STORAGE_DIR=$(env_quote "$OLD_PACKAGE_STORAGE_DIR")"; fi
      echo "NODE_ENV=production"
    } > .env
    chmod 600 .env
  fi
fi

# Pass the effective DATABASE_URL explicitly to migrate/seed/settings
# (graphical parity): a stale inherited DATABASE_URL or a Prisma
# client resolving .env elsewhere must not redirect the install.
[ -n "${DATABASE_URL_EFFECTIVE:-}" ] && export DATABASE_URL="$DATABASE_URL_EFFECTIVE"

# ------------------------------------------------------- install + migrate
say "Installing dependencies"
if [ ! -f package-lock.json ]; then
  die "package-lock.json is missing, so packages cannot be installed exactly as tested. Restore it from the TownHall download and re-run."
fi
# Dependency lifecycle scripts must not inherit installer secrets —
# neither from the environment (stripped below) nor by reading the
# .env file, which is moved outside the app root for the npm ci
# and restored immediately after, success or failure.
ENV_STASH=""
if [ "$DRY_RUN" = 0 ] && [ -f .env ]; then
  ENV_STASH="$(mktemp "${TMPDIR:-/tmp}/townhall-env.XXXXXX")"
  chmod 600 "$ENV_STASH"
  mv .env "$ENV_STASH"
fi
NPM_CI_RC=0
run env -u DATABASE_URL -u TOWNHALL_DB_PASSWORD -u SMTP_PASS \
  -u SEED_ADMIN_PASSWORD -u SEED_MEMBER_PASSWORD -u INSTALLER_TOKEN \
  -u ZOOM_CONFIG_ENCRYPTION_KEY -u TOTP_ENCRYPTION_KEY \
  -u MAILCHIMP_CONFIG_ENCRYPTION_KEY npm ci --include=dev || NPM_CI_RC=$?
if [ -n "$ENV_STASH" ]; then
  mv "$ENV_STASH" .env
  chmod 600 .env
fi
[ "$NPM_CI_RC" = 0 ] || exit "$NPM_CI_RC"

say "Applying database migrations (prisma migrate deploy)"
# Existing databases recorded migrations 0-9 under unpadded names;
# rename those records first (no-op on a fresh database).
run node scripts/rename-legacy-migrations.mjs
run npx prisma migrate deploy

if [ "$DO_SEED" = 1 ]; then
  say "Seeding demo data (admin: $ADMIN_EMAIL)"
  echo "Note: the demo member password is shared by ALL seeded demo accounts,"
  echo "including Board and Moderator — change/delete demo accounts before real use."
  if [ "$DRY_RUN" = 1 ]; then echo "[dry-run] SEED_ADMIN_PASSWORD=**** SEED_MEMBER_PASSWORD=**** npm run db:seed"
  else SEED_ADMIN_EMAIL="$ADMIN_EMAIL" SEED_ADMIN_PASSWORD="$ADMIN_PASSWORD" \
         SEED_MEMBER_PASSWORD="$MEMBER_PASSWORD" npm run db:seed; fi
elif [ "$INSTALL_MODE" = upgrade ]; then
  echo "Seed skipped (already installed; use --seed to re-seed destructively)."
else
  echo "Demo data skipped — creating the admin account + default settings only."
fi

# Shared settings step (same contract as the graphical installer):
# creates the admin + default settings on first install (seeded or
# not); on upgrade it never resets the admin password and layout is
# passed only when explicitly requested. Every contract variable is
# set or unset explicitly so a stale environment cannot leak in.
# Notification From is passed to the settings script only on a first
# install or when explicitly given via flag/env — an upgrade must not
# overwrite a From address/name customised in Admin > Notifications
# with the .env/default values.
PASS_MAIL_FROM=0; PASS_MAIL_FROM_NAME=0
if [ "$INSTALL_MODE" = first ] && [ -n "$MAIL_FROM" ]; then
  PASS_MAIL_FROM=1; [ -n "$MAIL_FROM_NAME" ] && PASS_MAIL_FROM_NAME=1
fi
if [ "$MAIL_FROM_EXPLICIT" = 1 ] && [ -n "$MAIL_FROM" ]; then PASS_MAIL_FROM=1; fi
if [ "$MAIL_FROM_NAME_EXPLICIT" = 1 ] && [ -n "$MAIL_FROM_NAME" ]; then PASS_MAIL_FROM_NAME=1; fi
say "Applying install settings (mode: $INSTALL_MODE)"
if [ "$DRY_RUN" = 1 ]; then
  echo "[dry-run] INSTALL_MODE=$INSTALL_MODE node $APPLY_SCRIPT"
  echo "[dry-run]   admin: $([ "$NEED_ADMIN_CREDS" = 1 ] && echo "$ADMIN_EMAIL (password ****)" || echo 'unchanged (upgrade)')"
  echo "[dry-run]   layout: header=${HEADER_LAYOUT:-<unchanged>} footer=${FOOTER_LAYOUT:-<unchanged>}"
  if [ "$PASS_MAIL_FROM" = 1 ] || [ "$PASS_MAIL_FROM_NAME" = 1 ]; then
    echo "[dry-run]   notification From: $([ "$PASS_MAIL_FROM" = 1 ] && echo "$MAIL_FROM" || echo '<unchanged>') ($([ "$PASS_MAIL_FROM_NAME" = 1 ] && echo "$MAIL_FROM_NAME" || echo '<unchanged>'))"
  else
    echo "[dry-run]   notification From: <unchanged (upgrade; pass --mail-from/--mail-from-name to change it)>"
  fi
else
  (
    export INSTALL_MODE
    if [ "$NEED_ADMIN_CREDS" = 1 ]; then
      export INSTALL_ADMIN_EMAIL="$ADMIN_EMAIL"
      export INSTALL_ADMIN_PASSWORD="$ADMIN_PASSWORD"
    else
      # Upgrade: pass no admin vars at all — the existing admin (and
      # password) is left untouched, and a settings-only run cannot
      # fail for want of an admin password.
      unset INSTALL_ADMIN_EMAIL INSTALL_ADMIN_PASSWORD INSTALL_ADMIN_NAME
    fi
    if [ "$NEED_ADMIN_CREDS" = 1 ]; then export INSTALL_ADMIN_NAME="$ADMIN_NAME"; fi
    unset INSTALL_ZOOM_ACCOUNT_ID INSTALL_ZOOM_CLIENT_ID INSTALL_ZOOM_CLIENT_SECRET
    if [ -n "$SITE_NAME" ]; then export INSTALL_SITE_NAME="$SITE_NAME"; else unset INSTALL_SITE_NAME; fi
    if [ -n "$COMPANY_NAME" ]; then export INSTALL_COMPANY_NAME="$COMPANY_NAME"; else unset INSTALL_COMPANY_NAME; fi
    if [ -n "$LOGO_URL" ]; then export INSTALL_LOGO_URL="$LOGO_URL"; else unset INSTALL_LOGO_URL; fi
    if [ -n "$FOOTER_LOGO_URL" ]; then export INSTALL_FOOTER_LOGO_URL="$FOOTER_LOGO_URL"; else unset INSTALL_FOOTER_LOGO_URL; fi
    if [ "$INSTALL_MODE" = first ] || [ "$HEADER_LAYOUT_EXPLICIT" = 1 ]; then
      export INSTALL_HEADER_LAYOUT="$HEADER_LAYOUT"
    else unset INSTALL_HEADER_LAYOUT; fi
    if [ "$INSTALL_MODE" = first ] || [ "$FOOTER_LAYOUT_EXPLICIT" = 1 ]; then
      export INSTALL_FOOTER_LAYOUT="$FOOTER_LAYOUT"
    else unset INSTALL_FOOTER_LAYOUT; fi
    if [ "$PASS_MAIL_FROM" = 1 ]; then
      export INSTALL_NOTIFICATION_FROM_EMAIL="$MAIL_FROM"
    else unset INSTALL_NOTIFICATION_FROM_EMAIL; fi
    if [ "$PASS_MAIL_FROM_NAME" = 1 ]; then
      export INSTALL_NOTIFICATION_FROM_NAME="$MAIL_FROM_NAME"
    else unset INSTALL_NOTIFICATION_FROM_NAME; fi
    exec node "$APPLY_SCRIPT"
  )
fi

if [ "$SKIP_BUILD" = 0 ]; then
  say "Building for production (npm run build)"
  run env -u DATABASE_URL -u TOWNHALL_DB_PASSWORD -u SMTP_PASS \
    -u SEED_ADMIN_PASSWORD -u SEED_MEMBER_PASSWORD -u INSTALLER_TOKEN \
    -u ZOOM_CONFIG_ENCRYPTION_KEY -u TOTP_ENCRYPTION_KEY \
    -u MAILCHIMP_CONFIG_ENCRYPTION_KEY npm run build
fi

# Success: scrub seed passwords from .env (seeded or not), then write
# both install markers.
scrub_seed_passwords
write_markers

# ------------------------------------------------- deploy snippets + start
say "Writing deploy/ snippets (systemd, nginx, Caddy)"
NODE_BIN="$(command -v node)"
SERVER_NAME="${DOMAIN:-yourdomain.com}"
if [ "$DRY_RUN" = 1 ]; then
  echo "[dry-run] would write deploy/townhall.service, deploy/nginx-townhall.conf, deploy/Caddyfile.example"
else
  mkdir -p deploy public/uploads
  SERVICE_USER="${SUDO_USER:-$(id -un)}"
  if [ "$SERVICE_USER" = root ]; then
    SERVICE_USER=www-data
    warn "Installer is running as root; the systemd unit uses User=www-data instead of root. Create that user (or edit deploy/townhall.service) and make sure it can read/write $APP_DIR before enabling the service."
  fi
  cat > deploy/townhall.service <<EOF
[Unit]
Description=TownHall (Next.js)
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=PORT=$PORT
Environment=HOSTNAME=127.0.0.1
ExecStart=$NODE_BIN $APP_DIR/server.js
Restart=on-failure
RestartSec=5
User=${SERVICE_USER}
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=read-only
ReadWritePaths=$APP_DIR

[Install]
WantedBy=multi-user.target
EOF
  cat > deploy/nginx-townhall.conf <<EOF
# nginx reverse proxy for TownHall (your domain$BASE_PATH, incl. $BASE_PATH/install; no port in the URL). Put HTTPS in front (certbot etc.),
# then: sudo cp deploy/nginx-townhall.conf /etc/nginx/sites-available/townhall
#       sudo ln -s /etc/nginx/sites-available/townhall /etc/nginx/sites-enabled/
#       sudo nginx -t && sudo systemctl reload nginx
server {
    listen 80;
    server_name $SERVER_NAME;
    client_max_body_size 64m;   # profile videos / gallery uploads
$(if [ -n "$BASE_PATH" ]; then cat <<NGINX_LOC
    # Subpath install: proxy only the base path (proxy_pass without
    # a URI part forwards the full path; server.js strips the
    # prefix itself), and send the bare base path to its slash form.
    location = $BASE_PATH {
        return 308 $BASE_PATH/\$is_args\$args;
    }
    location $BASE_PATH/ {
NGINX_LOC
else echo "    location / {"; fi)
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  cat > deploy/Caddyfile.example <<EOF
# Caddy reverse proxy (automatic HTTPS). Merge into your Caddyfile:
$SERVER_NAME {
$(if [ -n "$BASE_PATH" ]; then cat <<CADDY_LOC
    # Subpath install: handle (not handle_path, which would strip
    # the prefix server.js expects to see).
    handle $BASE_PATH {
        reverse_proxy 127.0.0.1:$PORT
    }
    handle $BASE_PATH/* {
        reverse_proxy 127.0.0.1:$PORT
    }
CADDY_LOC
else echo "    reverse_proxy 127.0.0.1:$PORT"; fi)
    request_body {
        max_size 64MB
    }
}
EOF
fi

if [ "$SYSTEMD" = 1 ]; then
  say "Installing systemd unit"
  if [ "$DRY_RUN" = 1 ]; then echo "[dry-run] cp deploy/townhall.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now townhall"
  elif [ "$(id -u)" = 0 ]; then
    cp deploy/townhall.service /etc/systemd/system/townhall.service
    systemctl daemon-reload; systemctl enable --now townhall
  elif command -v sudo >/dev/null 2>&1; then
    sudo cp deploy/townhall.service /etc/systemd/system/townhall.service
    sudo systemctl daemon-reload; sudo systemctl enable --now townhall
  else
    warn "No root/sudo — install manually: sudo cp deploy/townhall.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now townhall"
  fi
fi

health_check() {
  command -v curl >/dev/null 2>&1 || { warn "curl not found; skipping health check."; return 0; }
  local url="http://127.0.0.1:$PORT$BASE_PATH/" code="" redirect="" result=""
  printf 'Health check %s ' "$url"
  for _ in $(seq 1 30); do
    result="$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$url" || echo '000 ')"
    code="${result%% *}"; redirect="${result#* }"
    # Compare the redirect PATH only, so /login?next=/install is not a hit.
    redirect_path="$(printf '%s' "$redirect" | sed 's|^https\{0,1\}://[^/]*||')"
    case "$redirect_path" in
      /install|/install/*|/install\?*|"$BASE_PATH/install"|"$BASE_PATH/install/"*|"$BASE_PATH/install\?"*)
        echo
        die "Health check FAILED: $url redirects to $redirect — the app still thinks TownHall is not installed (install.lock not seen by the running server, or the wrong app folder/port). Check that install.lock exists in $APP_DIR and restart the app."
        ;;
    esac
    case "$code" in 200|301|302|307|308) echo "-> HTTP $code OK"; return 0;; esac
    printf '.'; sleep 2
  done; echo
  warn "App did not answer on port $PORT yet (last HTTP $code). Check the process/logs."
  return 1
}

if [ "$START" = 1 ] && [ "$SYSTEMD" = 0 ]; then
  say "Starting TownHall on port $PORT (background, log: townhall.log)"
  if [ "$DRY_RUN" = 1 ]; then echo "[dry-run] PORT=$PORT nohup npm start > townhall.log 2>&1 &"
  else
    NODE_ENV=production PORT="$PORT" nohup npm start > townhall.log 2>&1 &
    echo "Started (PID $!). Stop it with: kill $!"
    health_check || true
  fi
elif [ "$SYSTEMD" = 1 ] && [ "$DRY_RUN" = 0 ]; then
  health_check || true
fi

# ------------------------------------------------------------------ finish
PUBLIC_BASE="${APP_URL:-https://${DOMAIN:-yourdomain.com}$BASE_PATH}"
if [ -z "$APP_URL" ]; then
  warn "APP_URL is blank: password-reset and notification email links cannot be built safely until you set APP_URL=https://yourdomain.com$BASE_PATH in .env and restart. Set it before inviting members."
elif case "$APP_URL" in http://*) true;; *) false;; esac; then
  warn "APP_URL uses http:// — email links (including password reset) will be sent over plain HTTP. Use https:// before going live."
fi
say "TownHall install complete"
cat <<EOF
  App folder : $APP_DIR
  Your site  : $PUBLIC_BASE/
  Sign in    : $PUBLIC_BASE/login.html
  Admin panel: $PUBLIC_BASE/admin
EOF
if [ "$INSTALL_MODE" = upgrade ]; then
  echo "  Admin login: unchanged (upgrade — sign in with your existing admin account${OLD_ADMIN_EMAIL:+; .env records $OLD_ADMIN_EMAIL})"
else
  echo "  Admin login: $ADMIN_EMAIL  (password: the one you entered/generated)"
fi
if [ "$DO_SEED" = 1 ]; then
  cat <<'EOF'
  Demo data  : installed. The demo member password is shared by ALL seeded
               demo accounts, including Board and Moderator — change their
               passwords or delete the demo accounts before real use.
EOF
fi
cat <<EOF

Start it (if not already running):
  PORT=$PORT npm start   # serves $PUBLIC_BASE/ (no port in the public URL)
  # or as a service:  sudo cp deploy/townhall.service /etc/systemd/system/
  #                   sudo systemctl daemon-reload && sudo systemctl enable --now townhall

Email / notifications:
  Notification From: ${MAIL_FROM:-<not set>} (${MAIL_FROM_NAME})
  Set and test the From address in Admin > Notifications after signing in.
  The From address should be on the same domain as your site
  (e.g. notifications@${DOMAIN:-yourdomain.com}) with SPF/DKIM/DMARC set up
  for that domain, or receiving servers may reject or spam-folder the mail.
  With no SMTP host configured, TownHall falls back to sendmail/localhost.

Before going live:
  * Put HTTPS in front (deploy/nginx-townhall.conf or deploy/Caddyfile.example).
  * Keep MySQL/MariaDB off the public internet; allow only this server to connect.
  * Back up the database AND public/uploads/ together.
  * .env holds secrets (mode 600) — never commit or share it.
    Seed password lines have been removed from .env automatically.
EOF
if [ "${#GENERATED_PASSWORDS[@]}" -gt 0 ]; then
  echo
  echo "Generated passwords — save these now, they are shown only once"
  echo "(they are not kept in .env):"
  printf '  %s\n' "${GENERATED_PASSWORDS[@]}"
fi
