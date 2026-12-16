# Installing TownHall on a server

TownHall is a Next.js + MySQL application. Upload/unzip this project on
your server, run the installer, put HTTPS in front of it, and you are
live. There are **no default passwords** — the installer asks for the
seeded account passwords (or generates them and shows them once).

## Requirements

| Requirement | Notes |
| --- | --- |
| Node.js 18.18+ | 20 LTS recommended (Next.js 15). Includes npm. |
| MySQL 8 | Your own MySQL server, with a database/user that can create and alter tables. The installers have no Docker option. |
| Disk / internet | Writable app folder, 2 GB+ free recommended; outbound internet for npm downloads. |
| Free ports | App port (default 3000); MySQL reachable from the app server only. |
| HTTPS | Required for a public site (hosting-panel SSL / reverse proxy) |
| Install location | Domain root, or a subpath such as `/townhall/demo` (cPanel Application URL path + `TOWNHALL_BASE_PATH`) |

On cPanel/shared hosting, MySQL database/user names are usually
prefixed with your account name (e.g. `account_townhall`): create the
database and user in cPanel, add the user with **All Privileges**,
and enter the full prefixed names in the wizard.
| Disk | Project + `node_modules` + build output + `public/uploads/`; back up uploads with the database. |

## Easiest: graphical installer (install-web.sh)

TownHall also ships a **graphical web installer**. Install on your own domain:

1. Unzip `townhall-nextjs.zip` on your computer.
2. Upload the unzipped folder via FTP to your domain's server folder.
3. In your hosting panel, start the Node.js app for your domain
   with startup file `server.js` and Node 20 LTS (18.18+ minimum).
   Domain-root install: Application URL path blank, then go to
   **`https://yourdomain.com/install`**. Subpath install (for example
   `yourdomain.com/townhall/demo`): set the Application URL path to
   `townhall/demo`, add environment variable
   `TOWNHALL_BASE_PATH=/townhall/demo` before starting, then go to
   **`https://yourdomain.com/townhall/demo/install`**. No port number
   is needed either way. If cPanel shows a bot-check/firewall page
   before login, that is the host's bot protection — pass the check
   in that browser or ask the host to allowlist your connection.
4. Follow the wizard instructions.

Use the full private, token-protected link
`https://yourdomain.com/install?token=…` (the private token part is
shown in the Node.js app log in your hosting panel). Open it in your
browser and follow
the wizard:

1. **Welcome** — lists the **server requirements** first (Node.js
   18.18+ with npm; a MySQL 8 database server with a database/user
   that can create and alter tables; a writable app folder with
   2 GB+ free disk recommended; outbound internet for npm downloads;
   a free app port, plus a domain and HTTPS reverse proxy for a
   public site), then checks this server against them.
2. **Database** — enter **your own MySQL 8** host, port, database
   name, username and password (there is no Docker install option).
   **Test connection** verifies the login and creates the database
   if your user is allowed to.
3. **Your site** — site name, company/copyright name, domain,
   **application path** (blank for domain root, or your subpath such
   as `/townhall/demo`), app port, and the administrator's name,
   email and password (plus an optional member/demo password).
4. **Logo** — upload your logo (PNG/JPG/SVG/WebP/GIF, up to 5 MB, with
   preview) or use the **temporary TownHall logo** and change it later
   in Admin → Template → Styles.
5. **Header and footer layout** — choose with previews from the same
   layouts as Admin → Template → Header & Footer: header **Logo Left
   + Nav Right** (default), **Centered Logo**, **Stacked** or **Logo
   Right + Nav Left**; footer **Standard** (default), **Columns**,
   **Centered** or **Minimal**. The choices are saved on install.
6. **Options** — the wizard explicitly asks **“Install demo data?”**
   (yes: 10 members with filled profiles, 15 petitions, 23 blog
   posts with featured images, meetings, 6 forum categories with 48
   threads, 16 projects, 13 sprints, backlog and roadmap; no: start
   empty), plus production build and optional Zoom keys. Demo data
   can be removed later in Admin → Settings → Danger Zone →
   **Delete All Demo Data** (typed confirmation, ADMIN only).
7. **Review and install** — passwords are never shown. The installer
   then writes `.env` (mode `600`), saves the logo, connects to the
   database, runs `npm ci`, Prisma migrations, the demo-data seed if
   you said yes, applies the site/company/logo/layout choices and
   administrator account, runs the production build, writes
   subpath-aware `deploy/` systemd/nginx/Caddy files, generates the
   Zoom/TOTP encryption key, removes seed passwords from `.env`
   after seeding, and shows how to start TownHall (`npm start`).
   Restart the Node.js app in your hosting panel once afterwards.

Safety: the wizard only works with the one-time token from the
terminal and is reached on your own domain, never writes
passwords to its log, and after a successful install writes
`install.lock` and refuses to run again until you delete that file on
the server. Stop it with Ctrl+C when finished. `INSTALLER_PORT`,
`INSTALLER_HOST` and `INSTALLER_TOKEN` override the defaults.

## Quick install (Linux / macOS)

```bash
unzip townhall-nextjs.zip
cd townhall-nextjs
chmod +x install.sh
./install.sh            # interactive: domain, port, database, passwords
./install.sh --start    # ...or install and start it immediately
```

## Quick install (Windows)

```powershell
Expand-Archive townhall-nextjs.zip
cd townhall-nextjs
.\install.ps1           # add -Start to start it right away
```

If PowerShell refuses to run the script, allow it for this session:
`Set-ExecutionPolicy -Scope Process Bypass`.

## What the installer does

1. Lists the server requirements and checks Node.js ≥ 18.18 and npm.
2. Asks for the public domain, app port, **your own MySQL 8**
   database details, header/footer layout, whether to install demo
   data, and the seeded ADMIN/member passwords. Every answer can also come from flags or
   environment variables (below) for unattended installs.
3. Generates secrets (Zoom encryption key) and
   writes `.env` with mode `600`. An existing `.env` is **kept** on
   re-runs unless `--force-env` / `-ForceEnv` is given — the installer
   is idempotent and safe to re-run after an update.
4. Connects to your MySQL server (create the database/user first —
   SQL below; the graphical wizard can create the database if your
   user is allowed to).
5. Runs `npm ci` (or `npm install`), `npx prisma migrate deploy`,
   the demo-data seed if you answered yes (re-seeding later is
   destructive and needs `--seed` plus a typed confirmation),
   applies the header/footer layout, and `npm run build`.
6. Writes `deploy/` snippets: a systemd unit, an nginx reverse-proxy
   config and a Caddyfile example. With `--systemd` it also installs
   and enables the unit; with `--start` it starts the app and runs an
   HTTP health check, then open `https://yourdomain.com` (your own domain).

When it finishes it prints your domain URL, the admin login email, how
to start the app, and — only if it generated them — the seed passwords
**once**. Save those; they are also in `.env` until you remove the
`SEED_*_PASSWORD` lines (safe to do after first login if you will not
re-seed).

Sign in at `https://yourdomain.com/login.html`; the admin dashboard is at `https://yourdomain.com/admin`
(ADMIN/BOARD/MODERATOR accounts only). Seeded members use the member
password you set; replace the sample content before real use.

## Unattended / scripted install

Secrets are best passed as environment variables, not flags:

```bash
TOWNHALL_DOMAIN=yourdomain.com \
TOWNHALL_DB_HOST=db.internal TOWNHALL_DB_PORT=3306 \
TOWNHALL_DB_NAME=townhall TOWNHALL_DB_USER=townhall \
TOWNHALL_DB_PASSWORD='...' \
SEED_ADMIN_PASSWORD='...' SEED_MEMBER_PASSWORD='...' \
./install.sh --yes --domain yourdomain.com --port 3000
```

Useful flags: `--base-path /townhall/demo` (subpath install;
PowerShell `-BasePath`), `--dry-run` (print the plan, change nothing),
`--skip-seed` (empty database, no sample data), `--skip-build`,
`--force-env`, `--start`, `--systemd`, `--help` for the full list.
PowerShell equivalents: `-Yes -DryRun -SkipSeed -SkipBuild -ForceEnv
-Start -Db external -DbHost ... -Domain ... -Port ...`.

## Your own MySQL

Create an empty database and a dedicated user first, e.g. as a MySQL
administrator:

```sql
CREATE DATABASE townhall CHARACTER SET utf8mb4;
CREATE USER 'townhall'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
GRANT ALL PRIVILEGES ON townhall.* TO 'townhall'@'localhost';
FLUSH PRIVILEGES;
```

Adjust the host part (`'localhost'`, `'%'`, or the app server's
address) to where the app connects from. Never use the MySQL root
account for the app, and never expose port 3306 to the public
internet — only the app server needs to reach it.

## Running it for real

- **systemd (Linux):** `./install.sh --systemd`, or manually
  `sudo cp deploy/townhall.service /etc/systemd/system/`,
  `sudo systemctl daemon-reload`,
  `sudo systemctl enable --now townhall`. Edit the unit's `User=`
  line to a dedicated non-root user that owns the project folder.
  Logs: `journalctl -u townhall -f`.
- **Manual:** `npm start -- -p 3000` (log to a file / use your
  platform's process manager so it restarts on failure and reboot).
- **HTTPS:** put a reverse proxy in front — `deploy/nginx-townhall.conf`
  (add certificates, e.g. certbot) or `deploy/Caddyfile.example`
  (automatic HTTPS). Both already allow 64 MB uploads (profile videos,
  gallery photos).

## Updating an existing installation

1. Back up: database dump + `public/uploads/` + `.env`.
2. Replace the code with the new version, keeping `.env` and
   `public/uploads/`.
3. Re-run `./install.sh` — it keeps your `.env`, reinstalls, applies
   new migrations, rebuilds, and does **not** re-seed.
4. Restart the service (`sudo systemctl restart townhall`) and
   spot-check home, login and `/admin`.

Migrations currently run `0_init` through `16_security_hardening`;
the newest are `15_forum_moderation` (Admin → Forums management) and
`16_security_hardening` (encrypted two-factor secrets). Existing
databases must run `npx prisma migrate deploy` and restart. Read new
migration names before applying them to a live database; one
existing migration (`10_reset_petition_votes`) intentionally deletes
petition votes. There is no automatic down-migration — rollback means
restoring the backup.

## Configuration (.env)

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL connection string used by the app/Prisma. |
| `PORT`, `TOWNHALL_DOMAIN` | App port / public domain (deploy snippets). |
| `TOWNHALL_BASE_PATH` | Subpath installs only, e.g. `/townhall/demo`; must match the hosting-panel Application URL path. Blank = domain root. |
| `TOTP_ENCRYPTION_KEY` | Encrypts two-factor secrets; installers generate it. Falls back to `ZOOM_CONFIG_ENCRYPTION_KEY`. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_MEMBER_PASSWORD` | Install-time seed accounts. No defaults; removable after first login. |
| `ZOOM_CONFIG_ENCRYPTION_KEY` | Encrypts the stored Zoom client secret. Set before entering Zoom credentials in Admin → Settings; changing it means re-entering the secret. |
| `PASSWORD_RESET_DEV_TOKEN` | Development only. **Never set on a deployed site.** |

Restart the app after changing `.env`. Never commit or share it.

## Troubleshooting

- **"Node.js ... is too old"** — install Node 20 LTS and re-run.
- **Prisma P1001 (can't reach database)** — MySQL is not running or
  `DATABASE_URL` host/port/credentials are wrong; check the firewall
  allows the app server (and only it) to reach MySQL.
- **Seed refuses to run** — `SEED_ADMIN_PASSWORD` /
  `SEED_MEMBER_PASSWORD` are unset or under 8 characters. There are
  no default seed passwords to fall back on.
- **Port already in use** — re-run with `--port <free-port>` (and
  update the reverse proxy), or stop the other process.
- **Uploads disappear after redeploy** — `public/uploads/` must be on
  persistent disk (a volume on container/ephemeral hosting) and
  writable by the app user; back it up with the database.
- **Links lose the subpath / installer opens at the root** — the
  hosting-panel Application URL path and `TOWNHALL_BASE_PATH` must
  match exactly; restart the Node.js app after changing either.
- **Bot check before cPanel login** — host bot protection, not a
  password error; pass the check or ask the host to allowlist you.
- **Forgot the generated admin password** — it is in `.env`
  (`SEED_ADMIN_PASSWORD`) until you remove it; otherwise reset the
  account's password directly in the database or re-seed a fresh
  install. Change seeded passwords after first login.
