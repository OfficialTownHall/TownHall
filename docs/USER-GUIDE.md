# TownHall User Guide

TownHall is the WebHosting.coop member governance site: petitions and voting,
a blog, board meetings, forums, projects, notifications, member profiles,
and an administrative dashboard for running it all.

This guide covers TownHall running on your own domain as the
**Next.js + MySQL app** (`townhall-nextjs`): the real, shared
application, with the original TownHall templates served at their
original `.html` URLs and backed by MySQL via Prisma. Accounts,
votes, comments and settings are stored in the shared database and
persist for everyone.

Inside TownHall itself, the footer **Support** page is the novice
guide to using each feature, and administrators also have the full
documentation in the admin panel under **Documentation** (book icon in
the admin sidebar). This guide is the complete reference for members,
administrators and the person installing TownHall.

## Contents

1. [What TownHall is](#1-what-townhall-is)
2. [Installing and running TownHall](#2-installing-and-running-townhall)
3. [Getting started](#3-getting-started)
4. [Your profile and Complete Profile](#4-your-profile-and-complete-profile)
5. [Petitions and voting](#5-petitions-and-voting)
6. [Blog and comments](#6-blog-and-comments)
7. [Meetings and Zoom](#7-meetings-and-zoom)
8. [Forums](#8-forums)
9. [Projects, roadmap and releases](#9-projects-roadmap-and-releases)
10. [Notifications](#10-notifications)
11. [Account settings](#11-account-settings)
12. [Roles and permissions](#12-roles-and-permissions)
13. [Admin dashboard](#13-admin-dashboard)
14. [Template: Styles, Navigation, Header & Footer, Theme](#14-template-styles-navigation-header--footer-theme)
15. [The blog editor (TinyMCE)](#15-the-blog-editor-tinymce)
16. [Troubleshooting](#16-troubleshooting)

---

## Video tutorials

Short narrated tutorials with captions and transcripts are embedded in the Support page of the app. The video files live in the `videos/` folder (static site) or `public/videos/` (Next.js app):

- **Getting Started and Your Profile** (0:47) — `videos/01-getting-started-profile.mp4` (captions `videos/01-getting-started-profile.vtt`, transcript `videos/01-getting-started-profile.txt`)
- **Petitions and Voting** (0:41) — `videos/02-petitions-voting.mp4` (captions `videos/02-petitions-voting.vtt`, transcript `videos/02-petitions-voting.txt`)
- **Blog and Comments** (0:43) — `videos/03-blog-comments.mp4` (captions `videos/03-blog-comments.vtt`, transcript `videos/03-blog-comments.txt`)
- **Meetings, Zoom, and Roberts Rules** (0:39) — `videos/04-meetings-zoom.mp4` (captions `videos/04-meetings-zoom.vtt`, transcript `videos/04-meetings-zoom.txt`)
- **Forums and Discussion Threads** (0:40) — `videos/05-forums.mp4` (captions `videos/05-forums.vtt`, transcript `videos/05-forums.txt`)
- **Projects, Sprints, and Backlog** (0:40) — `videos/06-projects-sprints-backlog.mp4` (captions `videos/06-projects-sprints-backlog.vtt`, transcript `videos/06-projects-sprints-backlog.txt`)
- **Notifications, Account, and Security** (0:40) — `videos/07-notifications-account-security.mp4` (captions `videos/07-notifications-account-security.vtt`, transcript `videos/07-notifications-account-security.txt`)
- **The Admin Panel** (0:48) — `videos/08-admin-panel.mp4` (captions `videos/08-admin-panel.vtt`, transcript `videos/08-admin-panel.txt`)
- **Template, Styles, and Branding** (0:40) — `videos/09-template-styles.mp4` (captions `videos/09-template-styles.vtt`, transcript `videos/09-template-styles.txt`)
- **Installing TownHall with the Wizard** (0:55) — `videos/10-installation-wizard.mp4` (captions `videos/10-installation-wizard.vtt`, transcript `videos/10-installation-wizard.txt`)

## 1. What TownHall is

TownHall is a member governance site for organizations that make decisions together. It brings petitions and voting, a blog, board meetings, forums, projects, notifications and member profiles into one place, with an administrative dashboard for the people who run it.

Members can read and discuss proposals, submit and vote on petitions, follow meetings and projects, and keep their profile and account settings up to date. Administrators, board members and moderators manage content, members, meetings, roles and the site's appearance from the dashboard.

### Who TownHall is for

TownHall is for:

- Cooperatives
- Non-Profits
- Financial Institutions (Credit unions)
- HomeOwners Associations
- Local and City Governments
- Media, Publishing, and Entertainment
- Healthcare
- Education
- Technology
- Energy, Agriculture, and Environmental Organizations
- Professional and Trade Associations

## 2. Installing and running TownHall

This section is for the person installing TownHall on their own
domain. TownHall is the **Next.js + MySQL app**
(`townhall-nextjs`), the real shared application. Start with the
**website (graphical) installer** below; the manual installation
instructions follow after it.

### Prerequisites

| Requirement | Next.js + MySQL app |
| --- | --- |
| Web browser | Yes |
| Node.js + npm | Yes — Node.js 18.18 or newer (20 LTS recommended; Next.js 15 requires 18.18+) |
| MySQL 8 | Yes — your own MySQL 8 server with a database/user that can create and alter tables (the installers have no Docker option) |
| Disk / internet | Writable app folder, 2 GB+ free recommended; outbound internet for npm downloads |
| Free ports | 3000 (app); MySQL reachable from the app server only |
| HTTPS | Required for a public site (hosting panel SSL / reverse proxy) |
| Install location | Domain root (`yourdomain.com`) or a subpath (`yourdomain.com/townhall/demo`) — see below |

Your host can confirm these requirements for your domain before you start.

On cPanel/shared hosting, MySQL database and user names are usually
prefixed with your account name (for example `account_townhall`).
Create the database and user in cPanel first, add the user to the
database with **All Privileges**, and enter the full prefixed names in
the wizard exactly as cPanel shows them.

### Website installer (graphical)

TownHall ships a **graphical website installer** — use this first:

1. **Unzip the zip file** — download `townhall-nextjs.zip` and unzip
   it on your computer. This creates a `townhall-nextjs` folder.
2. **Upload via FTP** — using your FTP program (or your host's file
   manager), upload the whole unzipped `townhall-nextjs` folder to
   your server, into the folder where TownHall will live. Keep the
   folder structure exactly as unzipped — do not upload only some of
   the files. (Uploading the zip and unzipping it on the server
   instead works too, if your host offers that.)
3. **Start the Node.js app in your hosting panel** — TownHall runs
   as a “Node.js app” on your domain. You start it with buttons in
   your hosting panel; there is nothing to type into a black
   command window. Panels differ slightly (cPanel, Plesk and others
   use slightly different names), but the settings are the same:

   1. Log in to your **hosting panel** — the control panel your web
      host gave you when you bought hosting (the login link is
      usually in their welcome email).
   2. Find the Node.js setting. It is usually called **Setup Node.js
      App** (cPanel) or **Node.js** (Plesk, under your domain). If
      you cannot find it, use the panel's search box and search for
      “Node”. If there is no Node.js setting at all, ask your host
      whether your plan supports Node.js apps — TownHall needs one.
   3. Click **Create Application** (or **Add Application**). If an
      app already exists for this domain, open it to edit it
      instead.
   4. Fill in the form:
      - **Domain / Application URL:** choose the domain (or
        subdomain) where TownHall will live, for example
        `yourdomain.com`, with nothing after it.
      - **Node.js version:** choose **20 LTS** if offered, or the
        newest version that is 18.18 or higher.
      - **Application root:** the folder you uploaded in step 2 —
        the `townhall-nextjs` folder. (If you uploaded the
        *contents* of that folder into your domain's folder instead,
        choose that folder.) This is the folder that contains the
        file named `server.js`.
      - **Application startup file:** type exactly `server.js`.
        Do not leave a different name such as `app.js` there.
      - **Application mode:** choose **Production** if the form asks.
   5. Click **Create** (or **Save**), then click **Start**. If the
      app was already created, click **Restart** instead so it picks
      up the settings. Wait a few seconds for it to start.
   6. Open the app's **log** in the same panel screen — look for a
      button or link called **View log**, **Logs** or similar. The
      log shows your private installation link, which looks like
      `https://yourdomain.com/install?token=…` with a long secret
      code after `token=`. Copy the whole link. Do not share it
      with anyone — whoever has it can run your installer.
   7. If the app will not start, or the log shows an error, check
      the three most common mistakes first: the application root
      points at the folder containing `server.js`; the startup file
      says exactly `server.js`; and the Node.js version is 18.18 or
      newer. Then click **Restart** once more. If it still fails,
      contact your host's support and tell them: “Please start a
      Node.js app on my domain with application root set to my
      uploaded `townhall-nextjs` folder and startup file
      `server.js`.” This is a normal hosting setting and they can
      do it for you.

   <details>
   <summary><strong>Show me how: start the Node.js server in cPanel</strong> — click to open the detailed cPanel steps</summary>

   Use these steps if your hosting panel is **cPanel**. The exact
   button names can vary a little by host, but the fields below are
   the ones to look for.

   1. **Log in to cPanel.** Use the cPanel login link from your
      hosting welcome email. On many hosts it is also
      `https://yourdomain.com/cpanel` — replace `yourdomain.com`
      with your own domain.
   2. **Open Setup Node.js App.** In the cPanel search box at the
      top, type **Node**, then click **Setup Node.js App**. It is
      usually in the **Software** section. If it does not appear,
      your hosting plan may not include Node.js apps; ask your host
      to enable Node.js for your domain.
   3. **Create the application.** Click **Create Application**. If
      TownHall already has an application listed for this domain,
      click its edit/pencil icon instead of creating a second one.
   4. **Fill in the cPanel form exactly like this:**

      | cPanel field | What to enter or choose |
      | --- | --- |
      | **Node.js version** | **20 LTS** if offered; otherwise the newest version that is **18.18 or higher**. Do not choose 16 or lower. |
      | **Application mode** | **Production** |
      | **Application root** | The uploaded folder that contains `server.js`. If you uploaded the folder beside `public_html`, enter `townhall-nextjs`. If you uploaded it inside `public_html`, enter `public_html/townhall-nextjs`. If you uploaded the *contents* of the folder directly into the domain folder, enter that domain folder instead. |
      | **Application URL** | Choose **yourdomain.com** (your real domain). For a domain-root install leave the path box after it **blank** — TownHall opens at your domain and the installer at `https://yourdomain.com/install`. For a subpath install, type the path instead, for example `townhall/demo` — TownHall then opens at `https://yourdomain.com/townhall/demo` and the installer at `https://yourdomain.com/townhall/demo/install`. Do not add a port number. |
| **Environment variables** | Root install: leave blank. **Subpath install:** add `TOWNHALL_BASE_PATH` set to the same path with a leading slash (for example `/townhall/demo`) *before* starting the app, so the installer link and every TownHall URL stay under the subpath. The wizard also writes it to `.env`. |
      | **Application startup file** | `server.js` — exactly that, with no folder name before it and not `app.js`. |
      | **Passenger log file** | Leave the value cPanel fills in. If cPanel shows a log-file path, make a note of it; you may need it in step 7. |

   5. **Save it.** Click **Create** at the top right (or **Save**
      when editing). Wait until cPanel finishes and shows the
      application in the list.
   6. **Start or restart it.** If cPanel shows **Start**, click it.
      If the application is already running — especially after you
      changed any field — click **Restart**. Wait a few seconds.
      You do **not** need to click **Run NPM Install** before the
      graphical installer; the installer installs the software for
      you as part of its steps.
   7. **Find your private installation link.** Look on the
      application screen for **View log**, **Logs**, or the
      **Passenger log file** path you noted. Open the log and find
      the line containing `https://yourdomain.com/install?token=…`
      (with your domain, your subpath if you used one, and a long
      secret code). Copy the whole
      link and do not share it. If there is no log button, open
      cPanel **File Manager**, go to the Passenger log file path,
      and view that file.
   8. **Open the installer.** Paste the full private link into your
      browser. The address is your domain followed by `/install`
      and your token — **no port number is needed**. Then continue
      with step 4 below and follow the wizard.
   9. **After the wizard finishes**, return to cPanel →
      **Setup Node.js App** and click **Restart** once. Then open
      `https://yourdomain.com` to see TownHall, or
      `https://yourdomain.com/admin` for the administrator login.

   **If cPanel shows an error or a 503 page:** check that
   **Application root** points to the folder containing
   `server.js`, **Application startup file** says exactly
   `server.js`, the Node.js version is 18.18 or newer, and the
   **Application URL** path matches your install location (blank for
   root, or your subpath with `TOWNHALL_BASE_PATH` set to match).
   Save any correction,
   click **Restart**, wait a few seconds, and reload the
   installation link. If it still fails, send your host this
   sentence: “Please start a Node.js app on my domain in cPanel
   Setup Node.js App, with application root set to my uploaded
   `townhall-nextjs` folder, application URL set to my domain (with
   the subpath I chose, if any), and startup file `server.js`.”

   </details>
4. **Go to the installation URL** — paste the full private link
   from the log into your web browser. It is
   **`https://yourdomain.com/install`** plus your private token,
   replacing `yourdomain.com` with your own domain. There is no
   port number in the address.
5. **Follow the instructions** — work through the wizard steps on
   screen (below) and click through to the end. When it finishes,
   open `https://yourdomain.com` and sign in with the administrator
   email and password you chose. If the finished site does not
   appear straight away, go back to the Node.js app in your hosting
   panel and click **Restart** once, then reload your domain.

The wizard steps are:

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
   **application path** (blank for a domain-root install, or your
   subpath such as `/townhall/demo`), app port, and the
   administrator's name, email and password (plus an optional
   member/demo password). Passwords must be at least 8 characters;
   use 12+ mixed characters for the administrator.
4. **Logo** — upload your logo (PNG/JPG/SVG/WebP/GIF, up to 5 MB, with
   preview) or use the **temporary TownHall logo** and change it later
   in Admin → Template → Styles.
5. **Header and footer layout** — choose with previews from the same
   layouts as Admin → Template → Header & Footer: header **Logo Left
   + Nav Right** (default), **Centered Logo**, **Stacked** or **Logo
   Right + Nav Left**; footer **Standard** (default), **Columns**,
   **Centered** or **Minimal**. The choices are saved on install.
6. **Options** — the wizard explicitly asks **“Install demo data?”**
   (yes: 10 members with filled profiles and profile pictures,
   petitions, 23 blog posts with featured images and full content,
   meetings, 6 forum categories with 48 relevant threads, projects,
   13 sprints, backlog, releases and roadmap; no: start empty with
   only your administrator account), plus production build and
   optional Zoom keys.
7. **Review and install** — passwords are never shown. The installer
   then writes `.env` (mode `600`), saves the logo, connects to the
   database, installs the software and database, the demo-data seed if
   you said yes, applies the site/company/logo/layout choices and
   administrator account, runs the production build, writes
   `deploy/` systemd/nginx/Caddy files (subpath-aware when an
   application path was entered), generates the Zoom/TOTP encryption
   key, removes the seed passwords from `.env` after seeding, and
   opens your TownHall site on your own domain. Restart the Node.js
   app in your hosting panel once after the wizard finishes.

Safety: the wizard only works with your private one-time installation link and is reached on your own domain, never writes
passwords to its log, and after a successful install writes
`install.lock` and refuses to run again until you delete that file on
the server.

### Administrator and member usernames and passwords

TownHall has **no default passwords**. The passwords are the ones chosen
during installation in the **Administrator password** and
**Member / demo password** fields (each at least 8 characters). This guide
does not print an actual password for any account.

#### If you installed demo data

| Account | Username | Email (also accepted for sign-in) | Password | Where to sign in |
| --- | --- | --- | --- | --- |
| Administrator | `DavinciEffect` | The **Administrator email** you entered in the graphical installer; for a manual/CLI seed, `SEED_ADMIN_EMAIL` (or `admin@townhall.local` if that setting was left unset) | The **Administrator password** you entered during installation (manual/CLI: `SEED_ADMIN_PASSWORD`) | `https://yourdomain.com/admin` |
| Member (Emily Chen) | `emily.chen` | `emily@townhall.local` | The **Member / demo password** you entered during installation (manual/CLI: `SEED_MEMBER_PASSWORD`) | `https://yourdomain.com/login.html` |

Replace `yourdomain.com` with your own domain. Sign-in accepts the username
or email, case-insensitively. The other seeded board, moderator and member
accounts also use the member/demo password; the seeded board member and
moderator can use `/admin`, while ordinary members use `login.html`.

In the graphical installer, the Member / demo password is optional. If you
leave it blank and install demo data, the installer generates a random member
password and stores it as `SEED_MEMBER_PASSWORD` in the server's `.env` file;
it is not shown on the finish screen or in the install log. Enter a member
password during installation if you want to sign in as Emily Chen right away.
The command-line installers show a generated password once at the end if you
leave a password prompt blank.

#### If you did not install demo data

The graphical installer creates only your administrator account. Its email is
the **Administrator email** you entered, its starting username is the part of
that email before `@` (with unsupported characters removed), and its password
is the **Administrator password** you entered. Sign in at
`https://yourdomain.com/admin`. There is no seeded Emily Chen/member account
in an empty installation; members can register, or an administrator can add
them in the dashboard.

After first sign-in, change any password you shared during setup and remove
the `SEED_ADMIN_PASSWORD` and `SEED_MEMBER_PASSWORD` lines from `.env` if
they are no longer needed. Never publish or share `.env`.

### Manual installation

Use these steps only if you prefer to install by hand instead of
using the website installer above.

#### Option A: the static site

The static site is plain HTML/CSS/JS. There is nothing to install and no
database; all data is stored in each visitor's browser (`localStorage`),
so it is a front end/demo, not a shared deployment.

1. Unzip `townhall-default.zip` and open the `townhall-default` folder.
2. Upload the **contents** of the folder via FTP to your own domain's
   web folder (or any static host), then open `https://yourdomain.com`
   — replacing `yourdomain.com` with your own domain. No build step,
   environment variables or server configuration are needed.
3. Only if you edit the Tailwind source (`css/input.css`) do you need
   Node: run `npm install` once, then `npm run build:css` to regenerate
   `css/tailwind.css`.

Remember: accounts, votes, comments and settings created on the static
site exist only in that one browser. Clearing site data deletes them,
and other visitors never see them.

#### Option B: the Next.js + MySQL app (your own MySQL)

1. Unzip `townhall-nextjs.zip` and open the
   `townhall-nextjs` folder on your domain's server, then create your environment file:

   ```
   cp .env.example .env   # then edit .env
   ```

2. Create an empty database and a dedicated user in your MySQL 8
   server for your domain, for example in the `mysql`
   client as an administrator:

   ```sql
   CREATE DATABASE townhall CHARACTER SET utf8mb4;
   CREATE USER 'townhall'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
   GRANT ALL PRIVILEGES ON townhall.* TO 'townhall'@'localhost';
   FLUSH PRIVILEGES;
   ```

   Adjust the host part (`'localhost'`, `'%'`, or a specific app-server
   address) to where the app connects from. Do not use the MySQL root
   account for the app.
3. Set `DATABASE_URL` and the `SEED_*_PASSWORD` values in `.env`
   to match (there are no default passwords). `DATABASE_URL`
   format:

   ```
   DATABASE_URL="mysql://townhall:choose-a-strong-password@localhost:3306/townhall"
   ```

   If the password contains special characters (`@`, `:`, `/`, `#`,
   etc.), URL-encode them or choose a password without them.
4. Install dependencies (this also generates the Prisma client):

   ```
   npm install
   ```

5. Create the database schema by applying all migrations:

   ```
   npx prisma migrate deploy
   ```

6. Optionally load the sample dataset (skip this for an empty
   production database):

   ```
   npm run db:seed
   ```

7. Start the app (see
   [Running in production](#running-in-production)), then open
   `https://yourdomain.com` — replacing `yourdomain.com` with your
   own domain — and check that the home page loads,
   `/login.html` accepts a seeded login (the passwords you set in
   `SEED_ADMIN_PASSWORD` / `SEED_MEMBER_PASSWORD`), and `/admin`
   accepts a seeded ADMIN/BOARD/MODERATOR login.

For a remote/managed MySQL (for example on another host or a cloud
database), use the host, port and credentials your provider gives you in
`DATABASE_URL`, and make sure the database firewall allows connections
from the app server — and only from the app server.

### Environment variables

Configuration lives in `.env` in the project root (copied from
`.env.example`). Restart the app after changing it. Never commit `.env`
or share it — it contains your database password.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | MySQL connection string: `mysql://USER:PASSWORD@HOST:3306/DATABASE` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_MEMBER_PASSWORD` | Install/seed time | Seeded account credentials set by the installer. No defaults exist; removable from `.env` after first login. |
| `PORT`, `TOWNHALL_DOMAIN` | No | App port / public domain used by the deploy snippets. |
| `TOWNHALL_BASE_PATH` | Subpath installs | The subpath TownHall is mounted under, e.g. `/townhall/demo`. Blank/unset = domain root. Must match the hosting-panel Application URL path; restart after changing. |
| `TOTP_ENCRYPTION_KEY` | Production | Encrypts two-factor (authenticator) secrets at rest. The installers generate it (same value as the Zoom key by default); falls back to `ZOOM_CONFIG_ENCRYPTION_KEY`. Changing it means members must re-enroll two-factor. |
| `ZOOM_CONFIG_ENCRYPTION_KEY` | Before saving Zoom credentials | Encrypts the stored Zoom client secret (AES-256-GCM). Set a long random value in production. |
| `PASSWORD_RESET_DEV_TOKEN` | No — development only | Shows a labelled dev password-reset URL in development because email is not wired. **Never enable on a deployed site.** |
| `ZOOM_OAUTH_BASE_URL`, `ZOOM_API_BASE_URL` | No — tests only | Point Zoom calls at the mock Zoom server. Leave unset in production. |

Generate a Zoom encryption key with:

```
openssl rand -base64 32
```

Set `ZOOM_CONFIG_ENCRYPTION_KEY` **before** entering the Zoom client
secret in Admin → Settings. If you change the key later, the stored
secret can no longer be decrypted and must be re-entered. In
production the app fails closed: Zoom and two-factor secrets are not
stored without a configured encryption key. The installers generate
one key and write it as both `ZOOM_CONFIG_ENCRYPTION_KEY` and
`TOTP_ENCRYPTION_KEY`.

### Database: migrations and seeding

- **Migrations** are the versioned schema changes in
  `prisma/migrations/` (`0_init` through `16_security_hardening`).
  The newest are `15_forum_moderation` (admin forum management:
  pin/lock/hide/reply moderation) and `16_security_hardening`
  (encrypted two-factor secrets and related security fields) —
  existing databases must run `npx prisma migrate deploy` to get
  them, then restart.
  `npx prisma migrate deploy` applies any that have not run yet, in
  order, and is safe to re-run: already-applied migrations are skipped.
  Run it on first install and after every code update.
- `npm run db:push` (`prisma db push`) pushes the schema directly
  without migration history. It is a development shortcut only; prefer
  `migrate deploy` anywhere data matters.
- **Seeding** (`npm run db:seed`) wipes and recreates the sample
  dataset: 10 users with filled profiles/profile pictures, 8 voting
  categories, petitions, 23 blog posts with featured images, meetings,
  16 projects with tasks/milestones, 13 sprints, backlog items,
  releases, roadmap, comments, 6 forum categories with 48 threads and
  replies, policies, role permissions and site settings. Statistics
  throughout the site and admin panel are computed from these live
  records, so they stay correct as you edit. Re-seeding forum categories is
  idempotent and keeps member-created categories, but treat the seed as
  destructive: do not run it against a production database with real
  member data.
- **Change the seeded account passwords immediately** in any real
  deployment, and do not publish a seeded deployment with the sample
  credentials unchanged. Seeded passwords are the ones you set at install time (`SEED_ADMIN_PASSWORD` / `SEED_MEMBER_PASSWORD`) — no defaults exist;
  this guide deliberately does not repeat them. Better still, seed only
  to explore, then start production from a fresh migrated database and
  create your own administrator account.

### Running in production

For your own domain, use the production build:

```
npm install
npx prisma migrate deploy
npm run build
npm start            # serves on port 3000
```

- Set `NODE_ENV=production` in the environment, and use
  your host's `PORT` setting if port 3000
  is not where your server should listen.
- Put the app behind HTTPS — a reverse proxy such as nginx, Caddy or
  your hosting platform's load balancer terminating TLS and forwarding
  to the Node process. Keep the Node process running with your
  platform's process manager (systemd, PM2, etc.) so it
  restarts on failure and on reboot.
- Use production database credentials in `DATABASE_URL`, a real
  `ZOOM_CONFIG_ENCRYPTION_KEY`, and make sure
  `PASSWORD_RESET_DEV_TOKEN` is **not** set.
- Do not expose MySQL (port 3306) to the public internet. Only the app
  server needs to reach it.
- Back up the database regularly (for example `mysqldump`) **together
  with** the uploads folder below, and test restoring the backup.

### Uploads: making them persist

Uploaded files — profile/cover/gallery photos, blog featured images,
logos, theme backgrounds and About videos — are written under
`public/uploads/` (`avatar/`, `blog/`, `logo/`, `profile/`, `theme/`).
The app server process must be able to write there.

- On a normal server/VM the folder persists as-is; include it in
  backups.
- On container or ephemeral hosting (where the filesystem is wiped on
  redeploy), mount a **persistent volume** at `public/uploads/` or
  uploads will disappear on the next deploy even though the database
  still references them.
- When moving servers, copy `public/uploads/` along with the database;
  one without the other leaves broken images.

### Zoom setup (environment part)

Zoom itself is configured in the dashboard (see
[Meetings and Zoom](#7-meetings-and-zoom)); the install-time part is:

1. Create a Zoom Server-to-Server OAuth app with the
   `meeting:write:admin` scope.
2. Set `ZOOM_CONFIG_ENCRYPTION_KEY` in `.env` (see above) and restart
   the app.
3. In Admin → Settings → Zoom, enable Zoom, enter the Account ID,
   Client ID, Client Secret and host email, save, and use
   **Test Connection** before scheduling real meetings.

Live Zoom meeting creation has not been tested against a real Zoom
account yet, so test with your own Zoom app before relying on it.

### Updating an existing installation

1. **Back up first:** dump the database and copy `public/uploads/` and
   your `.env`.
2. Replace the code with the new version (keep your `.env` and
   `public/uploads/`).
3. Reinstall and migrate:

   ```
   npm install
   npx prisma migrate deploy
   ```
4. Rebuild and restart: `npm run build`, then restart the production
   process, then check `https://yourdomain.com`.
5. Spot-check the home page, login, `/admin`, and one page that uses
   the new feature.

Notes:

- New features add migrations; the code expects the matching schema, so
  skipping `migrate deploy` after an update causes page/API errors.
- One existing migration, `10_reset_petition_votes`, intentionally
  deletes existing petition votes and reactivates petitions. Read new
  migration names before applying them to a live database.
- Never edit a migration that has already been applied; Prisma records
  checksums and will complain.
- To roll back, restore the database backup and uploads, and put back
  the previous code version. There is no automatic down-migration.

### Before going live

- Seeded passwords changed (or no seed data in production), and your
  own ADMIN account created.
- `DATABASE_URL` uses production credentials; MySQL not publicly
  exposed; database + uploads backups scheduled and restore-tested.
- `ZOOM_CONFIG_ENCRYPTION_KEY` / `TOTP_ENCRYPTION_KEY` set (the
  installers generate them); `PASSWORD_RESET_DEV_TOKEN` unset; Zoom
  tested with your own Zoom app, or Zoom left disabled with manual
  join links.
- HTTPS in front of the app. Subpath installs: the hosting-panel
  Application URL path and `TOWNHALL_BASE_PATH` match exactly.
- Enroll administrators in two-factor authentication
  (Account Settings → Security) before turning on "Require
  two-factor authentication for admins".
- Still to wire before relying on it: email delivery (password
  reset, notifications). Two-factor (TOTP) verification at sign-in
  **is** wired: enrolled members/admins are challenged for their
  authenticator code, and one-time backup recovery codes are
  accepted once and consumed.

## 3. Getting started

### Browsing without an account

Anyone can read the public pages: Home, TownHall (petitions), Blog,
Meetings, Forums and Projects, in that navigation order. The public
"What is TownHall?" / "How TownHall Works" page and the public Privacy,
Terms of Service and Cookie Policy pages use the signed-out header and
footer, with **Login** and **Join Now** buttons. Clicking the logo while
signed out returns to the login page.

You must be signed in to vote, comment, rate forum threads, mark replies
helpful, submit petitions, or add forum categories. If you try while
signed out you are prompted to log in and returned to where you were.

### Registering

1. On the login page, click **Join Now** (the text link or the top button).
2. Enter your name, email, password and password confirmation.
3. Submit. In the app this creates a **MEMBER** account in the database,
   signs you in, and lands on your profile. A starting username is taken
   from your email prefix; you can change it in Complete Profile or
   Account Settings.
4. In the static site, registration is browser-local and labelled as a
   demo — the account exists only in that browser.

Self-registration always creates a member account. Administrator, board
and moderator roles are granted by an administrator (see
[Roles and permissions](#12-roles-and-permissions)).

### Signing in

- Members sign in at `login.html` with **email or username**
  (case-insensitive) and password. "Remember me" keeps the session.
- Administrators, board members and moderators sign in to the dashboard
  at **`/admin`** (demo: `#/admin`). Member credentials are denied there;
  members use the normal login page. The member login page does not link
  to the admin login.
- Suspended accounts cannot sign in, vote or comment.
- For the installed administrator/member usernames and which installation
  password field belongs to each account, see
  [Administrator and member usernames and passwords](#administrator-and-member-usernames-and-passwords).

### Forgot password

Click **Forgot Password?** on the login page.

- **App:** a single-use reset token (hashed, expires after 1 hour) is
  created and all existing sessions are revoked when the password is
  reset. The response is deliberately generic so it never reveals
  whether an account exists. **Email delivery is not wired yet** — the
  reset link is not actually sent until an operator configures a mail
  transport (see [Installing](#2-installing-and-running-townhall)).
  Until then, an administrator must help members who are locked out.
- **Static site:** the reset is simulated with an on-screen code.
- **Demo:** an admin-issued reset code is used, because email is not
  connected.

## 4. Your profile and Complete Profile

Your member profile shows your cover photo, profile photo, name, username
and occupation headline, profile URL, About section, Experience, expert
tags/skills, occupation and company logo, photo gallery, About video,
recent votes and voting history. Sections with nothing saved yet show a
placeholder or stay hidden until you fill them in — for example the About
section does not appear until you write your About description, and the
Portfolio and GitHub links stay hidden until you enter them. Headings such
as "About *Brian*" use your own first name from your account settings.

### Complete Profile steps

The **Complete Profile** section lists steps as links. Each link (or its
checkbox) opens a modal with the relevant fields; saving checks the box,
updates the completion ring and percentage, and reflects the data on your
profile immediately. When **all** steps are complete, the whole Complete
Profile section is removed.

The steps are:

1. **Create Username** — validated; must be unique. Also used to sign in.
2. **Select Profile URL** — a slug with a live
   `townhall.webhosting.coop/<slug>` preview. Reserved words and taken
   slugs are rejected.
3. **Upload Profile Photo** — choose or drop an image; preview, then save.
   The new photo replaces your main profile picture, header avatar and
   your avatars on comments and author sections.
4. **Upload Cover Photo** — same flow; replaces the profile cover. The
   "Update Cover Image" button on the cover opens this modal too.
5. **Write About Description** — the About section appears with exactly
   this text once saved.
6. **Upload About Video** — upload a video file (MP4/WebM/MOV) or paste a
   YouTube, Vimeo or direct video link. Until then the About card shows a
   "No About video yet" placeholder.
7. **Write Experience Paragraph** — starts empty; any non-empty text
   saves and appears under Professional Summary in the Experience tab.
   The modal also has a **GitHub URL** field; the GitHub link/icon on
   your profile updates from it and stays hidden until entered.
8. **Add Subject Matter Expert Tags** — comma-separated tags. These fill
   the skills list in the Experience section (a "No skills added yet"
   placeholder shows until then). Each tag word on a profile links to
   **Find an Expert**, the profile/expert search page filtered to that
   tag, where you can also search by tag or member name. On a blog post
   or petition, the author's verified subject-expert shield and
   (Subject Expert) link show only when one of the author's tag words
   matches the post/petition title or content; with no match they are
   removed.
9. **Add Current Occupation** — occupation, optional company, optional
   **Portfolio URL**, and optional **company logo** upload. The
   Occupation card is empty with a placeholder until saved.
10. **Add Photos For Photo Gallery** — select **more than one photo at
    once** (Ctrl/Cmd-click, or add batches); each photo is previewed and
    can be removed before saving. Photos appear in the right-side Photo
    Gallery; clicking one opens a full-screen lightbox with an **×** to
    close, previous/next arrows, a counter, and Escape/backdrop-click to
    close.
11. **Add Portfolio Link** — the portfolio link shown on your profile;
    hidden until a URL is saved. It can also be set from the Occupation
    modal.

Changing Complete Profile information also updates the text underneath
your name (username, occupation headline and profile URL). The About
excerpt and "Expert in:" list are deliberately **not** shown there.

Supported image formats are JPG, PNG, GIF, WebP and AVIF (5 MB limit in
the app). Unsupported files (for example HEIC in the static/app builds)
produce a clear in-modal error and the modal stays open. In the demo,
photos of any format are accepted and resized/converted on save.

## 5. Petitions and voting

### Reading petitions

The TownHall page and home page list petitions by category. Each petition
title and its "Read Full Vote" link open the individual petition page,
which shows the full text, author section, vote counts, status and
comments. Pagination numbers appear once a list grows past ten votes.

### Voting

- You must be signed in to vote.
- Every petition starts at **0 votes** with status **INCOMPLETE**.
- The voting window is **per member**: your countdown (1 hour by default,
  admin-configurable) starts only when **you** vote. Within your window
  you can change or withdraw your vote; after it expires the petition is
  **CLOSED** and locked for you only. Members who have not voted can
  still vote at any time — there is no global close.
- After you vote, the status shows **COMPLETE** (blue/white); withdrawing
  returns it to INCOMPLETE (grey).
- Comment voting (thumbs up/down) works the same way: signed-in only,
  counts update in place.

### Submitting a petition

Use the Submit a Petition form while signed in. In the app the petition
is saved to the database, goes live immediately, and you are taken to its
individual page; administrators are notified. Admins can approve,
feature, close out or delete petitions from the dashboard (see
[Admin dashboard](#13-admin-dashboard)).

## 6. Blog and comments

- The **WebHosting.coop Blog** listing shows **5 posts at a time** by
  default, with numbered pagination (there is no "Show more" button).
  Administrators can change the count in Admin → Blog Posts
  ("Blog listings shown"); the public listing follows immediately.
- Every blog title, image and Read link — on the listing, in the
  sidebar tabs, in related posts and in the admin panel — opens that
  post's own page. New posts created in the admin panel get their own
  page and listing entry at once.

- The home hero slider shows featured posts only (maximum 14 slides, at
  most 7 thumbnails visible, newest first). Each featured post uses one
  distinct, title-relevant image, identical in the hero, thumbnail, blog
  slider, listing, post page and sidebar tabs.
- A blog post page shows the featured image, the post body, a
  **Blog Post Author** section above the comments, and the comment
  list. The author's picture, About text and social icons come from
  that author's user record (editable in Admin → Members and in
  Account Settings), so they stay correct everywhere the author
  appears. When one of the author's subject-matter expert tags
  matches a word in the post title or content, a shield and
  **Subject Expert** link to the author's profile are shown; with no
  matching tag, neither is shown. The same applies on petition pages.
- **Posting a comment:** type in the comment box and submit. Your comment
  appears below with its content, author, time, vote count and thumbs
  up/down voting, plus its own reply box. Replies are indented.
  - If comment moderation is on (app), your new comment is held as
    **Pending moderation** — you can see it with an amber badge, other
    members cannot, until a moderator approves it.
  - Empty comments are rejected with a validation message.
- **Comments per page:** the dropdown (5/10/20/50, default 5) is
  remembered in your browser.
- Share buttons (Facebook, X, Reddit, LinkedIn) appear on posts.

Writing and editing posts is an admin task — see
[The blog editor (TinyMCE)](#15-the-blog-editor-tinymce).

## 7. Meetings and Zoom

The Meetings page lists board meetings with agenda, date/time and join
information. There is no RSVP button; use **Join Meeting** when a join
link exists. Published minutes open in a "Minutes Published" modal with
Download and Print. Online meetings are labelled "Online (Video Call)".

### Zoom (administrators)

Admin → Settings → Zoom configures Zoom Server-to-Server OAuth:

1. Create a Zoom Server-to-Server OAuth app with the
   `meeting:write:admin` scope.
2. Set `ZOOM_CONFIG_ENCRYPTION_KEY` in the app environment (the client
   secret is stored encrypted and is write-only in the UI).
3. Enter Account ID, Client ID, Client Secret and host email, then use
   **Test Connection**.
4. When creating/editing a meeting, choose to create a Zoom meeting, or
   paste a manual join link as a fallback. Join/Launch buttons appear
   only when a join link exists.

Live Zoom meeting creation has not been tested against a real Zoom
account; there is no update/delete sync, recording or webhook support.

## 8. Forums

The Forums page lists categories in two sections (WebHosting.coop
Announcements and WebHosting Services) with collapsible section bars.
Clicking a category expands its thread list underneath it; thread
titles are plain (not bold, no hover background) and open their own
thread pages. A **Latest Threads** section, styled like the category
sections, shows the newest thread from each category. The seeded
demo data has 6 categories with 8 relevant threads each.

On a thread page you can:

- Rate the thread 1–5 stars (grey until you rate, then yellow; one
  rating per member, average shown).
- Mark replies **Helpful** (one vote per member).
- Reply, including nested replies to individual comments. Comments
  start **hidden** — select **Comments** (the downward triangle) to
  show them. Comment cards are styled distinctly from the thread
  title so it is clear they are comments.
- **Report Abuse** — reports go to the admin moderation queue.

Writing a new thread requires sign-in. **Add a New Category** is
available only to members with the moderate permission, plus admins;
other members do not see it and the API rejects the request.

Administrators manage the forums in **Admin → Forums**: categories
and threads can be created, edited, pinned, locked and hidden, and
replies moderated; changes reflect on the public forums immediately.
Forum abuse reports also appear in the Moderation queue.

## 9. Projects, roadmap and releases

- **Projects** lists cooperative projects; each project page shows its
  description, tasks, milestones and comments, and ticket numbers link to
  the individual project/ticket pages.
- The **inverted project management system (PMS)** covers sprints,
  backlogs and releases. Releases are connected to the admin PMS.
  **Active Sprints** opens the current active sprint, its statistics
  are computed from that sprint's live projects/tasks, and every
  sprint lists its projects. **Backlog** lists the projects that are
  currently backlogged under **Backlogs**, each linking to its own
  page. Sprints, projects and backlog items are all manageable in
  the admin panel, and statistics update from the live data.
- **Roadmap and Priorities** shows roadmap items in priority order.
- Admins manage projects, tasks, milestones, sprints, backlog items,
  releases and roadmap items from the dashboard. In the app, a release's
  linked issues are derived from the backlog (there is no direct
  release-to-issue link in the database yet).

## 10. Notifications

Signed-in members have a notifications page listing petition, comment,
meeting and system notifications. Notification preferences in Account
Settings control which kinds you receive. Administrators can edit
notification templates and send broadcasts from the dashboard; the admin
topbar bell shows recent admin actions. Email delivery of notifications
is not wired yet, so notifications are in-app only.

## 11. Account settings

This section explains every user account setting. Account settings have
six pages, shown in a sidebar on each: **Account Settings**,
**Vote History**, **Notifications**, **Security**, **Privacy** and
**Account Deactivation**. Reach them from your name menu in the header
(Account Settings, Notifications, Vote History, Log Out). You must be
signed in; signed-out visitors are sent to the login page first.

How saving works differs by page:

- **Account Settings** has explicit **Save / Cancel** buttons for the
  whole form. Your photo saves separately, immediately, from its modal.
- **Notifications, Privacy, Security switches and Deactivation
  switches save automatically** the moment you flip them — there is no
  Save button. If saving fails, the switch flips back and an error
  message appears.
- Every field and switch has a "?" tooltip explaining it.

In the **static site** all of this is browser-local: settings persist
only in that browser, privacy choices only affect how the profile
renders there, and sample sessions/history/votes are shown. In the
two-factor authentication uses an authenticator app (see Security) and
deactivation/delete take effect immediately instead of being requests.

### Account Settings page

**Profile Information**

- Your current photo (a generic silhouette if none) with a **Change**
  button opening the Change Profile Picture modal: choose a
  JPG/PNG/GIF/WebP/AVIF image up to 5 MB, see the preview, then
  **Save Photo**. The new photo replaces your header avatar, profile
  picture and comment avatars immediately, independently of the main
  Save/Cancel. There is no remove-photo option.

**Member Information**

- **First Name** and **Last Name** (both required): your display name
  on your profile, petitions and comments; your first name appears in
  the header menu and in headings such as "About *Brian*".
- **Username** (required): 3–30 characters of letters, digits, `.`,
  `_` or `-`, starting with a letter or digit, no `@`, and unique. It
  is your public member name — and also a sign-in identity: you can
  log in with your email **or** your username. (The
  `townhall.webhosting.coop/<username>` address shown beside the field
  is the intended profile address; profile pages currently route via
  `member-profile.html`, and the separate profile-URL slug is set in
  Complete Profile.)

**Member Experience**

- **About:** a short summary of your background, shown on your profile
  when Display Biography is on (Privacy page).
- **Website URL, GitHub URL, Facebook URL, X URL, LinkedIn URL,
  Reddit URL:** all optional; if filled they must start with
  `http://` or `https://`. They appear as links/icons on your profile
  and stay hidden while blank. Note the Privacy page's Display Website
  switch gates **all** of these links, not just the website.
- **Subject Matter Expert Tags:** type a tag and press Enter or comma
  to add it as a pill; × removes it; duplicates are ignored. Honest
  limits: these tags are stored separately from the Complete Profile
  expert tags that fill your profile skills list, and a tag longer
  than 40 characters is dropped when the page reloads — keep tags
  short and set profile skills via Complete Profile.

**Personal Information**

- **Email Address** (required, unique): your sign-in identity and
  notification address. Changing it takes effect for sign-in
  immediately; no verification email is sent. Other members see it
  only if Display Email Address is on — and that switch is **on by
  default**, so turn it off in Privacy if you want your email kept
  private.
- **Phone Number** (optional): digits with spaces, brackets, dashes or
  a leading `+`. Kept private, never shown on your profile, and not
  used for SMS (messaging is not wired).
- **Country:** where you are based. Private, except it appears as your
  profile location when Display Location is on.
- **Language:** your preferred language, saved with your account. The
  interface is in English until translations are added.

**Save** validates everything, shows errors inline under the field
(for example a taken username or email), and confirms with a message.
If you changed your email or username, use the new one next time you
sign in. **Cancel** discards unsaved edits and restores the last saved
values.

Occupation, cover photo, gallery, About video, experience paragraph,
portfolio URL, profile-URL slug and company logo are **not** on this
page — they are Complete Profile steps on your member profile (see
[Your profile and Complete Profile](#4-your-profile-and-complete-profile)).

### Vote History page

Read-only: your votes cannot be changed here. It lists every petition
you voted on, newest first, with its title, description, your Yes/No
direction, and links to the petition, meeting notes and roadmap.
**Search Votes** filters by title as you type; the list paginates ten
per page. Stat cards show Completed Votes, Total Yes Votes, Total
Down Votes and Board Approved counted from your own votes; the Total
Votes and Active Petitions cards are template sample numbers, not
live totals. Your own page always shows your votes; what *other*
members see is controlled by Display Vote History in Privacy.

### Notifications page

Two parts: **Your Notifications** (your in-app notification list —
unread items are bold with a red dot; **Mark read** per item or
**Mark all as read**; ten per page) and the **preference switches**.
Despite the "Email Notifications" heading, delivery is **in-app
only** — no email transport is wired yet.

Each switch auto-saves and controls one notification type: **New
Petitions** (on), **Petition Comments** (on), **Replies to My
Comments** (on), **New Votes** (off), **Voting Deadlines** (off),
**Board Decisions** (on), **Meeting Announcements** (on), **Roadmap
Changes** (on), **Project Updates** (off) and **Member Mentions**
(off). A notification is created only if the admin template for that
type is enabled, your switch is on, and the master Disable
Notifications switch (Account Deactivation page) is off.

Honest limits: notifications currently exist for comments on your
petitions/posts/projects, petition status changes, new petitions
(sent to admins/board/moderators, not all members), login alerts,
deactivation requests and admin broadcasts. The switches for new
votes, voting deadlines, meetings, roadmap, projects, mentions and
replies save your preference, but nothing sends those notifications
yet. Login Notifications is a switch on the Security page, not here.

### Security page

- **Change Password:** enter your current password, a new password
  and confirmation, with a strength meter. The app requires the
  current password to be correct and the new one to be at least
  8 characters (the on-screen advice to use 12+ mixed characters is
  good practice but not enforced; the static site does enforce 12+
  and different-from-current). On success your other sessions are
  signed out; this session stays signed in.
- **Two-Factor Authentication:** real authenticator-app (TOTP)
  protection. Enrolling asks for your current password, shows a QR
  code / manual secret unique to your account, and only enables
  after you enter a correct 6-digit code. The secret is stored
  encrypted (`TOTP_ENCRYPTION_KEY`). From then on, member **and**
  admin sign-in ask for the current code; a backup recovery code
  works once instead and is consumed. Disabling requires your
  password plus a current code. If an operator turns on "Two-Factor
  Required for Admins" in admin Settings, admin access is blocked
  until the admin has enrolled — enroll admins first.
- **Active Sessions:** lists your signed-in sessions (browser, IP
  address, operating system, sign-in time; the current one is marked
  "this device"). **Remove** signs that device out immediately.
  Sessions last 1 day, or 30 days with Remember me.
- **Login History:** a searchable list — but honestly it is the same
  active-sessions list, not a history: past, expired or revoked
  sign-ins do not appear, and there is no success/failure record.
  "Last Access" is the sign-in time.
- **Trusted Devices:** the same session list again; **Remove** revokes
  that session. There is no separate trusted-device registry and no
  device verification at sign-in.
- **Login Notifications** switch (on by default): creates an in-app
  "New sign-in" notification each time you sign in, provided the
  admin login-alerts setting is also on. No email is sent, and the
  master Disable Notifications switch does not stop these.
- **Account Recovery:** choose a Recovery Type (Email Verification,
  SMS Verification or Backup Recovery Codes), set a Recovery Email
  and Recovery Phone Number, and use **Generate Recovery Codes** to
  create 10 one-time backup codes shown **only once** — save them
  somewhere safe; only their hashes are stored, regenerating
  invalidates the old set, and afterwards only the remaining count is
  code). The **Recovery Email Notifications** switch saves
  immediately; **Save** stores the type and contacts. Backup
  recovery codes **are** consumed: one code can be used once at the
  two-factor sign-in challenge instead of an authenticator code.
  Honest limit: email/SMS recovery delivery is not wired, so keep
  the backup codes themselves somewhere safe.
- **Sign Out All Devices:** signs out every session except this one,
  with no confirmation prompt.

### Privacy page

All controls auto-save. You and admins/board/moderators always see
your full profile; these settings control everyone else.

- **Public Visibility:** **Public** (anyone, including signed-out
  visitors), **Members Only** (signed-in members), or **Private**
  (only you; others see little more than your name, username and
  role, and your petitions/votes are hidden).
- **Display Real Name** (on): off shows "TownHall Member" instead of
  your name.
- **Display Email Address** (on by default): off keeps your email
  private, for sign-in and notifications only.
- **Display Location** (off): shows your location/country on your
  profile.
- **Display Website** (off): shows your website **and** GitHub,
  Facebook, X, LinkedIn, Reddit and portfolio links.
- **Display Biography** (on): shows your About text (and experience).
- **Display Online Status** (on): controls whether your last sign-in
  time is exposed; there is no live presence indicator.
- **Allow Profile Comments** (on): stored preference; not yet
  enforced by the comment system.
- **Display Vote History:** Public / Members Only / Private — who can
  see the petitions you voted on, when your profile itself is visible
  to them.
- **Allow Member Messages:** Public / Members Only / Private — stored
  preference; there is no member-messaging feature enforcing it yet.

Always visible when your profile is visible: avatar, username, role,
title, expert tags, gallery, cover photo, About video and profile
URL. Phone number and language are never shown.

### Account Deactivation page

Four auto-saving switches and two delete buttons. In the app these
are **requests for board review**, not instant actions; in the demo
they take effect immediately; in the static site they are recorded
in that browser only.

- **Temporarily Deactivate Account:** turning it on sends a pending
  deactivation request and notifies admins. Nothing changes until an
  admin approves it in Admin → Security, which deactivates the
  account, signs you out everywhere, refuses sign-in and hides your
  public profile. Turning it off again before approval cancels the
  request. There is no self-service reactivation after approval.
- **Hide Public Profile:** sets your Privacy visibility to Private;
  turning it off restores your previous Public/Members Only choice.
  It is the same setting as the Privacy page, through a second door.
- **Disable Notifications:** the master switch — blocks all gated
  in-app notifications and admin broadcasts while your individual
  Notification switches keep their values. Login alerts still arrive
  unless you turn those off in Security.
- **Retain Contributions** (on): records whether your petitions,
  comments and votes should be kept if your account is removed.
  Honest limit: nothing in the app acts on this preference yet.
- **Delete Personal Information:** opens a modal listing what would
  be removed (name, username, email, phone, photo, About, links,
  country, language, tags — not your contributions), requires ticking
  an acknowledgement, then sends a board-review request. The app does
  not itself delete the information, even after approval — approval
  deactivates the account; actual erasure is a manual/board action.
- **Delete Account Permanently:** the same request flow with a
  stronger warning (account, profile, access and settings). Again,
  no account or data deletion is performed by the code; treat it as a
  formal request to the board.

## 12. Roles and permissions

| Role | Can do |
| --- | --- |
| Visitor | Read public pages. |
| MEMBER | Everything in sections 4–11: vote, comment, submit petitions, post in forums, manage own profile/settings. |
| MODERATOR | Member abilities plus dashboard access and moderation (comments, forum reports), subject to the permission matrix. |
| BOARD | Member abilities plus dashboard access, subject to the permission matrix. |
| ADMIN | Full dashboard access; the ADMIN row of the permission matrix is locked on. |

Admin → Roles edits the permission matrix (which roles may moderate
comments, manage settings, manage members, and so on). Forum category
creation, for example, follows the moderate-comments permission, with
admins always allowed. You cannot demote or suspend yourself or the last
admin. Every admin change is written to the audit log.

## 13. Admin dashboard

This section explains every admin panel section and option. The
**Template** pages (Styles, Navigation, Header & Footer, Theme) have
their own section next; everything else is here.

### Who can use the admin panel

Sign in at **`/admin`** (demo: `#/admin`) with an ADMIN, BOARD or
MODERATOR account. The admin login asks for email, password and an
optional **Remember me** (a longer session); member credentials are
denied there — members use the normal login page. Suspended accounts
cannot sign in.

What each role may actually do is controlled by the permission matrix
(see [Roles and permissions](#12-roles-and-permissions)). Two things to
know:

- The sidebar shows every section to every admin role. If your role
  lacks a section's permission, the page opens but its data/actions are
  refused with an error. ADMIN always passes; seeded defaults give
  BOARD everything except managing roles, and MODERATOR petition
  approval, comment moderation and reports.
- Almost every change you make is written to the audit log
  (Security & Audit, below).

In the **static site** there is no server: admin sign-in is a
browser-local demo check, there is no real permission enforcement, and
every edit persists only in that browser. Never enter real secrets
(especially a Zoom client secret) into the static admin.

### Finding your way around

The sidebar groups the sections: **Overview**; **Governance**
(Petitions & Voting, Voting Categories, Roadmap & Priorities, Board
Meetings); **Content** (Blog Posts, Policy Pages, Notifications);
**Community** (Members, Roles & Permissions, Comments, Moderation,
Forums); **Projects** (Projects, PMS: Sprints & Releases, Reports &
Analytics); **Template** (Styles, Navigation, Header & Footer,
Theme — scroll down, it sits below Projects); **System** (Security &
Audit, Settings, **Documentation** — the full user guide in the admin
theme, with a book icon); then **View Site**, which returns to the
public home page.

Admin actions update **in place without refreshing**: approving a
petition flips its status and the stat counts immediately, and the
same applies to blog publish/feature, member promote/suspend,
comment/moderation decisions, project/PMS status, meeting minutes,
policy toggles, reordering and form saves. If the server rejects a
change, the panel rolls back and shows the error. Admin changes are
reflected on the live public site.

The topbar shows the page title, a bell (recent admin actions, with a
link to the full audit log), and your avatar/name menu, whose item is
**Log out**. On phones the hamburger opens the sidebar as a slide-in
menu. Throughout the panel:

- **"?" icons** beside headings, fields and columns explain what the
  option does and its limits (hover, focus or tap; Escape dismisses).
- **Stat cards** at the top of most pages summarise counts; in the app
  they are filled from the database on load.
- **Search boxes and status filters** narrow list tables; lists are
  paginated five rows per page with Previous/numbered/Next controls.
- **Modals** (add/edit forms) have Close (×) and Cancel; destructive
  actions ask for confirmation first. A toast confirms each save.

### Overview

The landing dashboard. Nine stat cards: Total Members, Active
Petitions, Votes Cast, Open Projects, Blog Posts, Upcoming Meetings,
Comments in Review (links to the moderation queue), Notifications
Sent, and Deactivation Requests (links to Security). Below: a
"Manage TownHall" link grid mirroring the sidebar, **Votes per Month**
(last 12 months) and **Petitions by Category** charts, a Recent
Activity list from the audit log, **Pending Approvals** (each pending
petition with **Approve** to publish it and **Flag** to pull it from
public listings), and the next three Upcoming Meetings. There are no
settings here — it is a summary and shortcut page.

### Petitions & Voting

Stat cards: Active, Pending Review, Passed, Flagged.

- **Voting close time panel:** set the default voting duration
  (number + minutes/hours/days) and **Save**. This is the per-member
  countdown that starts when a member votes; inside it they may change
  or withdraw their vote, after it their vote is locked. It does not
  close voting for members who have not voted.
- **Search** and **status filter** (All Statuses, Active, Pending
  Review, Passed, Flagged, Closed).
- **Table:** Petition (title + category), Author, Votes (yes/no),
  Status, Submitted, Actions. Row actions, as applicable: **View**,
  **Edit**, **Approve** (pending → Active), **Mark Passed**,
  **Flag** (removes from public listings), **Delete** (permanent,
  confirmed).
- **View modal:** full description, author, votes and status, with
  Approve / Flag / Edit / Delete Petition buttons.
- **New Petition / Edit modal:** Title (required; the basis of the
  petition's link), Category (including the admin-curated Featured
  category), Status (Pending Review / Active / Passed / Flagged /
  Closed), Description (required), optional Voting deadline date,
  optional per-petition Voting duration in minutes (blank = the
  default above), and a legacy exact close time that no longer closes
  voting for non-voters.

When **Petition Review Required** is on in Settings, new member
submissions wait as Pending Review until an admin approves them;
when it is off they go live immediately. Reaching the
votes-required threshold does not pass a petition automatically — an
admin marks it Passed.

### Voting Categories

Stat cards: Categories, Petitions Categorised, Votes in Categories,
Enabled (x of y).

- **Table:** Order (↑/↓ buttons set the public filter order), Category
  (name, description, "Curated" badge on Featured), Petitions count,
  Votes count, **Enabled toggle** (off hides the category publicly and
  blocks new petitions/votes in it; existing petitions are kept),
  **Rename** (changes the label only), and **Delete** (confirmed;
  petitions in the category are reassigned to a fallback/Uncategorized
  category, never deleted with it; Featured and the last category are
  protected).
- **Add Category form:** Name, Description, **Add category**. New
  categories start empty, enabled, and last in order.

### Roadmap & Priorities

Stat cards: Roadmap Items, In Progress, Scheduled, Total Priority
Votes.

- **Table:** Priority, Item (title + description), Timeframe, Votes,
  Linked Petition / Project, Status, Actions. The **status dropdown**
  (Backlog / Scheduled / In Progress / Completed) saves immediately;
  **↑ Up / ↓ Down** set the public order without changing votes or
  status; **Edit** loads the item into the form below.
- **Add/Edit form:** Title, Quarter/Timeframe (free text — a target,
  not a committed date), Status, Linked Petition / Project (free text,
  e.g. "Petition: Dark mode"), then **Add item** or **Save**, with
  **Cancel edit** while editing. New items join the bottom with
  0 votes. There is no Delete button in the interface.

### Board Meetings

Stat cards: Upcoming, This Month, Motions Passed, Avg Attendance
(from RSVPs; shown as "—" when there is no data).

- **Upcoming Meetings cards:** date/time, title, location, agenda,
  attending/maybe counts, **View** and **Edit**. When the meeting has
  a Zoom or manual join link, a join/launch button appears (the host
  start link is admin-only; members only ever see the join link).
- **Past Meetings table:** search, minutes filter (All / Minutes
  Published / Minutes Draft), and per row **View**, **Edit**,
  **Edit Minutes**, and **Publish Minutes** on drafts.
- **Schedule Meeting / Edit modal:** Title (required), Date (required;
  decides upcoming vs past), Time, Location/link, Agenda (one item per
  line, or type one item and click **Add Item**), **Create Zoom
  meeting** checkbox (uses the Zoom settings; if Zoom fails the meeting
  still saves with a notice), and a Manual Zoom join link fallback
  (must be an https Zoom link; gives members a "Launch Zoom Meeting"
  button).
- **Minutes modal:** Minutes text, **Publish Minutes** (makes them the
  public record) or **Save Draft** (admin-only).

Live Zoom creation is untested until real Zoom credentials are entered
in Settings; in the static site only manual/default links work.

### Blog Posts

Stat cards: Published, Drafts, Scheduled, Total Views. Search and
status filter (All / Published / Draft / Scheduled). The
**Blog listings shown** setting controls how many posts the public
WebHosting.coop Blog listing shows per page (default 5, paginated);
saving it updates the public listing.

- **Table:** Post (title — linked to the post's public page —
  Featured badge, category), Author, Status,
  Views, Comments count, Date, Actions: **View**, **Edit**, **Publish**
  (draft/scheduled → live), **Unpublish** (back to draft),
  **Feature/Unfeature** (pins the post to the home hero and blog hero),
  **Delete** (confirmed).
- **New Post / Edit modal** (expand-to-fullscreen button beside Close;
  Escape exits fullscreen and keeps the modal open): Title (required;
  renaming changes the post's link), Category, Status (Published /
  Draft / Scheduled), Excerpt (blank = start of the body), **Body**
  in the TinyMCE editor (see
  [The blog editor](#15-the-blog-editor-tinymce)), and a **Featured**
  toggle (featuring a draft has no public effect until published).

"Scheduled" does not publish automatically at the date — an admin must
click Publish.

### Policy Pages

Stat cards: Policy Pages, Published, Drafts, Last Updated.

- **Table:** Page (title + filename, e.g. `privacy.html`), Last
  Updated, Status, **Published toggle** (off makes the public page
  return 404, even from old links), **Edit**, **Preview**.
- **Edit Policy panel:** Title, Body (plain text only — a blank line
  starts a new paragraph; no heading/list formatting), **Save
  Policy**, **Preview Page**. Saving is not publishing; the toggle
  controls visibility. Seeded pages are Privacy Policy, Terms of
  Service, Cookie Policy and Community Guidelines — sample text that
  should be reviewed by counsel before publishing.

### Notifications

Stat cards: Sent This Month, Delivery Rate, Unread, Active Templates.

- **Notification Types & Templates table:** Type, Channel, Trigger,
  **Enabled toggle**, Last Sent. The ten types are New Petitions,
  Petition Comments, Replies to My Comments, New Votes, Voting
  Deadlines, Board Decisions, Meeting Announcements, Roadmap Changes,
  Project Updates and Member Mentions. Turning a type off blocks it for
  everyone, overriding member preferences.
- **Send a Broadcast:** Audience (All members / Board members /
  Moderators), Subject, Message, channel checkboxes **Email** and
  **In-app**, then **Send broadcast** (immediate). It creates in-app
  notifications for audience members who have not opted out.
- **Recent Broadcasts** list and a **Delivery Stats** panel.

Honest limit, stated in the panel: **email is not wired up** — only
in-app delivery works, so keep In-app ticked to reach members, and
treat the email delivery/open figures as illustrative.

### Members

Stat cards: Total Members, Admins, Moderators, Suspended. Search and
filter (All / Admins / Moderators / Members / Suspended).

- **Table:** Member (avatar, name, email), Role, Votes Cast,
  Petitions, Joined, Status (Active/Suspended), Actions: **View**,
  **Edit**, **Change Password**, **Promote** (raises the role one
  step; hidden for Admins), **Suspend / Reinstate**. You cannot suspend
  or demote yourself or the last admin.
- **View modal:** role/status, joined date, votes, petitions, recent
  voting history and experience, with Edit Member, Change Password and
  View Public Profile.
- **Change Password modal:** New password (at least 8 characters) and
  confirmation. The member is signed out everywhere; the new password
  is not emailed, so share it securely yourself.
- **Add Member / Edit modal:** Full name, Email (the sign-in name; no
  invitation email is sent), Role (Admin / Moderator / Member — use
  Roles & Permissions to make someone a Board Member), Status
  (Active/Suspended). After adding a member, set their password with
  Change Password.

### Roles & Permissions

- **Role cards:** Admin (full access), Board Member, Moderator and
  Member, with member counts.
- **Permission Matrix:** rows are Approve petitions, Moderate
  comments, Manage members, Publish blog posts, Manage meetings,
  Manage projects / PMS, View reports, Manage settings and Manage
  roles; columns are Admin (locked on — toggles disabled), Board
  Member, Moderator and Member. Each toggle saves immediately.
  Granting a permission to Member gives it to **every** member, so use
  that column carefully.
- **Member Role Assignments table:** each member's current role with an
  Assign Role dropdown (Admin / Board Member / Moderator / Member)
  that takes effect on their next admin action. You cannot demote
  yourself or the last admin.

### Comments

Stat cards: Total Comments, Pending, Flagged, Pinned. Search, status
filter (All / Approved / Pending / Flagged / Removed), and a link to
the flagged queue in Moderation.

- **Table:** Comment (text, Pinned badge, and context — which petition,
  blog post or project it belongs to), Author, Votes score, Status,
  Actions: **Approve** (makes it visible), **Remove** (hides it),
  **Pin/Unpin** (pins to the top of its thread). Covers petition, blog
  and project comments.

### Moderation

The queue for flagged/pending comments **and** forum "Report Abuse"
submissions. Category/thread management itself lives in
Admin → Forums (below).

Stat cards: Flagged Comments, Pending Review, Removed Today, Active
Warnings. Search, filter (All / Flagged / Pending / Approved /
Removed), link back to All comments.

- **Queue table:** Comment (with context; forum reports appear as
  "Forum report: …"), Author, Reports count, Status, Actions:
  **Approve**, **Remove**, and **Warn** (records a warning to the
  author and returns the comment to pending for a final decision).

If Comment Moderation is on in Settings, every new comment starts as
Pending here until approved.

### Forums

Manage the public forums: categories and threads can be created and
edited, threads pinned, locked or hidden, and replies moderated.
Counts (categories, threads, replies) come from the live forum data,
and every change reflects on the public Forums pages immediately.
Abuse reports from thread pages also land in the Moderation queue.

### Documentation

The full TownHall user guide — this document — inside the admin
panel, in the admin theme, with a sticky Contents list. The public
counterpart is the footer **Support** page, which explains how to
use each feature in novice, plain language.

### Projects

Stat cards: Active Projects, Current Sprint, Backlog Items, Releases,
with links to the PMS, backlog, releases and reports.

Search and status filter (All / On Track / At Risk / Completed /
Planning).

- **Table:** Project, Owner/Team, Sprint, Progress bar (a manual
  0–100% figure, not calculated from tasks), Status (Planning / On
  Track / At Risk / Completed / Archived), Updated, Actions: **View**,
  **Edit**, **Archive**, **Mark Complete**.
- **View modal:** description, progress, status, and the Tasks &
  Milestones list — click a task/milestone status pill to cycle it
  (To Do → In Progress → Done), and use the "Add a task…" box with
  **Add Task**. Buttons: Edit Project, Open in PMS, Close.
- **New Project / Edit modal:** Project name, Description, Owner/team,
  Status, and a Progress slider/percentage. Sprint assignment comes
  from the PMS, not this form.

### PMS: Sprints & Releases

Stat cards: Active Sprint, Backlog Issues, In Progress, Done This
Sprint.

- **Current Sprint Board:** four columns (To Do / In Progress /
  In Review / Done) with issue cards (code, title, points, assignee).
  The board is read-only; actions live in the Backlogs table.
- **Sprints list:** name, goal, date range and a status pill — click
  the pill to cycle Scheduled → In Progress → Completed.
  **Create Sprint form:** Sprint name, Goal, Start date, End date.
- **Backlogs table:** search, status filter, and columns Item (title +
  code), Priority, Status, Points (effort), Assignee, Actions:
  **Raise priority**, **Start** (→ In Progress), **Done**
  (→ Completed).
- **Releases table:** Version, Date, Status pill (click to cycle),
  Notes, **Edit**, **Delete**. **Create/Edit Release form:** Version,
  Date, Status, Notes, with **Create Release / Save Changes** and
  **Cancel** while editing.

### Reports & Analytics

Stat cards: Votes This Month, New Members, Petition Approval Rate,
Meeting Attendance.

- **Petition Activity:** created vs resolved over the last 6 months,
  with **Export CSV**, **Export PDF** and **Print** buttons.
- **Projects by Status:** doughnut chart of project groupings.
- **Top Petitions:** the top five by votes with percentage yes and
  View links, plus its own Export CSV/PDF buttons.

Export CSV downloads `townhall-report.csv` (totals,
petitions/projects by status, members by role, votes by category, top
petitions) from the current database, with spreadsheet-formula
injection neutralized. **Export PDF** downloads a real PDF report;
**Print** prints the report window. Windows are fixed (this month,
last 6 months); there is no date-range picker.

### Security & Audit

Stat cards: Active Sessions, 2FA Coverage, Deactivation Requests,
Failed Sign-ins (7 days) — sessions and deactivation requests come
from the database; treat coverage/failed-sign-in figures as
illustrative.

- **Security Settings toggles** (kept in sync with Settings →
  Security): Require two-factor authentication for admins, Login
  alerts, Trusted devices, Account recovery, and a Session timeout
  dropdown (15 minutes to 8 hours). Members enroll an authenticator
  app from Account Settings → Security (Enable 2FA, add the secret
  key, enter its 6-digit code); after that, sign-in asks for the
  current code, and a backup recovery code works once instead.
  Turning the admin 2FA requirement on blocks admin access for
  admins who have not enrolled, so enroll admins first. Trusted
  devices remain a stored list, and login alerts are in-app only.
- **Active Sessions table:** Member, Device/Browser, Location, Last
  Active, Status, and **Revoke** (signs that device out immediately).
- **Account Deactivation Requests table:** Member, Requested date,
  Reason, Status, **Approve** / **Deny**. This records the decision on
  the request; it does not itself delete the member's data.
- **Audit Log:** search by actor or action, filter by category
  (Sign-in, Security, Petitions, Moderation, Members, Settings), with
  Time, Actor, Action and Target columns. Every admin change writes
  an entry here.

### Settings

Each block saves with its own **Save Changes** button, except Styles
and Zoom, which save separately (Styles is covered in the next
section).

- **Site Settings:** Site Name, Tagline, and **Maintenance Mode**
  (on = non-admins get a maintenance page; login and public policy
  pages stay reachable, and admins bypass it).
- **Voting & Petitions:** Votes Required to Pass (a saved threshold —
  an admin still marks petitions Passed manually), Petition Voting
  Window in days (legacy default; the per-member minutes window on
  the Petitions page governs changing/withdrawing votes),   **Petition
  Review Required** (on = new member submissions wait as Pending
  Review for admin approval; off = they publish immediately and
  admins are notified), **Comment Moderation** (on = all new comments are pending
  and hidden until approved; off = comments appear immediately and are
  reviewed if reported).
- **Notifications:** Weekly Email Digest (stored only — no digest is
  emailed), New Petition Alerts (in-app to admins), Moderation Alerts
  (in-app to moderators when comments are flagged/held).
- **Security:** Two-Factor Required for Admins (real TOTP
  enrollment required for admin access) and Session Timeout
  (admin sessions idle-expire at the configured timeout), mirroring
  Security & Audit, plus a link to the public Security page.
- **Policy Pages mini-list:** Privacy, Terms and Cookie pages with
  last-updated dates and Edit links.
- **Zoom Meetings:** **Enable Zoom** toggle; Zoom Account ID, Client
  ID, Client Secret (password field — leave blank to keep the stored
  secret; only "secret saved / not saved" is ever shown, and in the
  app it is encrypted at rest), Host email / Zoom user ID (blank =
  the Zoom account owner), Default duration in minutes, Default
  timezone; **Test Connection** (checks the Server-to-Server OAuth
  credentials) and **Save Zoom Settings**. Set
  `ZOOM_CONFIG_ENCRYPTION_KEY` first — see
  [Installing and running TownHall](#2-installing-and-running-townhall).
  In the static site, Zoom settings are browser-local only, with an
  extra Default Meeting Link fallback field and a Clear button; do
  not enter a real secret there.
- **Danger Zone — Delete All Demo Data:** permanently deletes demo
  content — petitions, votes, blog posts, comments, meetings, forum
  threads/replies, projects, sprints, backlog, roadmap, notifications
  and demo member accounts — after you type **DELETE** to confirm.
  ADMIN role only. Your administrator account, site settings, policy
  pages, voting/forum categories, role permissions and the audit log
  are kept; uploaded files are not removed. Back up first: this
  cannot be undone from the dashboard. In the static site it clears
  every TownHall record saved in that browser (sample content built
  into the template files remains).

## 14. Template: Styles, Navigation, Header & Footer, Theme

The **TEMPLATE** section sits in the admin sidebar under PROJECTS
(scroll down — it is below the fold). Each link has an icon to the left
of its title. In the app these choices are stored in the database and
apply to every visitor; in the static site they are browser-local. The
four pages compose: logos/colours/font from Styles, links from
Navigation, layout from Header & Footer, backgrounds from Theme.

### Styles

In the app, Styles is a section of the Settings page (the sidebar link
jumps to it); in the static site it is its own page. Changes apply
immediately.

- **Primary Logo:** upload/change the logo shown in the header and
  admin, with a preview, or remove it to restore the default.
- **Footer Logo:** a separate footer logo with its own upload/remove.
  If unset, the footer falls back to the primary logo, then to the
  default. App uploads accept JPG/PNG/GIF/WebP/AVIF/SVG up to 5 MB;
  static uploads are smaller and stay in that browser.
- **Colour Scheme:** six presets — TownHall Blue (default), Emerald,
  Royal Purple, Crimson, Forest, and Slate & Orange. Clicking a preset
  applies and saves it. For custom colours, use the primary/accent
  colour pickers or type 6-digit hex values, then **Apply Custom
  Colours**; lighter/darker shades are derived automatically.
- **Site Font:** a grid of preview cards, each rendered in its own
  typeface — Poppins (default), Inter, Roboto, Open Sans, Lato,
  Montserrat, Raleway, Nunito, Work Sans, DM Sans, Source Sans 3,
  Playfair Display, Merriweather and Lora. Clicking applies the font
  site-wide, public pages and admin, immediately. Non-default fonts
  load from Google Fonts, so they need internet to display; fallback
  stacks are in place.
- **Reset to Default:** restores the default logos, TownHall Blue
  colours and the Poppins font together.

### Navigation

Two link editors with the same controls:

- **Primary Navigation Links** — the header menu on desktop and the
  mobile menu.
- **Footer Links** — the link list in the site footer.

Each editor lists rows of **Label** and **URL** (a site page such as
`blog.html`, or a full `https://` address; unsafe URLs are rejected),
with ↑/↓ buttons to reorder and × to remove a row. **Add Link** appends
a row (maximum 20 links), **Save Navigation / Save Footer Links**
publishes the list, and **Reset to Default** restores that list's
original links. The demo also offers Legal Links and a live preview.

### Header & Footer

Layout option cards — click one to select and save it; the selected
card is badged, and a preview line plus View Site link show the result.

- **Header:** Logo Left + Nav Right (default), Centered Logo, Stacked
  (full-width brand nav bar), or Logo Right + Nav Left.
- **Navigation arrangement:** Horizontal (default), Centered, Pills,
  or Spread.
- **Footer:** Standard (default), Columns, Centered, or Minimal
  (no logo).
- **Company Name:** an input pre-filled with **WebHosting.coop**
  (maximum 80 characters). **Save Company Name** replaces only the
  name in the footer copyright line ("Copyright © 2026 <name>") on
  every public page, including the signed-out login/legal footers;
  page content and logos are unchanged.
- **Reset to Default:** restores all three layouts and the company
  name.

The standalone login page keeps its own header/footer; its logo and
colours still come from Styles, and its links from Navigation.

### Theme

Backgrounds for four areas, each with its own identical panel:
**Top Bar** (the utility bar), **Hero Slider** (home/blog hero),
**Footer**, and **Sub Page Header** (the blue band on inner pages).
Each panel has a preview and five mode buttons:

- **Default Image** — the template's original background.
- **Upload Image** — choose an image file (app: JPG/PNG/GIF/WebP/AVIF
  up to 5 MB, stored on the server for all visitors; static:
  browser-local), with **Remove Image**.
- **Solid Color** — colour picker plus hex input.
- **Gradient** — From/To colour pickers with hex inputs, and a
  Direction dropdown (Left to right, Right to left, Top to bottom,
  Bottom to top, Diagonal 135°, Diagonal 45°).
- **No Background** — transparent; the panel warns that the area's
  white text may become unreadable.

**Save & Apply** publishes that area; **Reset This Area** returns just
that area to its default. The global **Reset to Default** returns all
four areas to the template images without touching Styles, Navigation
or Header & Footer. In the app, uploaded theme images live under
`public/uploads/theme/` — on container hosting that folder needs a
persistent volume, backed up with the database.

## 15. The blog editor (TinyMCE)

Admin → Blog Posts → New Post (or Edit) opens the post modal. The
**Body** field is the TinyMCE rich-text editor, self-hosted (no API key
or CDN) in the static/app builds.

- **Menubar:** File, Edit, View, Insert, Format, Tools, Table, Help.
- **Toolbar:** undo/redo, block formats (headings, quote, code), font
  family/size, bold/italic/underline/strikethrough, sub/superscript, text
  and background colour, alignment, line height, lists, indent,
  blockquote, horizontal rule, page break, non-breaking space,
  link/unlink, anchor, image, media, table, accordion, special
  characters, emoticons, insert date/time, LTR/RTL, clear formatting,
  find/replace, preview, visual blocks/characters, source code, code
  sample, full screen and help. Quickbars appear on selection/insert.
- Click in the Body area and type; the word count updates in the status
  bar. The editor is drag-resizable, taller in full-screen modal mode,
  and the excerpt field is resizable too.
- Tables, images, figures, accordions, styled text and YouTube/Vimeo
  embeds are supported. Content is sanitised on save (client and server):
  scripts, event handlers, `javascript:` links and unsafe iframes are
  stripped; only YouTube-nocookie/Vimeo sandboxed embeds survive.
- Premium TinyMCE plugins (export, powerpaste, spellchecker, mentions,
  AI, etc.) are not part of the open-source package and are not included.
- If the editor ever fails to load, a plain-text fallback is provided so
  the post can still be written and saved.

## 16. Troubleshooting

- **"I can't vote/comment."** You are probably signed out, or your
  account is suspended. Sign in and try again; voting and commenting
  require a session.
- **"My vote is locked."** Your personal voting window expired after you
  voted. That is by design; other members can still vote.
- **"My comment doesn't show."** If moderation is on, it is pending —
  you see it with a "Pending moderation" badge; others see it after
  approval.
- **"The admin login rejects me."** `/admin` accepts only ADMIN, BOARD
  and MODERATOR accounts. Members sign in at `login.html`.
- **"I can't find Styles/Navigation/Theme."** They are under the
  **TEMPLATE** heading in the admin sidebar, below PROJECTS — scroll the
  sidebar down.
- **"My upload was rejected."** Check the format (JPG/PNG/GIF/WebP/AVIF
  for images; MP4/WebM/MOV for video) and size (5 MB images, 50 MB video
  in the app). The modal names the problem file.
- **"The editor toolbar is blank / I can't type."** Hard-refresh the
  page and reopen the post modal; click directly in the Body area. If it
  persists, use the plain-text fallback and report the browser/version.
- **"My changes disappeared."** In the static site, data lives in one
  browser — clearing site data, or switching browser/device, loses it.
  Use the Next.js app for shared, durable data.
- **"Password reset email never arrives."** Email delivery is not wired
  yet; ask an administrator for help until an operator configures mail.
- **"Zoom Join button is missing."** Join appears only when the meeting
  has a Zoom or manual join link; check Admin → Meetings and the Zoom
  settings test connection.
- **After updating the app, pages error.** Run
  `npx prisma migrate deploy` — new features add migrations, and the
  code expects the matching schema.
- **"Port 3000 (or 3306) is already in use."** Another process is
  listening there. Stop it, or run the app on another port
  (`npm run dev -- -p 3001`, or set your host's `PORT`).
- **"Can't reach database server" (Prisma P1001) during migrate/seed.**
  MySQL is not running or `DATABASE_URL` points at the wrong host/port.
  Check that your MySQL 8 server is running and reachable from the
  app server, and that its firewall allows the connection.
- **"Access denied for user" from MySQL.** The user/password in
  `DATABASE_URL` do not match the database, or the user was created for
  a different host (`'townhall'@'localhost'` cannot connect from another
  machine). Fix the credentials or the user's host, and URL-encode
  special characters in the password.
- **"Table doesn't exist" / pages error after an update.** Migrations
  have not been applied to this database. Run
  `npx prisma migrate deploy`, then restart the app.
- **Seed fails or sample data is missing.** Make sure migrations ran
  first and `DATABASE_URL` points at the database you think it does.
  Remember the seed wipes and recreates the sample dataset — never run
  it to "fix" a production database with real data.
- **Uploaded images disappear after redeploying.** The uploads folder
  is on ephemeral storage. Mount a persistent volume at
  `public/uploads/` (see
  [Uploads: making them persist](#uploads-making-them-persist)).
- **Uploads fail with a permission error.** The app process cannot
  write to `public/uploads/`. Fix ownership/permissions for the user
  the Node process runs as.
- **Changed `.env` but nothing changed.** Environment variables are
  read at startup — restart the app (and rebuild for production).
- **Installer or site opens at the root instead of my subpath (or
  links lose the subpath).** The hosting-panel Application URL path
  and `TOWNHALL_BASE_PATH` must match exactly (for example both
  `/townhall/demo`), and the Node.js app must be restarted after
  changing either. The private installer link is then
  `https://yourdomain.com/townhall/demo/install?token=…`.
- **cPanel shows a bot check / firewall page before login.** That is
  the host's bot protection intercepting the browser, not a TownHall
  or password error. Pass the check in that browser, or ask the host
  to allowlist your connection / relax bot protection for cPanel.
- **503 from cPanel/Passenger.** Check Application root contains
  `server.js`, startup file is exactly `server.js`, Node is 18.18+
  (20 LTS recommended), then Restart the Node.js app and read its log.
- **Two-factor code rejected.** Check the phone clock is automatic
  (codes are time-based), use the current 6-digit code, or use a
  one-time backup recovery code. Codes cannot be reused.
- **Zoom secret stopped working after changing the encryption key.**
  Stored secrets are encrypted with `ZOOM_CONFIG_ENCRYPTION_KEY`;
  changing it makes the old secret undecryptable. Re-enter the client
  secret in Admin → Settings → Zoom.
