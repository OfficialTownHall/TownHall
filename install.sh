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
#   1. Lists server requirements and checks Node.js >= 18.18 and npm.
#   2. Asks for domain, app port, your MySQL 8 database details,
#      header/footer layout, whether to install demo data, and the
#      seeded admin/member passwords — or takes them
#      from flags/environment variables for unattended installs.
#   3. Generates secrets (database passwords, Zoom encryption key),
#      writes .env with mode 600 (an existing .env is kept unless
#      --force-env is given).
#   4. Connects to your MySQL server (no Docker install option).
#   5. npm ci (or npm install), prisma migrate deploy, seed (first run
#      only, unless --seed), production build.
#   6. Writes deploy/ snippets: systemd unit, nginx and Caddy reverse
#      proxy examples. Optionally installs the systemd unit (--systemd)
#      and/or starts the app and health-checks it (--start).
#
# There are no default passwords anywhere: seed passwords are prompted
# for, taken from the environment, or generated and shown once.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

# ---------------------------------------------------------------- options
DOMAIN="${TOWNHALL_DOMAIN:-}"
BASE_PATH="${TOWNHALL_BASE_PATH:-}"
PORT="${PORT:-3000}"
HEADER_LAYOUT="${TOWNHALL_HEADER_LAYOUT:-}"
FOOTER_LAYOUT="${TOWNHALL_FOOTER_LAYOUT:-}"
DEMO_DATA="${TOWNHALL_DEMO_DATA:-}"   # yes | no
DB_HOST="${TOWNHALL_DB_HOST:-127.0.0.1}"
DB_PORT="${TOWNHALL_DB_PORT:-3306}"
DB_NAME="${TOWNHALL_DB_NAME:-townhall}"
DB_USER="${TOWNHALL_DB_USER:-townhall}"
DB_PASSWORD="${TOWNHALL_DB_PASSWORD:-}"
ADMIN_EMAIL="${SEED_ADMIN_EMAIL:-admin@townhall.local}"
ADMIN_PASSWORD="${SEED_ADMIN_PASSWORD:-}"
MEMBER_PASSWORD="${SEED_MEMBER_PASSWORD:-}"
DRY_RUN=0; ASSUME_YES=0; START=0; SYSTEMD=0; FORCE_ENV=0
SKIP_SEED=0; FORCE_SEED=0; SKIP_BUILD=0; GENERATED_PASSWORDS=()

usage() {
  cat <<'EOF'
TownHall installer

Usage: ./install.sh [options]

  --domain <name>        Public domain (e.g. yourdomain.com)
  --base-path <path>     Subpath install, e.g. /townhall/demo (blank = domain root)
  --port <n>             App port (default 3000)
  --db-host <host>       MySQL host (default 127.0.0.1)
  --db-port <n>          MySQL port (default 3306)
  --header-layout <id>   logo-left|centered-logo|stacked|logo-right
  --footer-layout <id>   standard|columns|centered|minimal
  --demo-data yes|no     Install demo data?
  --db-name <name>       Database name (default townhall)
  --db-user <user>       Database user (default townhall)
  --db-password <pw>     Database password (prefer the env var below)
  --admin-email <email>  Seeded ADMIN email (default admin@townhall.local)
  --start                Start the app after installing + health-check
  --systemd              Install + enable the systemd unit (needs root/sudo)
  --seed                 (Re-)run the seed — DESTRUCTIVE: wipes app tables
  --skip-seed            Do not seed (fresh empty database)
  --skip-build           Skip the production build
  --force-env            Rewrite .env even if one already exists
  --yes                  Non-interactive: never prompt (env/flags/defaults)
  --dry-run              Print what would happen; change nothing
  -h, --help             This help

Environment variables (preferred over flags for secrets):
  TOWNHALL_DOMAIN, TOWNHALL_BASE_PATH, PORT, TOWNHALL_DB_HOST, TOWNHALL_DB_PORT,
  TOWNHALL_DB_NAME, TOWNHALL_DB_USER, TOWNHALL_DB_PASSWORD,
  TOWNHALL_HEADER_LAYOUT, TOWNHALL_FOOTER_LAYOUT, TOWNHALL_DEMO_DATA,
  SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_MEMBER_PASSWORD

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
    --domain) DOMAIN="$2"; shift 2;;
    --base-path) BASE_PATH="$2"; shift 2;;
    --port) PORT="$2"; shift 2;;
    --db) [ "$2" = external ] || { echo "ERROR: the Docker install option has been removed — provide your own MySQL 8 server." >&2; exit 2; }; shift 2;;
    --header-layout) HEADER_LAYOUT="$2"; shift 2;;
    --footer-layout) FOOTER_LAYOUT="$2"; shift 2;;
    --demo-data) DEMO_DATA="$2"; shift 2;;
    --db-host) DB_HOST="$2"; shift 2;;
    --db-port) DB_PORT="$2"; shift 2;;
    --db-name) DB_NAME="$2"; shift 2;;
    --db-user) DB_USER="$2"; shift 2;;
    --db-password) DB_PASSWORD="$2"; shift 2;;
    --admin-email) ADMIN_EMAIL="$2"; shift 2;;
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
prompt_secret() { # prompt_secret VAR "Question"  (empty = generate)
  local var="$1" q="$2" ans=""
  if interactive; then read -r -s -p "$q (leave empty to generate): " ans || true; echo; fi
  printf -v "$var" '%s' "$ans"
}
gen_secret() { # 32 url-safe chars
  if command -v openssl >/dev/null 2>&1; then openssl rand -base64 24 | tr -d '\n' | tr '+/' '-_';
  else head -c 24 /dev/urandom | base64 | tr -d '\n' | tr '+/' '-_'; fi
}
urlencode() { TOWNHALL_ENCODE_VALUE="$1" node -e 'process.stdout.write(encodeURIComponent(process.env.TOWNHALL_ENCODE_VALUE || ""))'; }
env_quote() { TOWNHALL_ENV_VALUE="$1" node -e 'process.stdout.write(JSON.stringify(process.env.TOWNHALL_ENV_VALUE || ""))'; }
valid_domain() { case "$1" in ''|*[!A-Za-z0-9.-]*|-*|*..*|.*|*-|*.) return 1;; *.*) return 0;; *) return 1;; esac; }

# ------------------------------------------------------------ sanity checks
[ -f package.json ] && [ -f prisma/schema.prisma ] \
  || die "Run install.sh from inside the TownHall project folder (package.json not found)."

say "Server requirements"
cat <<'REQ'
  * Node.js 18.18+ (20 LTS recommended) with npm
  * MySQL 8 database server + database/user that can create/alter tables
  * Writable app folder, 2 GB+ free disk recommended
  * Outbound internet for npm package downloads
  * Free TCP port for the app; domain + HTTPS reverse proxy for public use
REQ
say "Checking prerequisites"
command -v node >/dev/null 2>&1 || die "Node.js not found. Install Node.js 20 LTS (18.18+ required): https://nodejs.org"
command -v npm  >/dev/null 2>&1 || die "npm not found. It normally ships with Node.js."
NODE_VER="$(node -p 'process.versions.node')"
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>18||(a===18&&b>=18)?0:1)' \
  || die "Node.js $NODE_VER is too old — TownHall (Next.js 15) needs 18.18+ (20 LTS recommended)."
echo "Node.js $NODE_VER, npm $(npm --version)"

echo "Database: your own MySQL 8 server"
if [ -z "$HEADER_LAYOUT" ]; then
  HEADER_LAYOUT=logo-left
  if interactive; then
    echo "Header layout: 1) Logo Left + Nav Right (default)  2) Centered Logo  3) Stacked  4) Logo Right + Nav Left"
    prompt _hl "Choose header layout (1-4)" "1"
    case "$_hl" in 1) HEADER_LAYOUT=logo-left;; 2) HEADER_LAYOUT=centered-logo;; 3) HEADER_LAYOUT=stacked;; 4) HEADER_LAYOUT=logo-right;; *) die "Choose 1, 2, 3 or 4.";; esac
  fi
fi
case "$HEADER_LAYOUT" in logo-left|centered-logo|stacked|logo-right) ;; *) die "--header-layout must be logo-left, centered-logo, stacked or logo-right.";; esac
if [ -z "$FOOTER_LAYOUT" ]; then
  FOOTER_LAYOUT=standard
  if interactive; then
    echo "Footer layout: 1) Standard (default)  2) Columns  3) Centered  4) Minimal"
    prompt _fl "Choose footer layout (1-4)" "1"
    case "$_fl" in 1) FOOTER_LAYOUT=standard;; 2) FOOTER_LAYOUT=columns;; 3) FOOTER_LAYOUT=centered;; 4) FOOTER_LAYOUT=minimal;; *) die "Choose 1, 2, 3 or 4.";; esac
  fi
fi
case "$FOOTER_LAYOUT" in standard|columns|centered|minimal) ;; *) die "--footer-layout must be standard, columns, centered or minimal.";; esac
echo "Header layout: $HEADER_LAYOUT; footer layout: $FOOTER_LAYOUT"
if [ -z "$DEMO_DATA" ] && [ "$SKIP_SEED" = 0 ] && [ "$FORCE_SEED" = 0 ] && interactive; then
  while :; do
    prompt DEMO_DATA "Install demo data? (yes/no)" ""
    case "$DEMO_DATA" in yes|no) break;; *) echo "Please answer yes or no.";; esac
  done
fi
case "$DEMO_DATA" in ''|yes|no) ;; *) die "--demo-data must be yes or no.";; esac
[ "$DEMO_DATA" = no ] && SKIP_SEED=1
[ "$DEMO_DATA" = yes ] && FORCE_SEED=1

# ------------------------------------------------------------------- inputs
[ -n "$DOMAIN" ] || prompt DOMAIN "Public domain (blank if none yet)" ""
[ -z "$DOMAIN" ] || valid_domain "$DOMAIN" || die "Enter a valid domain name, or leave it blank."
prompt PORT "App port" "$PORT"
case "$PORT" in ''|*[!0-9]*) die "Port must be a number.";; esac

ENV_EXISTS=0; [ -f .env ] && ENV_EXISTS=1
if [ "$ENV_EXISTS" = 1 ] && [ "$FORCE_ENV" = 0 ]; then
  say "Existing .env found — keeping it (use --force-env to rewrite)"
  # Reuse stored values for the steps below (seed passwords, port...).
  # Parsed, not sourced, so passwords with shell metacharacters are safe.
  env_get() { sed -n "s/^$1=//p" .env | tail -1 | sed 's/^"//; s/"$//'; }
  v="$(env_get PORT)";                [ -n "$v" ] && PORT="$v"
  v="$(env_get SEED_ADMIN_EMAIL)";    [ -n "$v" ] && ADMIN_EMAIL="$v"
  v="$(env_get SEED_ADMIN_PASSWORD)"; [ -n "$v" ] && ADMIN_PASSWORD="$v"
  v="$(env_get SEED_MEMBER_PASSWORD)";[ -n "$v" ] && MEMBER_PASSWORD="$v"
  v="$(env_get TOWNHALL_DOMAIN)";     [ -n "$v" ] && DOMAIN="$v"
else
  prompt DB_HOST "MySQL host" "$DB_HOST"
  prompt DB_PORT "MySQL port" "$DB_PORT"
  prompt DB_NAME "Database name" "$DB_NAME"
  prompt DB_USER "Database user" "$DB_USER"
  [ -n "$DB_PASSWORD" ] || prompt_secret DB_PASSWORD "Database password"
  [ -n "$DB_PASSWORD" ] || die "External database needs a password (TOWNHALL_DB_PASSWORD or prompt). Create the database/user first — see INSTALL.md."
  case "$DB_HOST" in ''|*[!A-Za-z0-9._-]*|-*) die "Database host may contain only letters, numbers, dots, hyphens and underscores.";; esac
  case "$DB_NAME" in ''|*[!A-Za-z0-9_]*) die "Database name may contain only letters, numbers and underscores.";; esac
  case "$DB_USER" in ''|*[!A-Za-z0-9._-]*|-*) die "Database user may contain only letters, numbers, dots, hyphens and underscores.";; esac
  case "$BASE_PATH" in ''|/*) ;; *) die "Base path must start with / (e.g. /townhall/demo), or be blank.";; esac
  case "$BASE_PATH" in *[!A-Za-z0-9._~/-]*|*..*|*//*) die "Base path may contain only letters, numbers, dots, hyphens, underscores and slashes.";; esac
  BASE_PATH="${BASE_PATH%/}"
  case "$DB_PORT" in ''|*[!0-9]*) die "Database port must be a number.";; esac
  prompt ADMIN_EMAIL "Seeded ADMIN email" "$ADMIN_EMAIL"
  [ -n "$ADMIN_PASSWORD" ]  || prompt_secret ADMIN_PASSWORD  "Seeded ADMIN password (min 8 chars)"
  [ -n "$MEMBER_PASSWORD" ] || prompt_secret MEMBER_PASSWORD "Seeded member password (min 8 chars)"
  if [ -z "$ADMIN_PASSWORD" ];  then ADMIN_PASSWORD="$(gen_secret)";  GENERATED_PASSWORDS+=("ADMIN  $ADMIN_EMAIL  $ADMIN_PASSWORD"); fi
  if [ -z "$MEMBER_PASSWORD" ]; then MEMBER_PASSWORD="$(gen_secret)"; GENERATED_PASSWORDS+=("MEMBER emily@townhall.local  $MEMBER_PASSWORD"); fi
  [ "${#ADMIN_PASSWORD}" -ge 8 ]  || die "ADMIN seed password must be at least 8 characters."
  [ "${#MEMBER_PASSWORD}" -ge 8 ] || die "Member seed password must be at least 8 characters."

  ZOOM_KEY="$(gen_secret)$(gen_secret)"
  DATABASE_URL_VALUE="mysql://$(urlencode "$DB_USER"):$(urlencode "$DB_PASSWORD")@$DB_HOST:$DB_PORT/$DB_NAME"

  say "Writing .env (mode 600)"
  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] would write .env with DATABASE_URL=mysql://$DB_USER:****@$DB_HOST:$DB_PORT/$DB_NAME, generated secrets, PORT=$PORT"
  else
    umask 077
    cat > .env <<EOF
# Written by install.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ). Never commit this file.
DATABASE_URL=$(env_quote "$DATABASE_URL_VALUE")
PORT=$PORT
TOWNHALL_DOMAIN=$(env_quote "$DOMAIN")
TOWNHALL_BASE_PATH=$(env_quote "$BASE_PATH")
SEED_ADMIN_EMAIL=$(env_quote "$ADMIN_EMAIL")
SEED_ADMIN_PASSWORD=$(env_quote "$ADMIN_PASSWORD")
SEED_MEMBER_PASSWORD=$(env_quote "$MEMBER_PASSWORD")
ZOOM_CONFIG_ENCRYPTION_KEY=$(env_quote "$ZOOM_KEY")
TOTP_ENCRYPTION_KEY=$(env_quote "$ZOOM_KEY")
NODE_ENV=production
EOF
    chmod 600 .env
  fi
fi

# ------------------------------------------------------- install + migrate
say "Installing dependencies"
if [ -f package-lock.json ]; then run npm ci; else run npm install; fi

say "Applying database migrations (prisma migrate deploy)"
run npx prisma migrate deploy

MARKER=.townhall-installed
DO_SEED=0
if [ "$SKIP_SEED" = 1 ]; then DO_SEED=0
elif [ "$FORCE_SEED" = 1 ]; then DO_SEED=1
elif [ ! -f "$MARKER" ]; then DO_SEED=1; fi
if [ "$DO_SEED" = 1 ]; then
  if [ -f "$MARKER" ]; then
    if interactive; then
      prompt CONFIRM "Seeding WIPES all TownHall tables and recreates sample data. Type 'seed' to continue" ""
      [ "$CONFIRM" = seed ] || { echo "Seed skipped."; DO_SEED=0; }
    elif [ "${TOWNHALL_FORCE_SEED:-}" != 1 ]; then
      die "Refusing to re-seed (destructive) non-interactively. Set TOWNHALL_FORCE_SEED=1 only if you intend to wipe TownHall tables."
    fi
  fi
  if [ "$DO_SEED" = 1 ]; then
    say "Seeding sample data (admin: $ADMIN_EMAIL)"
    if [ "$DRY_RUN" = 1 ]; then echo "[dry-run] SEED_ADMIN_PASSWORD=**** SEED_MEMBER_PASSWORD=**** npm run db:seed"
    else SEED_ADMIN_EMAIL="$ADMIN_EMAIL" SEED_ADMIN_PASSWORD="$ADMIN_PASSWORD" \
           SEED_MEMBER_PASSWORD="$MEMBER_PASSWORD" npm run db:seed; fi
  fi
else
  echo "Seed skipped (already installed; use --seed to re-seed destructively, --skip-seed to skip on first install)."
fi

say "Applying header/footer layout ($HEADER_LAYOUT / $FOOTER_LAYOUT)"
if [ "$DRY_RUN" = 1 ]; then echo "[dry-run] save header_footer_layout header=$HEADER_LAYOUT footer=$FOOTER_LAYOUT"
else HEADER_LAYOUT="$HEADER_LAYOUT" FOOTER_LAYOUT="$FOOTER_LAYOUT" node -e '
const { PrismaClient } = require("@prisma/client");
(async () => { const prisma = new PrismaClient();
  const row = await prisma.siteSetting.findUnique({ where: { key: "header_footer_layout" } }).catch(() => null);
  let hf = {}; try { hf = JSON.parse(row?.value || "{}"); } catch {}
  const value = JSON.stringify({ navigation: "horizontal", ...hf, header: process.env.HEADER_LAYOUT, footer: process.env.FOOTER_LAYOUT, companyName: hf.companyName || "WebHosting.coop" });
  await prisma.siteSetting.upsert({ where: { key: "header_footer_layout" }, create: { key: "header_footer_layout", value }, update: { value } });
  await prisma.$disconnect(); console.log("Layout saved.");
})().catch((e) => { console.error(e.message); process.exit(1); });'
fi

if [ "$SKIP_BUILD" = 0 ]; then
  say "Building for production (npm run build)"
  run npm run build
fi
[ "$DRY_RUN" = 0 ] && touch "$MARKER"

# ------------------------------------------------- deploy snippets + start
say "Writing deploy/ snippets (systemd, nginx, Caddy)"
NODE_BIN="$(command -v node)"
SERVER_NAME="${DOMAIN:-yourdomain.com}"
if [ "$DRY_RUN" = 1 ]; then
  echo "[dry-run] would write deploy/townhall.service, deploy/nginx-townhall.conf, deploy/Caddyfile.example"
else
  mkdir -p deploy public/uploads
  cat > deploy/townhall.service <<EOF
[Unit]
Description=TownHall (Next.js)
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=PORT=$PORT
ExecStart=$NODE_BIN $APP_DIR/server.js
Restart=on-failure
RestartSec=5
User=${SUDO_USER:-$(id -un)}
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=read-only
ReadWritePaths=$APP_DIR

[Install]
WantedBy=multi-user.target
EOF
  cat > deploy/nginx-townhall.conf <<EOF
# nginx reverse proxy for TownHall (your domain, incl. /install; no port in the URL). Put HTTPS in front (certbot etc.),
# then: sudo cp deploy/nginx-townhall.conf /etc/nginx/sites-available/townhall
#       sudo ln -s /etc/nginx/sites-available/townhall /etc/nginx/sites-enabled/
#       sudo nginx -t && sudo systemctl reload nginx
server {
    listen 80;
    server_name $SERVER_NAME;
    client_max_body_size 64m;   # profile videos / gallery uploads
    location / {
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
    reverse_proxy 127.0.0.1:$PORT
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
  printf 'Health check http://127.0.0.1:%s/ ' "$PORT"
  for _ in $(seq 1 30); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/" || echo 000)"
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
say "TownHall install complete"
cat <<EOF
  App folder : $APP_DIR
  Your domain: https://${DOMAIN:-yourdomain.com}/
  Sign in    : https://${DOMAIN:-yourdomain.com}/login.html
EOF
[ -n "$DOMAIN" ] && echo "  Domain     : https://$DOMAIN/  (after reverse proxy + HTTPS, see deploy/)"
cat <<EOF
  Admin login: $ADMIN_EMAIL  (password: the one you entered/generated)
  Admin panel: /admin

Start it (if not already running):
  PORT=$PORT npm start   # serves your domain and /install (no port in the URL)
  # or as a service:  sudo cp deploy/townhall.service /etc/systemd/system/
  #                   sudo systemctl daemon-reload && sudo systemctl enable --now townhall

Before going live:
  * Put HTTPS in front (deploy/nginx-townhall.conf or deploy/Caddyfile.example).
  * Keep MySQL off the public internet; allow only this server to connect.
  * Back up the database AND public/uploads/ together.
  * .env holds secrets (mode 600) — never commit or share it.
    Seed password lines are removed from .env automatically after seeding.
EOF
if [ "${#GENERATED_PASSWORDS[@]}" -gt 0 ]; then
  echo
  echo "Generated seed passwords — save these now, they are shown only once"
  echo "(they are removed from .env after seeding):"
  printf '  %s\n' "${GENERATED_PASSWORDS[@]}"
fi
