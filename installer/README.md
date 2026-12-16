# TownHall graphical installer

A no-dependency Node wizard that installs TownHall on a server.

## Install on your own domain

1. Unzip `townhall-nextjs.zip` on your computer.
2. Upload the unzipped folder via FTP to your domain's server folder.
3. In your hosting panel, start the Node.js app for your domain
   with startup file `server.js` and Node 20 LTS (18.18+ minimum).
   Domain root: Application URL path blank, go to
   **`https://yourdomain.com/install`**. Subpath (e.g.
   `yourdomain.com/townhall/demo`): Application URL path
   `townhall/demo` plus environment variable
   `TOWNHALL_BASE_PATH=/townhall/demo` before starting, then go to
   **`https://yourdomain.com/townhall/demo/install`**. No port
   number is needed. On cPanel, create the MySQL database/user first
   and enter the full account-prefixed names in the wizard.
4. Follow the wizard instructions.

Use the full private, token-protected link
`https://yourdomain.com/install?token=…` (the private token part is
shown in the Node.js app log in your hosting panel). Open it in your
browser and follow
the steps: server requirements listed and checked → database (your
own MySQL 8 host/port/database/username/password with a connection
test that creates the database if permitted; no Docker option) →
site and administrator questions (including the optional
application path for subpath installs) → logo upload or temporary logo →
header/footer layout choice with previews (same layouts as Admin →
Template → Header & Footer, saved on install) → options (explicit
“Install demo data?” yes/no — yes installs 10 members, 15
petitions, 23 blog posts, 6 forum categories with 48 threads,
projects/sprints/backlog matching the demo — production build,
optional Zoom keys) → review → automatic install with progress
(migrations through `16_security_hardening`, generated Zoom/TOTP
encryption key, seed passwords scrubbed from `.env`) → finish
instructions. Restart the Node.js app once after the wizard.
Demo data can later be removed in Admin → Settings → Danger Zone →
Delete All Demo Data.

Replace `yourdomain.com` with your own domain. Your domain points to
the Node.js app (`server.js`), which serves the installer at `/install`
and TownHall itself after installation — visitors only ever use your
domain, with no port number. `INSTALLER_TOKEN` sets your own token.

## Safety

- The wizard requires the private one-time installation link.
- Passwords are never shown in the review step or written to the log;
  they are stored only in `.env` (mode `600`).
- After a successful install it writes `install.lock` and refuses to
  run again. Delete `install.lock` on the server only if you really
  want to reinstall. 
- Advanced server administrators can see `../INSTALL.md`.
