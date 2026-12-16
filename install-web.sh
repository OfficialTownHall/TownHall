#!/usr/bin/env bash
# TownHall graphical installer launcher.
# Upload/unzip the app on your server, then run: ./install-web.sh
# It prints a private token URL — open it in your browser and follow the wizard.
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18.18+ is required but was not found. Install Node.js first: https://nodejs.org" >&2
  exit 1
fi
exec node installer/server.mjs "$@"
