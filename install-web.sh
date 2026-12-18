#!/usr/bin/env bash
# TownHall graphical installer launcher.
# Upload/unzip the app on your server, then run: ./install-web.sh
# It prints a private token URL — open it in your browser and follow the wizard.
# Requires Node.js 18.18 or newer (excluding 19.0-19.7, which Next.js
# does not support; 20 LTS recommended) with npm, plus a MySQL 8 or
# MariaDB 10.4+ database the wizard will ask you about.
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18.18+ is required but was not found. Install Node.js first: https://nodejs.org" >&2
  exit 1
fi
node_version="$(node --version 2>/dev/null || echo unknown)"
if ! node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  const ok = major === 18 ? minor >= 18
    : major === 19 ? minor >= 8
    : major > 19;
  process.exit(ok ? 0 : 1);
'; then
  echo "Node.js 18.18 or newer is required (19.0-19.7 are not supported; 20 LTS recommended), but found ${node_version}. Upgrade Node.js first: https://nodejs.org" >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required but was not found. It is normally installed with Node.js: https://nodejs.org" >&2
  exit 1
fi
exec node installer/server.mjs "$@"
