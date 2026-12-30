# Installing TownHall on a server

TownHall is a Next.js + MySQL application. Upload/unzip this project on
your server, run the installer, put HTTPS in front of it, and you are
live. There are **no default passwords** — you choose the administrator
password during installation (both installers always create your
administrator account, even if you install no demo data). The
member/demo password is optional: if you leave it blank, a random one
is generated. In the **graphical installer** that generated member
password is **not shown anywhere and is scrubbed from `.env` after
install, so it cannot be recovered** — enter a member password if you
want to sign in as the demo member `emily.chen` right away, or reset
that account's password later in Admin → Members → Change Password.
The **command-line installers** instead print any generated passwords
once when they finish; save them then, because they are scrubbed from
`.env` after install.

## This package (updated December 27, 2026)

December 30, 2026 default-theme logo integration: the WebHosting Cooperative (Current / Default) theme uses the supplied TownHall logo in the public header, lightened footer variant, favicon, auth pages, Admin Theme card and permanent navy admin panel; switching to another theme and back restores it. The legacy logo-header.jpg/logo-footer.jpg fallbacks were re-rendered as TownHall artwork (no WebHosting.coop logo remains in the app). The installer wizard (header, footer, logo-step preview and favicon) uses the same supplied TownHall logo, cache-busted, and choosing "Use the TownHall logo" installs it as the default public logo.

This `townhall-nextjs.zip` includes the graphical installer
(`installer/`, served at `/install`), the command-line installers
(`install.sh`, `install.ps1`, `install-web.sh`), and the current
TownHall application with all 27 Prisma migrations (`00_init`
through `26_plugin_runtime`; no new migration on December 27).
December 27, 2026 application changes: an activated Marketplace
template now applies its full information architecture — uploading
the package extracts its six pages (Home, TownHall, Blog, Meetings,
Forums, Projects), stylesheet and its own images, sanitized
server-side with package JavaScript never extracted or run, and
**Activate** serves the template's own navigation, section order
and correct images on those six public pages (other public pages
keep the palette/layout pass; the admin panel always stays navy
blue; templates uploaded before December 27 keep palette-only
behaviour until re-uploaded and re-activated, e.g. Cooperative
Commons); the public top bar is session-aware (signed in: Join
Now / Login hidden, My Profile + photo dropdown shown; signed
out: My Profile/photo dropdown removed, Join Now / Login shown);
the homepage news heading is “TownHall News”, replacing “Web
Hosting Cooperative News”; and login, register and
forgot-password each have a distinct image and their own tutorial
video. The Marketplace catalog now lists 96 products — 48 templates
and 48 plugins. Later on December 27, Marketplace browsing was
polished: each template page shows eight screenshot thumbnails you
can open larger (Featured, Home, TownHall, Blog, Meetings, Forums,
Projects and Mobile), a **Demo** button and one **Write a Review**
button; all 48 template explainer videos were remade with
full-screen photos, the website screenshot shown full-frame at the
start and the TownHall logo intro before and outro after — template
videos have no closed captions (the written transcript is still
there), while plugin videos keep their captions. The buy → copy API
key → upload package ZIP → paste key → **Activate** flow was
checked end to end in sandbox testing for a plugin and for
templates; a template package ZIP holds 18 files (its six pages,
stylesheet and photos), and an API key for the wrong kind of
product is rejected. It also includes the December 26, 2026
audit and security fixes (plugin trust-boundary allowlisting,
least-privilege BOARD defaults on fresh installs, capped list and
outbound-response sizes, and the styled plugin page), the Full User
Guide with a video tutorial for each of its 18 sections in Admin →
**Documentation**, create-a-template / create-a-plugin documentation,
and the Marketplace flow: copy the API key shown on screen or in
My Downloads, download the package ZIP alone, upload it in Admin →
Templates/Plugins, paste the key, and choose **Activate**. The admin
panel logo is permanently the TownHall logo from townhall.software;
only the public-site logo can be changed (Admin → Template → Logo).
The TownHall page subheader says “TownHall” once: its default
tagline is “Your Voice, Your Vote — Shape It Together.” (fresh
installs seed this tagline; an unchanged legacy default is treated
as uncustomised, while a custom Admin → Settings tagline still wins).
The supplied TownHall logo is used in the public navigation, footer,
admin panel and installer, and scales proportionally in the header so
the logo and mobile menu button stay on one row from 320px phones
through tablet and desktop widths. December 26, 2026 installer audit: the wizard is themed to townhall.software (navy/blue/amber, pill buttons) and uses the supplied TownHall logo in its header, footer, logo step and favicon, scaling proportionally at phone widths; fixed an undefined CSS variable, MariaDB-client TLS flag, UTF-8 request body handling, invalid logo-mode validation, honest requirement labels, and finish-screen handling if the installer restarts.
Also in this package: Admin → Template → Theme names the default
theme **WebHosting Cooperative (Current / Default)** and shows the
supplied TownHall logo on its card; the login, register and
forgot-password pages each show a distinct image with a play
button that opens that page's own tutorial video in a modal
(logo intro/outro, captions and transcript included; an
admin-uploaded custom login image still overrides the default
image); and the Admin Overview graph has five summary statistic
cards under it (total, average per period, peak period, latest
period, active periods) that follow the Statistic/Timeframe/Graph
Type choices and are included in the XLS export.
Second December 26, 2026 installer audit: non-text Zoom fields and
a non-boolean database-TLS value are now rejected at validation
instead of crashing mid-install or silently enabling TLS, the
database connection test rejects non-text fields with a plain
message instead of a raw Node error, an oversized request now
returns a clean "Request too large" (413) instead of a reset
connection, the Disk space requirement says "Needed" (not
"Optional") under 2 GB free, and the wizard no longer warns about
a "NaN" app port or rejects an SVG logo whose system reports an
empty file type.
Existing databases keep their stored role permissions — review
Admin → Roles after upgrading if you want the new BOARD defaults.

## Requirements

| Requirement | Notes |
| --- | --- |
| Node.js 18.18+ (except 19.0–19.7) | 20 LTS recommended (Next.js 15). Includes npm. Node 19.0–19.7 is not supported. |
| MySQL 8 or MariaDB 10.4+ | Your own MySQL 8 / MariaDB 10.4-or-newer server, with a database/user that can create and alter tables. The installers have no Docker option. |
| Disk / internet | Writable app folder, 2 GB+ free recommended (project + `node_modules` + build output + `public/uploads/`); outbound internet for npm downloads. Back up uploads with the database. |
| Free ports | App port (default 3000); MySQL reachable from the app server only. |
| HTTPS | Required for a public site (hosting-panel SSL / reverse proxy) |
| Install location | Domain root, or a subpath such as `/townhall/demo` (cPanel Application URL path + `TOWNHALL_BASE_PATH`) |

On cPanel/shared hosting, MySQL database/user names are usually
prefixed with your account name (e.g. `account_townhall`): create the
user in cPanel, add the user with **All Privileges**, and enter the
full prefixed names in the wizard. The installer creates the database
if it is missing and your database user has permission to; if your
host does not allow that (common on cPanel), create the database in
your hosting panel first.

## Easiest: graphical installer (install-web.sh)

TownHall also ships a **graphical web installer**. Install on your own domain:

1. Unzip `townhall-nextjs.zip` on your computer.
2. Upload the unzipped folder via FTP to your domain's server folder.
3. In your hosting panel, start the Node.js app for your domain
   with startup file `server.js` and Node 20 LTS (18.18+ minimum,
   except 19.0–19.7, which is not supported).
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

There are two ways to reach the wizard — use the one that matches how
you started it:

- **Hosting panel (recommended):** the Node.js app you started above
  (`server.js`) serves the installer on your own domain. The private,
  token-protected link `https://yourdomain.com/install?token=…` is
  printed in the Node.js app log in your hosting panel; copy the whole
  link (subpath installs include the subpath before `/install`). No
  port number is needed. Keep the link private: the token is reusable
  until the Node.js app is restarted (the cookie it sets in your
  browser lasts 24 hours), and with the token the install status can
  still be read after the installer has locked.
- **Standalone server (advanced):** run `./install-web.sh` in a
  terminal on the server; it prints the same kind of private
  token-protected `/install` link in that terminal. Put it behind your
  domain's HTTPS reverse proxy, or set `INSTALLER_HOST=127.0.0.1` and
  tunnel to it. `INSTALLER_PORT`, `INSTALLER_HOST` and
  `INSTALLER_TOKEN` override the defaults, and Ctrl+C stops it.

Open the full private link in your browser and follow the wizard:

1. **Welcome** — lists the **server requirements** first (Node.js
   18.18+ with npm, except Node 19.0–19.7; a MySQL 8 or MariaDB 10.4+ database server with a database/user
   that can create and alter tables; a writable app folder with
   2 GB+ free disk recommended; outbound internet for npm downloads;
   a free app port, plus a domain and HTTPS reverse proxy for a
   public site), then checks this server against them.
2. **Database** — enter **your own MySQL 8 / MariaDB 10.4+** host, port, database
   name, username and password (there is no Docker install option).
   **Test connection** verifies the login and creates the database
   if it is missing and your user is allowed to; otherwise create
   the database in your hosting panel first, then test again.
3. **Your site** — site name, company/copyright name, domain,
   **application path** (blank for domain root, or your subpath such
   as `/townhall/demo`), app port, the administrator's name,
   email and password, an optional member/demo password (in the
   wizard, blank = generated, not shown and not recoverable — enter
   one to sign in as `emily.chen`, otherwise reset it later in
   Admin → Members), and an optional **system email** address — the default From for all TownHall email (use an address on the same domain as the site; in the wizard, leaving it blank makes the administrator email the system email until you set an own-domain address in Admin → Notifications).
4. **Logo** — upload your logo (PNG/JPG/SVG/WebP/GIF, up to 5 MB, with
   preview) or keep the **default TownHall logo** and change it later
   in Admin → Template → **Logo** (Styles holds only Colour Scheme
   and Site Font; the admin panel logo is permanent).
5. **Header and footer layout** — choose with previews from the same
   layouts as Admin → Template → Header & Footer: header **Logo Left
   + Nav Right** (default), **Centered Logo**, **Stacked** or **Logo
   Right + Nav Left**; footer **Standard** (default), **Columns**,
   **Centered** or **Minimal**. The choices are saved on install.
6. **Options** — the wizard explicitly asks **“Install demo data?”**
   and you must answer yes or no; choosing yes also requires ticking
   a confirmation checkbox acknowledging that installing demo data
   demo data replaces existing TownHall data in this database — content, users, site settings (theme/About/styles reset), policies and the stored Mailchimp API key are deleted; user-created tickets, forum categories and Zoom settings are kept. Back up first in the database (yes: 10 users with filled profiles, 15 petitions with 0 votes,
   23 blog posts with featured images, 6 meetings, 6 forum categories
   with 48 threads, 16 projects, 13 sprints, backlog, roadmap,
   10 support tickets and 12 newsletter subscribers (10 subscribed,
   2 unsubscribed);
   no: start empty — your administrator account is still created, but no petition/forum categories or policy pages are created; add them in Admin, or install demo data and later Delete All Demo Data, which keeps them),
   plus optional Zoom keys. The production build always runs in the
   graphical installer (it is not optional). Demo data can be removed
   later in Admin → General Settings → Danger Zone → **Delete All Demo Data**
   (typed DELETE, ADMIN only): it deletes all content and all users
   except the signed-in administrator, and keeps settings, policies,
   categories, roles and the audit log; uploaded files are not
   deleted.
7. **Review and install** — passwords are never shown. The installer
   then writes `.env` (mode `600`), saves the logo, connects to the
   database, runs `npm ci`, the 27 Prisma migrations (`00_init`
   through `26_plugin_runtime`), the demo-data seed if you
   said yes, applies the site/company/logo/layout choices, creates
   your administrator account (with or without demo data), writes
   `APP_URL` from your domain, runs the production build (mandatory),
   writes subpath-aware `deploy/nginx.conf`, `deploy/Caddyfile` and `deploy/townhall.service`,
   generates separate Zoom and TOTP encryption keys, scrubs the seed
   passwords from `.env` after install, and writes both
   `install.lock` and `.townhall-installed` (either marker locks the
   graphical wizard; CLI re-runs are upgrades). When the wizard finishes, restart the Node.js app in
   your hosting panel once, then open your domain.

Safety: the wizard only works with the private installation token
(from the hosting-panel app log, or from the terminal for the
standalone route). The token is reusable until the app is restarted
(the cookie it sets lasts 24 hours), and with the token the install
status can still be read after the installer has locked, so keep the
link private. The wizard is reached on your own domain, never writes
passwords to
its log, and after a successful install writes both `install.lock`
and `.townhall-installed` and refuses to run again while either file
exists. Delete both on the server only if you really want to
reinstall — re-running the installer and re-seeding wipes existing
data.

## Quick install — command line (advanced / developer)

The graphical wizard above is the recommended route. The CLI
installers below are for server administrators and developers.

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

1. Lists the server requirements and checks Node.js ≥ 18.18
   (except 19.0–19.7, which is not supported) and npm.
2. Asks for the public domain, app port, **your own MySQL 8 /
   MariaDB 10.4+** database details, header/footer layout, whether
   to install demo data (you must answer yes or no; a
   non-interactive CLI run seeds demo data only when it is
   explicitly requested with `--demo-data yes` — PowerShell
   `-DemoData yes`), the administrator password (the admin account
   is created even with no demo data), an optional member/demo
   password (blank = generated; the CLI prints generated passwords
   once when it finishes, then scrubs them from `.env` — save them
   then, or reset `emily.chen` later in Admin → Members), and an
   optional notification From address (in the CLI, blank defaults
   to `notifications@<your domain>`).
   Every answer can also come from flags or
   environment variables (below) for unattended installs.
3. Generates secrets (separate Zoom and TOTP encryption keys), writes `APP_URL` from your domain, and
   writes `.env` with mode `600`. An existing `.env` is **kept** on
   re-runs unless `--force-env` / `-ForceEnv` is given — the installer
   is idempotent and safe to re-run after an update.
4. Connects to your MySQL server. The graphical wizard creates the
   database if it is missing and your database user has permission
   to (when the `mysql` client is available); the CLI installers do
   not create it — create the database in your hosting panel first
   (or with the SQL below).
5. Runs `npm ci` (or `npm install`), `npx prisma migrate deploy`,
   the demo-data seed only if you answered yes (or explicitly
   requested it non-interactively with `--demo-data yes`;
   re-seeding later is
   destructive and needs `--seed` plus a typed confirmation),
   applies the header/footer layout plus the default settings
   (ticket/newsletter settings, role permissions and notification
   templates are created if missing — also on a no-demo-data
   install and on upgrades, without overwriting saved values),
   and `npm run build`.
6. Writes `deploy/` snippets — the CLI names are
   `deploy/townhall.service` (systemd unit),
   `deploy/nginx-townhall.conf` and `deploy/Caddyfile.example`
   (the graphical wizard instead writes `deploy/nginx.conf` and
   `deploy/Caddyfile`). Both installers write `install.lock` and
   `.townhall-installed`. The graphical wizard refuses to run again
   while either marker exists; the CLI installers treat either
   marker as an existing install and re-run as an upgrade (no seed,
   administrator password unchanged). Deleting both markers and
   re-running the graphical wizard is a fresh reinstall, not an
   upgrade: it resets the administrator password to the newly
   entered one and overwrites site/company/logo/layout/system-email. With `--systemd` it also installs
   and enables the unit; with `--start` it starts the app and runs an
   HTTP health check, then open `https://yourdomain.com` (your own domain).

When it finishes it prints your domain URL, the admin login email and
how to start the app. Any passwords the CLI generated for you (for
example a member password you left blank) are printed once at the
end — save them then, because the seed passwords are scrubbed from
`.env` after install and cannot be recovered afterwards; if you lose
one, reset that account (for example `emily.chen`) in Admin → Members
→ Change Password.

Sign in at `https://yourdomain.com/login.html`; the admin dashboard is at `https://yourdomain.com/admin`
(ADMIN/BOARD/MODERATOR accounts only). On a subpath install, prefix
both paths with the subpath (for example
`https://yourdomain.com/townhall/demo/admin`). With demo data the
administrator username is `DavinciEffect` only when the administrator
name you entered is Brian Modansky; otherwise (and on an empty
install) the administrator's starting username is derived from the
part of the admin email before `@`. The demo member is
`emily.chen`. Seeded members
use the member password you set; replace the sample content before
real use.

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

Useful flags: `--demo-data yes|no` (PowerShell `-DemoData yes|no`;
a non-interactive run seeds demo data only with `--demo-data yes`),
`--base-path /townhall/demo` (subpath install;
PowerShell `-BasePath`), `--dry-run` (print the plan, change nothing),
`--skip-seed` (empty database, no sample data — the administrator is still created), `--skip-build` (CLI only, and on a first install only when `.next/BUILD_ID` already exists; the graphical build is mandatory),
`--force-env`, `--start`, `--systemd`, `--help` for the full list.
PowerShell equivalents: `-Yes -DryRun -SkipSeed -SkipBuild -ForceEnv
-Start -DbHost ... -Domain ... -Port ...`.

## Your own MySQL / MariaDB

MySQL 8 and MariaDB 10.4+ are both supported.

The graphical wizard creates the database if it is missing and your
database user has permission to (when the `mysql` client is
available); the CLI installers do not — create an empty database
in your hosting panel first (or with the SQL below), with a dedicated
user, e.g. as a MySQL administrator:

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

> **Keep these files from the old install:** `.env`,
> `public/uploads/`, `storage/` (Marketplace package ZIPs), `install.lock` and `.townhall-installed`. If the
> marker files (`install.lock` / `.townhall-installed`) are lost, the
> installer will offer to run again — and re-running it / re-seeding
> **wipes existing data**. Never delete them during an update.

1. Back up: database dump + `public/uploads/` + `storage/` + `.env` +
   `install.lock` + `.townhall-installed`.
2. Replace the code with the new version, keeping `.env`,
   `public/uploads/`, `storage/`, `install.lock` and `.townhall-installed`.
3. Re-run `./install.sh` — it keeps your `.env`, reinstalls, applies
   new migrations, rebuilds, and does **not** re-seed.
4. Restart the service (`sudo systemctl restart townhall`) and
   spot-check home, login and `/admin`.

Migrations are 27 in total, `00_init` through
`26_plugin_runtime`; the newest are `17_employment_history`
(Complete Profile employment history), `18_promo_logo_default`
(default TownHall logo) `19_company_name_townhall` (company name TownHall) and
`20_support_tickets` (support ticket system), `21_newsletter` (newsletter email list, settings and Mailchimp sync) and `22_newsletter_contact_name_tags` (contact name/tags) and `23_reset_voting_polls` (resets all petition votes to 0 and reactivates petitions), `24_email_verification_ticket_reply_token`, `25_marketplace_licensing` (InstalledProduct/API-key activation) and `26_plugin_runtime` (plugin records/settings). Existing databases must run `npx prisma migrate deploy`
and restart. The installers first run the legacy-migration rename shim
(`scripts/rename-legacy-migrations.mjs`), which renames any legacy
unpadded migration records in `_prisma_migrations` to the current
zero-padded names so Prisma does not try to re-apply them; it is a
no-op on a fresh database. Read new migration names before applying
them to a live database; two existing migrations
(`10_reset_petition_votes` and `23_reset_voting_polls`) intentionally delete petition votes and reactivate petitions, resetting every poll to 0.
There is no automatic down-migration — rollback means restoring the
backup.

## Configuration (.env)

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL connection string used by the app/Prisma. |
| `PORT`, `TOWNHALL_DOMAIN` | App port / public domain (deploy snippets). |
| `APP_URL`, `SITE_URL` | Public site URL; the installers write `APP_URL` from your domain (used in email links). `SITE_URL` is accepted as a fallback. |
| `NODE_ENV` | `production` on a deployed site (the panel Production mode / `npm start` sets this). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Optional SMTP server for outgoing email. When unset, sending falls back to the host's sendmail, then a local mail server. |
| `MAIL_FROM`, `MAIL_FROM_NAME` | Optional server-level system email address/name, used when no system email is saved in Admin → Notifications; if neither is set, the administrator email from installation is the fallback, so the From address is never blank. |
| `TOWNHALL_SENDMAIL_PATH` | Optional path to the host's `sendmail` binary when it is not on the default path. |
| `TOWNHALL_BASE_PATH` | Subpath installs only, e.g. `/townhall/demo`; must match the hosting-panel Application URL path. Blank = domain root. |
| `TOTP_ENCRYPTION_KEY` | Encrypts two-factor secrets; installers generate it as its own key, separate from the Zoom key. Falls back to `ZOOM_CONFIG_ENCRYPTION_KEY` only if unset. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_MEMBER_PASSWORD` | Install-time seed accounts. No defaults; the installers scrub the passwords from `.env` after install. |
| `ZOOM_CONFIG_ENCRYPTION_KEY` | Encrypts the stored Zoom client secret. Set before entering Zoom credentials in Admin → Settings; changing it means re-entering the secret. |
| `MAILCHIMP_CONFIG_ENCRYPTION_KEY` | Optional; encrypts the stored Mailchimp API key (blank = Zoom/TOTP fallback). Installers preserve it and never generate it; changing it requires re-entering the Mailchimp API key. |
| `SMTP_SECURE` | `1` forces implicit TLS for SMTP (port 465 implies it). |
| `HOSTNAME` | Optional listen address (default all interfaces via `server.js`). |
| `PASSWORD_RESET_DEV_TOKEN` | Development only. **Never set on a deployed site.** |

Restart the app after changing `.env`. Never commit or share it.

## Email

Email **is** wired: **by default, all TownHall email is delivered from the system email** set in Admin → Notifications — notifications, broadcasts, password resets and test emails always, and ticket/form emails and the newsletter reply too, unless Ticket System Settings defines its own From address (blank or invalid there falls back to the system email). Emails are sent as HTML with the Template → Logo logo at the top. Sending uses the `SMTP_*` environment settings when set, otherwise the host's sendmail (`TOWNHALL_SENDMAIL_PATH` if it lives elsewhere), otherwise a local mail server. The CLI installer defaults a blank system email to `notifications@<your domain>`; the graphical wizard makes the administrator email the system email when it is left blank. Use an address on the **same domain** as the site or mail is likely to be rejected/spam-flagged (SPF/DKIM/DMARC), save, then **Send test email**. If the system email is blank, mail falls back to the server `MAIL_FROM`, then the administrator email — the From address is never blank or invalid.

## After installing — first-run checklist

1. **Sign in** at `https://yourdomain.com/admin` with the administrator
   email and password you chose during installation (on a subpath
   install, prefix the path: `https://yourdomain.com/townhall/demo/admin`).
   If you installed demo data and entered a member password, you can also
   sign in as the demo member `emily.chen` at
   `https://yourdomain.com/login.html`. If you left the member password
   blank in the graphical installer, the generated one was not shown
   and cannot be recovered — reset it in Admin → Members → Change
   Password. (The CLI installers print generated passwords once when
   they finish.)
2. **Template → Logo:** upload your primary and footer logos (or keep
   the default TownHall logo). Logos live on the Logo page, not in
   Styles; the admin panel logo is permanent and always stays the
   TownHall logo.
3. **Template → Theme:** choose one of the nine themes (rows of
   three, equal-height cards): **Cooperative / Default** (`#2e7cc0`/`#f59e0b`),
   **Civil & Local Government** — City of Riverton (`#1b5e43`/`#b9975b`),
   **Non-Profit** — Bright Futures Foundation (`#665c99`/`#8fbc6b`),
   **Credit Unions** — Harbor Federal Credit Union (`#114a73`/`#b57e10`),
   **Home Owners Associations** — Maple Grove (`#5c7a3f`/`#c96f3b`),
   **Healthcare** — Willow Creek Health Alliance (`#0f7a94`/`#e4572e`),
   **Education** — Riverbend School District (`#2f4da1`/`#f2b705`),
   **Technology** — Northstar Technology Collective (`#5b5bd6`/`#22b8cf`),
   or **Trade Associations** — United Builders (`#8a3b2e`/`#d6b25e`).
   No two themes share a colour scheme. Switching theme applies that
   theme's palette, images, wording and demo-data presentation across
   the client site (including the newsletter section and Subscribe
   button); the admin panel always stays TownHall blue. The
   Background Image per Page previews show the active theme's image
   for each page until you upload your own. Theme is chosen after
   install (no installer asks); fresh installs start on Cooperative.
   The footer copyright keeps the company name entered at install —
   change it in Template → Header & Footer if you want the theme
   organisation's name instead.
4. **Template → Styles:** Colour Scheme and Site Font only — adjust
   colours/font here if you want something other than the theme default.
5. **Template → Header & Footer:** pick layouts and set the
   **Copyright Name** shown in the footer.
6. **Content → About Us:** the About page plays the active theme's
   own example explainer video by default (one narrated, captioned
   video per theme — 36 files with poster/captions/transcript: `about-cooperative`, `about-civil-government`, `about-non-profit`, `about-credit-unions`, `about-homeowners-associations`, `about-healthcare`, `about-education`, `about-technology`, `about-trade-associations`); replace the
   sample content/images, or choose a custom YouTube/uploaded video
   or no video — a custom choice wins over the theme video.
7. **Admin → Notifications:** confirm the **system email** name and address — by default all TownHall email is delivered from it (the CLI installer defaults a blank system email to `notifications@yourdomain.com`; the graphical wizard makes the administrator email the system email when it is left blank — use an address on the same domain as the site), save, then **Send test email**.
8. **Overview:** check the dashboard — use the **Statistic**,
   **Timeframe** and **Graph Type** dropdowns above the graph; the
   five summary cards under it (total, average per period, peak
   period, latest period, active periods) follow those choices,
   and **Download XLS** / **Print** export the selected statistic
   including the summary rows. The login, register and
   forgot-password pages each show their own image with a play
   button that opens that page's own tutorial video in a modal.
   Check the public top bar both ways: signed in it hides Join
   Now / Login and shows My Profile with your photo dropdown;
   signed out it shows Join Now / Login with no My Profile or
   photo. The homepage news heading reads “TownHall News”.
9. **Hamburger:** on desktop, the hamburger at the top of the admin
   sidebar collapses it to an icon rail (hover for labels); click again
   to expand. On phones it opens the sidebar as a slide-in menu.
10. **Help:** the public footer **Support** page is the novice feature
    guide, and Admin → **Documentation** holds the Full User Guide
    (18 sections, each with its own narrated, captioned video
    tutorial), including how to create a template or a plugin.
    Marketplace templates/plugins (48 templates and 48 plugins):
    buy at the Marketplace, copy the
    API key shown on screen (or in My Downloads), download the
    package ZIP alone, upload it in Admin → Templates/Plugins,
    paste the key and choose **Activate**. An activated template
    applies its full information architecture and its own images
    on the six public pages; templates uploaded before
    December 27, 2026 stay palette-only until re-uploaded.
11. **Replace the demo data:** edit or delete the sample petitions,
    blog posts, meetings, forums and projects, or use Admin →
    General Settings → Danger Zone → **Delete All Demo Data** (type DELETE;
    deletes all content and all users except the signed-in
    administrator, keeps settings, policies, categories, roles and the
    audit log; uploaded files are not deleted).
12. **Back up:** database + `public/uploads/` + `storage/` + `.env` + `install.lock`
    + `.townhall-installed`. Keep all of them when you
    update — losing the marker files lets the installer run again and
    re-seeding wipes existing data.

## Troubleshooting

- **"Node.js ... is too old"** — install Node 20 LTS (18.18+ is
  required, except 19.0–19.7, which is not supported) and re-run.
- **Prisma P1001 (can't reach database)** — MySQL is not running or
  `DATABASE_URL` host/port/credentials are wrong; check the firewall
  allows the app server (and only it) to reach MySQL.
- **Email never arrives** — check the system email in Admin → Notifications is set to an address on the same domain as the site (a blank system email falls back to the administrator email, which may be off-domain and spam-flagged), and use **Send test email**; check spam and the host's SPF/DKIM/DMARC.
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
- **Can't sign in as the demo member (`emily.chen`)** — if you left
  the member password blank in the graphical installer, the generated
  password was never shown and was scrubbed from `.env`; it cannot be
  recovered. (The CLI installers print generated passwords once when
  they finish.)
  Sign in as the administrator and reset it in Admin → Members →
  Change Password.
- **Forgot the administrator password** — it is the password you
  chose during installation (there is no default and it is not stored
  in `.env` after install). Use Forgot Password on the login page
  (needs the notification From address set, above), or reset the
  account's password directly in the database.
