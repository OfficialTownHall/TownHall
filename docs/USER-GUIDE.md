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

<div class="support-callout" role="note" style="margin:1.2rem 0;padding:1.1rem 1.25rem;background:#0d1b2e;border-left:6px solid #f59e0b;border-radius:.9rem;color:#eaf2fb"><p style="margin:0 0 .45rem;font-size:1.12rem"><strong>Need help? Start with Support.</strong></p><p style="margin:0">Every section of this guide now opens with a short narrated video tutorial. For help with tickets, watch <a style="color:#fbbf24" href="#14-support-tickets"><strong>Section 14: Support Tickets</strong></a> and follow the written steps, or open the <a style="color:#fbbf24" href="https://townhall.software/support.html"><strong>Support page</strong></a>. Still stuck? Open a ticket from <strong>My Tickets</strong> in your name menu.</p></div>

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
14. [Support tickets](#14-support-tickets)
15. [Newsletter & Mailchimp](#15-newsletter)
16. [Template: Logo, Theme, Styles, Navigation, Header & Footer](#16-template-styles-navigation-header--footer-theme)
17. [The blog editor (TinyMCE)](#17-the-blog-editor-tinymce)
18. [Troubleshooting](#18-troubleshooting)

---

## Video tutorials

Every numbered section of this guide starts with its own short narrated video tutorial, with captions and a transcript. Press play at the start of a section, then follow the written steps below it. New recordings for all 18 sections, December 26, 2026:

- **1. What TownHall Is** (1:08) — `../public/videos/guide-01-what-townhall-is.mp4?v=20261226b` (captions `../public/videos/guide-01-what-townhall-is.vtt?v=20261226b`, transcript `../public/videos/guide-01-what-townhall-is.txt`)
- **2. Installing and Running TownHall** (1:07) — `../public/videos/guide-02-installing-running-townhall.mp4?v=20261226b` (captions `../public/videos/guide-02-installing-running-townhall.vtt?v=20261226b`, transcript `../public/videos/guide-02-installing-running-townhall.txt`)
- **3. Getting Started** (1:04) — `../public/videos/guide-03-getting-started.mp4?v=20261226b` (captions `../public/videos/guide-03-getting-started.vtt?v=20261226b`, transcript `../public/videos/guide-03-getting-started.txt`)
- **4. Your Profile and Complete Profile** (1:01) — `../public/videos/guide-04-profile-complete-profile.mp4?v=20261226b` (captions `../public/videos/guide-04-profile-complete-profile.vtt?v=20261226b`, transcript `../public/videos/guide-04-profile-complete-profile.txt`)
- **5. Petitions and Voting** (1:04) — `../public/videos/guide-05-petitions-voting.mp4?v=20261226b` (captions `../public/videos/guide-05-petitions-voting.vtt?v=20261226b`, transcript `../public/videos/guide-05-petitions-voting.txt`)
- **6. Blog and Comments** (1:09) — `../public/videos/guide-06-blog-comments.mp4?v=20261226b` (captions `../public/videos/guide-06-blog-comments.vtt?v=20261226b`, transcript `../public/videos/guide-06-blog-comments.txt`)
- **7. Meetings and Zoom** (1:07) — `../public/videos/guide-07-meetings-zoom.mp4?v=20261226b` (captions `../public/videos/guide-07-meetings-zoom.vtt?v=20261226b`, transcript `../public/videos/guide-07-meetings-zoom.txt`)
- **8. Forums** (1:05) — `../public/videos/guide-08-forums.mp4?v=20261226b` (captions `../public/videos/guide-08-forums.vtt?v=20261226b`, transcript `../public/videos/guide-08-forums.txt`)
- **9. Projects, Roadmap and Releases** (1:06) — `../public/videos/guide-09-projects-roadmap-releases.mp4?v=20261226b` (captions `../public/videos/guide-09-projects-roadmap-releases.vtt?v=20261226b`, transcript `../public/videos/guide-09-projects-roadmap-releases.txt`)
- **10. Notifications** (0:57) — `../public/videos/guide-10-notifications.mp4?v=20261226b` (captions `../public/videos/guide-10-notifications.vtt?v=20261226b`, transcript `../public/videos/guide-10-notifications.txt`)
- **11. Account Settings** (1:03) — `../public/videos/guide-11-account-settings.mp4?v=20261226b` (captions `../public/videos/guide-11-account-settings.vtt?v=20261226b`, transcript `../public/videos/guide-11-account-settings.txt`)
- **12. Roles and Permissions** (1:02) — `../public/videos/guide-12-roles-permissions.mp4?v=20261226b` (captions `../public/videos/guide-12-roles-permissions.vtt?v=20261226b`, transcript `../public/videos/guide-12-roles-permissions.txt`)
- **13. The Admin Dashboard** (1:08) — `../public/videos/guide-13-admin-dashboard.mp4?v=20261226b` (captions `../public/videos/guide-13-admin-dashboard.vtt?v=20261226b`, transcript `../public/videos/guide-13-admin-dashboard.txt`)
- **14. Support Tickets** (1:09) — `../public/videos/guide-14-support-tickets.mp4?v=20261226b` (captions `../public/videos/guide-14-support-tickets.vtt?v=20261226b`, transcript `../public/videos/guide-14-support-tickets.txt`)
- **15. Newsletter and Mailchimp** (1:04) — `../public/videos/guide-15-newsletter.mp4?v=20261226b` (captions `../public/videos/guide-15-newsletter.vtt?v=20261226b`, transcript `../public/videos/guide-15-newsletter.txt`)
- **16. Template, Marketplace Templates and Plugins** (1:08) — `../public/videos/guide-16-template-marketplace.mp4?v=20261226b` (captions `../public/videos/guide-16-template-marketplace.vtt?v=20261226b`, transcript `../public/videos/guide-16-template-marketplace.txt`)
- **17. The Blog Editor, Plugins and Templates** (1:03) — `../public/videos/guide-17-blog-editor-tinymce.mp4?v=20261226b` (captions `../public/videos/guide-17-blog-editor-tinymce.vtt?v=20261226b`, transcript `../public/videos/guide-17-blog-editor-tinymce.txt`)
- **18. Troubleshooting** (1:06) — `../public/videos/guide-18-troubleshooting.mp4?v=20261226b` (captions `../public/videos/guide-18-troubleshooting.vtt?v=20261226b`, transcript `../public/videos/guide-18-troubleshooting.txt`)


## 1. What TownHall is

<figure class="tutorial-video" data-guide-section="1" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-01-what-townhall-is.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 1, What TownHall Is">
<source src="../public/videos/guide-01-what-townhall-is.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-01-what-townhall-is.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-01-what-townhall-is.mp4?v=20261226b">Download the Section 1 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 1: What TownHall Is (1:08). Captions are burned in and available as a caption track. <a href="../public/videos/guide-01-what-townhall-is.txt">Read the transcript</a>.</figcaption>
</figure>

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

<figure class="tutorial-video" data-guide-section="2" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-02-installing-running-townhall.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 2, Installing and Running TownHall">
<source src="../public/videos/guide-02-installing-running-townhall.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-02-installing-running-townhall.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-02-installing-running-townhall.mp4?v=20261226b">Download the Section 2 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 2: Installing and Running TownHall (1:07). Captions are burned in and available as a caption track. <a href="../public/videos/guide-02-installing-running-townhall.txt">Read the transcript</a>.</figcaption>
</figure>

This section is for the person installing TownHall on their own
domain. TownHall is the **Next.js + MySQL app**
(`townhall-nextjs`), the real shared application. Start with the
**website (graphical) installer** below; the manual installation
instructions follow after it.

### Prerequisites

| Requirement | Next.js + MySQL app |
| --- | --- |
| Web browser | Yes |
| Node.js + npm | Yes — Node.js 18.18 or newer, except 19.0–19.7 (20 LTS recommended; Next.js 15 requires 18.18+, and 19.0–19.7 is not supported) |
| MySQL 8 / MariaDB 10.4+ | Yes — your own MySQL 8 or MariaDB 10.4-or-newer server with a database/user that can create and alter tables (the installers have no Docker option) |
| Disk / internet | Writable app folder, 2 GB+ free recommended; outbound internet for npm downloads |
| Free ports | 3000 (app); MySQL reachable from the app server only |
| HTTPS | Required for a public site (hosting panel SSL / reverse proxy) |
| Install location | Domain root (`yourdomain.com`) or a subpath (`yourdomain.com/townhall/demo`) — see below |

Your host can confirm these requirements for your domain before you start.

On cPanel/shared hosting, MySQL database and user names are usually
prefixed with your account name (for example `account_townhall`).
Create the user in cPanel first, add the user to the database with
**All Privileges**, and enter the full prefixed names in the wizard
exactly as cPanel shows them. The installer creates the database if
it is missing and your database user is allowed to; if your host does
not allow that, create the database in your hosting panel first.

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
        newest version that is 18.18 or higher — but not 19.0–19.7,
        which is not supported.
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
      with anyone — whoever has it can run your installer. The link
      stays valid until the Node.js app is restarted (it is not
      used up by opening it), so treat it like a password.
   7. If the app will not start, or the log shows an error, check
      the three most common mistakes first: the application root
      points at the folder containing `server.js`; the startup file
      says exactly `server.js`; and the Node.js version is 18.18 or
      newer (but not 19.0–19.7). Then click **Restart** once more. If it still fails,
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
      | **Node.js version** | **20 LTS** if offered; otherwise the newest version that is **18.18 or higher**. Do not choose 16 or lower, and do not choose 19.0–19.7 (not supported). |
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
   `server.js`, the Node.js version is 18.18 or newer (not
   19.0–19.7), and the **Application URL** path matches your install
   location (blank for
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
   18.18+ with npm, except Node 19.0–19.7; a MySQL 8 / MariaDB 10.4+ database server with a database/user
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
   **application path** (blank for a domain-root install, or your
   subpath such as `/townhall/demo`), app port, and the
   administrator's name, email and password, an optional
   member/demo password, and an optional **system email** address — the default From address for all TownHall email (use an address on the same domain as the site; leaving it blank makes the administrator email the system email until you set an own-domain address in Admin → Notifications). Passwords must be at
   least 8 characters; use 12+ mixed characters for the
   administrator. If you leave the member password blank in the
   wizard, a generated one is used but never shown and cannot be
   recovered (see below).
4. **Logo** — upload your logo (PNG/JPG/SVG/WebP/GIF, up to 5 MB, with
   preview) or keep the **default TownHall logo** and change it later
   in Admin → Template → **Logo** (Styles is Colour Scheme + Site
   Font only; the admin panel logo is permanent).
5. **Header and footer layout** — choose with previews from the same
   layouts as Admin → Template → Header & Footer: header **Logo Left
   + Nav Right** (default), **Centered Logo**, **Stacked** or **Logo
   Right + Nav Left**; footer **Standard** (default), **Columns**,
   **Centered** or **Minimal**. The choices are saved on install.
6. **Options** — the wizard explicitly asks **“Install demo data?”**
   and you must answer yes or no; choosing yes also requires ticking
   a confirmation checkbox acknowledging that installing demo data
   demo data replaces existing TownHall data in this database — content, users, site settings (theme/About/styles reset), policies and the stored Mailchimp API key are deleted; user-created tickets, forum categories and Zoom settings are kept. Back up first in the database (yes: 10 users with filled profiles and profile pictures, 15
   petitions with 0 votes, 23 blog posts with featured images and
   full content, 6 meetings, 6 forum categories with 48 relevant
   threads, 16 projects, 13 sprints, backlog, releases and roadmap;
   no: start empty with only your administrator account — the admin
   is always created), plus optional Zoom keys. The production
   build always runs in the graphical installer.
7. **Review and install** — passwords are never shown. The installer
   then writes `.env` (mode `600`), saves the logo, connects to the
   database, installs the software and database, the demo-data seed if
   you said yes, applies the site/company/logo/layout choices and
   administrator account, writes `APP_URL` from your domain, runs
   the production build (mandatory), writes `deploy/nginx.conf` and
   `deploy/Caddyfile` (subpath-aware when an application path was
   entered; the command-line installers instead write
   `deploy/townhall.service`, `deploy/nginx-townhall.conf` and
   `deploy/Caddyfile.example`), generates separate Zoom and TOTP
   encryption keys, scrubs the seed passwords from `.env` after
   install, writes both `install.lock` and `.townhall-installed`,
   and opens your TownHall site on your own domain. Restart the Node.js
   app in your hosting panel once after the wizard finishes.

Safety: the wizard only works with your private installation link,
reached on your own domain. The link's token is reusable until the
Node.js app is restarted (the cookie it sets in your browser lasts
24 hours), and with the token the install status can still be read
after the installer has locked, so keep the link private. The wizard
never writes passwords to its log, and after a successful install
writes both `install.lock` and `.townhall-installed` and refuses to
run again while either file exists. Keep both (with `.env` and
`public/uploads/`) when updating — losing them lets the installer
run again, and re-seeding wipes existing data.

### Administrator and member usernames and passwords

TownHall has **no default passwords**. The passwords are the ones chosen
during installation in the **Administrator password** and
**Member / demo password** fields (each at least 8 characters). This guide
does not print an actual password for any account.

#### If you installed demo data

| Account | Username | Email (also accepted for sign-in) | Password | Where to sign in |
| --- | --- | --- | --- | --- |
| Administrator | `DavinciEffect` only if the administrator name entered is Brian Modansky; otherwise derived from the administrator email prefix | The **Administrator email** you entered in the graphical installer; for a manual/CLI seed, `SEED_ADMIN_EMAIL` (or `admin@townhall.local` if that setting was left unset) | The **Administrator password** you entered during installation (manual/CLI: `SEED_ADMIN_PASSWORD`) | `https://yourdomain.com/admin` |
| Member (Emily Chen) | `emily.chen` | `emily@townhall.local` | The **Member / demo password** you entered during installation (manual/CLI: `SEED_MEMBER_PASSWORD`) | `https://yourdomain.com/login.html` |

Replace `yourdomain.com` with your own domain; on a subpath install
prefix both sign-in paths with the subpath (for example
`https://yourdomain.com/townhall/demo/admin` and
`https://yourdomain.com/townhall/demo/login.html`). Sign-in accepts
the username or email, case-insensitively. The other seeded board, moderator and member
accounts also use the member/demo password; the seeded board member and
moderator can use `/admin`, while ordinary members use `login.html`.

In both the graphical and command-line installers, the Member / demo
password is optional. If you leave it blank in the **graphical
installer** and install demo data, a random member password is
generated but **not shown anywhere** — not on the finish screen, not
in the install log — and the seed passwords are scrubbed from `.env`
after install, so **it cannot be recovered**. Enter a member password
during installation if you want to sign in as Emily Chen
(`emily.chen`) right away; otherwise sign in as the administrator
and reset her password in Admin → Members → Change Password. (The
command-line installers instead print generated passwords once when
they finish; save them then.)

#### If you did not install demo data

Both installers create your administrator account even with no demo
data (and no other account). Its email is
the **Administrator email** you entered, its starting username is the part of
that email before `@` (with unsupported characters removed), and its password
is the **Administrator password** you entered. Sign in at
`https://yourdomain.com/admin`. There is no seeded Emily Chen/member account
in an empty installation; members can register, or an administrator can add
them in the dashboard.

After first sign-in, change any password you shared during setup. The
installers already scrub the seed passwords from `.env` after
install. Never publish or share `.env`.

### After installing — first-run checklist

1. **Sign in** at `https://yourdomain.com/admin` with the administrator
   email and password you chose during installation (on a subpath
   install, prefix the path: `https://yourdomain.com/townhall/demo/admin`).
   If you installed demo data and entered a member password, you can also
   sign in as the demo member `emily.chen` at
   `https://yourdomain.com/login.html`. If you left the member password
   blank in the graphical installer, the generated one was not shown
   and cannot be recovered — reset it in Admin → Members → Change
   Password. (The command-line installers print generated passwords
   once when they finish.)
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
   video per theme in `public/videos/about-<theme>.mp4`); replace the
   sample content/images, or choose a custom YouTube/uploaded video
   or no video — a custom choice wins over the theme video.
7. **Admin → Notifications:** set or confirm the **system email** name and address — by default all TownHall email (notifications, broadcasts, password resets, test emails, and ticket/form mail and the newsletter reply unless Ticket System Settings defines its own From) is delivered from it. Leaving it blank in the graphical wizard makes the administrator email the system email; the command-line installers default a blank system email to `notifications@yourdomain.com`. Use an address on the same domain as the site, save, then **Send test email**.
8. **Overview:** check the dashboard — use the **Statistic**, **Graph Type** and
   **Timeframe** dropdowns in the graph section, and **Download XLS** /
   **Print** to export the selected statistic.
9. **Hamburger:** on desktop, the hamburger at the top of the admin
   sidebar collapses it to an icon rail (hover for labels); click again
   to expand. On phones it opens the sidebar as a slide-in menu.
10. **Help:** the public footer **Support** page is the novice feature
    guide, and Admin → **Documentation** holds the full guide; both
    include the 18 narrated, captioned video tutorials.
11. **Replace the demo data:** edit or delete the sample petitions,
    blog posts, meetings, forums and projects, or use Admin →
    General Settings → Danger Zone → **Delete All Demo Data** (type DELETE;
    deletes all content and all users except the signed-in
    administrator, keeps settings, policies, categories, roles and the
    audit log; uploaded files are not deleted).
12. **Back up:** database + `public/uploads/` + `.env` + `install.lock`
    + `.townhall-installed`. Keep all of them when you
    update — losing the marker files lets the installer run again and
    re-seeding wipes existing data.

### Manual installation

The website installer above is the recommended route. Installing by
hand — command-line installers (`install.sh` / `install.ps1`),
manual database creation, environment-file setup, production
process management and reverse proxies — is advanced/developer
material and is documented in **INSTALL.md** (the "Quick install —
command line (advanced / developer)", "Your own MySQL / MariaDB"
and "Running it for real" sections). Nothing in this guide requires
a command window.

#### Option A: the static site

The static site is plain HTML/CSS/JS with no database; all data is
stored in each visitor's browser (`localStorage`), so it is a front
end/demo, not a shared deployment. Unzip it and upload the contents
via FTP to your domain's web folder, then open
`https://yourdomain.com`. Accounts, votes, comments and settings
created there exist only in that one browser.

#### Option B: the Next.js + MySQL app (your own MySQL)

Use the graphical installer above, or follow the advanced
command-line/manual steps in **INSTALL.md**. Either way you need
your own MySQL 8 / MariaDB 10.4+ database (the installer creates it
if it is missing and your database user has permission to;
otherwise create it in your hosting panel first), the 24 migrations
applied, and — only if you want sample content — the demo-data
seed. The wizard requires an explicit demo-data yes/no (yes also
needs the wipe-confirmation checkbox), and a non-interactive
command-line run seeds only when explicitly requested
(`--demo-data yes`). The seed wipes and recreates the sample
dataset; never run it against a production database with real
member data.

### Environment variables

Configuration lives in `.env` in the project root (copied from
`.env.example`). Restart the app after changing it. Never commit `.env`
or share it — it contains your database password.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | MySQL connection string: `mysql://USER:PASSWORD@HOST:3306/DATABASE` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_MEMBER_PASSWORD` | Install/seed time | Seeded account credentials set by the installer. No defaults exist; the installers scrub the passwords from `.env` after install. |
| `PORT`, `TOWNHALL_DOMAIN` | No | App port / public domain used by the deploy snippets. |
| `APP_URL`, `SITE_URL` | No | Public site URL; the installers write `APP_URL` from your domain (used in email links). `SITE_URL` is a fallback. |
| `NODE_ENV` | Production | Set to `production` on a deployed site (hosting-panel Production mode). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | No | Optional SMTP server for outgoing email; when unset, sending falls back to the host's sendmail, then a local mail server. |
| `MAIL_FROM`, `MAIL_FROM_NAME` | No | Optional server-level system email address/name, used when no system email is saved in Admin → Notifications; if neither is set, the administrator email from installation is the fallback, so the From address is never blank. |
| `TOWNHALL_SENDMAIL_PATH` | No | Path to the host's `sendmail` binary if it is not on the default path. |
| `TOWNHALL_BASE_PATH` | Subpath installs | The subpath TownHall is mounted under, e.g. `/townhall/demo`. Blank/unset = domain root. Must match the hosting-panel Application URL path; restart after changing. |
| `TOTP_ENCRYPTION_KEY` | Production | Encrypts two-factor (authenticator) secrets at rest. The installers generate it as its own key, separate from the Zoom key; falls back to `ZOOM_CONFIG_ENCRYPTION_KEY` only if unset. Changing it means members must re-enroll two-factor. |
| `ZOOM_CONFIG_ENCRYPTION_KEY` | Before saving Zoom credentials | Encrypts the stored Zoom client secret (AES-256-GCM). Set a long random value in production. |
| `PASSWORD_RESET_DEV_TOKEN` | No — development only | Shows a labelled dev password-reset URL in development (for local testing without mail). **Never enable on a deployed site.** |
| `ZOOM_OAUTH_BASE_URL`, `ZOOM_API_BASE_URL` | No — tests only | Point Zoom calls at the mock Zoom server. Leave unset in production. |

Advanced/manual installs: see INSTALL.md for generating keys by hand.

Set `ZOOM_CONFIG_ENCRYPTION_KEY` **before** entering the Zoom client
secret in Admin → Settings. If you change the key later, the stored
secret can no longer be decrypted and must be re-entered. In
production the app fails closed: Zoom and two-factor secrets are not
stored without a configured encryption key. The installers generate
separate keys for `ZOOM_CONFIG_ENCRYPTION_KEY` and
`TOTP_ENCRYPTION_KEY`.

### Database: migrations and seeding

- **Migrations** are the 24 versioned schema changes in
  `prisma/migrations/` (`00_init` through
  `23_reset_voting_polls`).
  The newest are `17_employment_history` (Complete Profile
  employment history), `18_promo_logo_default` (default TownHall
  logo), `19_company_name_townhall` (company name TownHall) and
  `20_support_tickets` (support ticket system), `21_newsletter` (newsletter email list, settings and Mailchimp sync) and `22_newsletter_contact_name_tags` (contact name/tags) and `23_reset_voting_polls` (resets all petition votes to 0 and reactivates petitions) —
  existing databases must apply them (the installers do this; see
  INSTALL.md for the advanced command), then restart. Before
  migrating, the installers run the legacy-migration rename shim
  (`scripts/rename-legacy-migrations.mjs`), which renames any legacy
  unpadded migration records to the current zero-padded names so
  they are not re-applied; it is a no-op on a fresh database.
  Applying migrations is safe to re-run: already-applied ones are
  skipped. They run on first install and after every code update.
- Pushing the schema directly without migration history is a
  development shortcut only; prefer the installers / `migrate
  deploy` anywhere data matters (INSTALL.md, advanced).
- **Seeding** wipes and recreates the sample dataset: 10 users with
  filled profiles/profile pictures, 8 voting categories, 15
  petitions with 0 votes, 23 blog posts with featured images, 6
  meetings, 16 projects with tasks/milestones, 13 sprints, backlog items,
  releases, roadmap, comments, 6 forum categories with 48 threads and
  replies, 10 support tickets (Admin → Support → List Tickets), 12
  newsletter subscribers (Admin → Newsletter → View Email List),
  policies, role permissions and site settings. Statistics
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

On a hosting panel, the Node.js app (`server.js`, Production mode)
runs TownHall for you — after installing, restart it once in the
panel and open your domain. `NODE_ENV=production` must be set (the
panel's Production mode does this), HTTPS must be in front of the
app (hosting-panel SSL / reverse proxy), MySQL must not be exposed
to the public internet, and `PASSWORD_RESET_DEV_TOKEN` must not be
set. Standalone-server process management (systemd, reverse
proxies, manual builds) is advanced material in **INSTALL.md**
("Running it for real"). Back up the database regularly together
with the uploads folder below, and test restoring the backup.

### Uploads: making them persist

Uploaded files — profile/cover/gallery photos, blog featured images,
logos, theme backgrounds and About videos — are written under
`public/uploads/` (`about/`, `avatar/`, `blog/`, `login/`, `logo/`, `profile/`, `theme/`).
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

> **Keep these files from the old install:** `.env`,
> `public/uploads/`, `install.lock` and `.townhall-installed`. If
> the marker files are lost, the installer will offer to run again
> — and re-running it / re-seeding **wipes existing data**. Never
> delete them during an update.

1. **Back up first:** the database, `public/uploads/`, `.env`,
   `install.lock` and `.townhall-installed`.
2. Replace the code with the new version, keeping `.env`,
   `public/uploads/`, `install.lock` and `.townhall-installed`.
3. Apply any new migrations and rebuild (the command-line installer
   does this without re-seeding — see INSTALL.md, advanced), then
   restart the Node.js app in your hosting panel.
4. Spot-check the home page, login, `/admin`, and one page that
   uses the new feature.

Notes:

- New features add migrations (24 so far, `00_init` through
  `20_support_tickets`); the code expects the matching
  schema, so skipping the migration step after an update causes
  page/API errors.
- One existing migration, `10_reset_petition_votes`, intentionally
  deletes existing petition votes and reactivates petitions. Read
  new migration names before applying them to a live database.
- Never edit a migration that has already been applied.
- To roll back, restore the database backup and uploads, and put
  back the previous code version. There is no automatic
  down-migration.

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
- Email delivery (password reset, notifications, broadcasts) **is**
  wired: HTML logo emails via SMTP env settings, else sendmail,
  else a local mail server. Confirm the same-domain system email in Admin → Notifications and send a test email — by default all email is delivered from the system email, with the administrator email as fallback when it is blank. Two-factor (TOTP) verification at sign-in
  **is** wired: enrolled members/admins are challenged for their
  authenticator code, and one-time backup recovery codes are
  accepted once and consumed.

## 3. Getting started

<figure class="tutorial-video" data-guide-section="3" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-03-getting-started.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 3, Getting Started">
<source src="../public/videos/guide-03-getting-started.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-03-getting-started.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-03-getting-started.mp4?v=20261226b">Download the Section 3 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 3: Getting Started (1:04). Captions are burned in and available as a caption track. <a href="../public/videos/guide-03-getting-started.txt">Read the transcript</a>.</figcaption>
</figure>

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
  whether an account exists. The reset link is emailed from the system email set in Admin > Notifications > System Email (use an address on the same domain as this site; send a test email there first). If no system email is saved, the administrator email fallback is used, so the From address is never blank.
- **Static site:** the reset is simulated with an on-screen code.
- **Demo/static:** an admin-issued/on-screen reset code is used, because those browser-local copies have no mail server. The installed app emails the reset link (above).

## 4. Your profile and Complete Profile

<figure class="tutorial-video" data-guide-section="4" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-04-profile-complete-profile.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 4, Your Profile and Complete Profile">
<source src="../public/videos/guide-04-profile-complete-profile.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-04-profile-complete-profile.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-04-profile-complete-profile.mp4?v=20261226b">Download the Section 4 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 4: Your Profile and Complete Profile (1:01). Captions are burned in and available as a caption track. <a href="../public/videos/guide-04-profile-complete-profile.txt">Read the transcript</a>.</figcaption>
</figure>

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
2. **Select Profile URL** — a slug with a live preview of your
   profile address on this site (`/<slug>`). Saving it makes that
   address open your member profile; your username address
   (`/<username>`) opens it too. Reserved words and taken slugs
   are rejected.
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
8. **Add Skill** — a skill with its level and optional years of
   experience, plus optional more skills separated by commas; the
   same form as **+ Add Skill** in the Experience section, and your
   current skills can be removed here too. Skills fill the list in
   the Experience section (a "No skills added yet" placeholder shows
   until then). Each skill on a profile links to **Find an Expert**,
   the profile/expert search page filtered to that skill, where you
   can also search by skill or member name. On a blog post or
   petition, the author's verified subject-expert shield and
   (Subject Expert) link show only when one of the author's skill
   words matches the post/petition title or content; with no match
   they are removed.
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
12. **Add Employment History** — company/organisation, job title,
    location, start and end dates (or tick "I currently work here"), and
    responsibilities (one per line). Employment History starts empty
    ("No employment history added yet.") and each saved position appears
    in the Experience tab; repeat the step to add more positions. The
    **Download Resume** button only appears once you have work history.

Until you upload your own, your profile shows a **generic TownHall
cover image** and a **faded default profile photo** — in both the
Default and Civil & Local Government themes, on the profile, voting
history and experience pages. An uploaded cover photo or profile
photo always replaces the default at full strength, and the defaults
do not count as uploads: the Upload Profile Photo and Upload Cover
Photo steps stay open until you save your own images.
Once you save a cover photo it is the cover shown right away
whenever your profile pages load — there is no generic cover first
and no switch or flash while the page loads.

Changing Complete Profile information also updates the text underneath
your name (username, occupation headline and profile URL). The About
excerpt and "Expert in:" list are deliberately **not** shown there.

Supported image formats are JPG, PNG, GIF, WebP and AVIF (5 MB limit in
the app). Unsupported files (for example HEIC in the static/app builds)
produce a clear in-modal error and the modal stays open. In the demo,
photos of any format are accepted and resized/converted on save.

## 5. Petitions and voting

<figure class="tutorial-video" data-guide-section="5" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-05-petitions-voting.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 5, Petitions and Voting">
<source src="../public/videos/guide-05-petitions-voting.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-05-petitions-voting.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-05-petitions-voting.mp4?v=20261226b">Download the Section 5 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 5: Petitions and Voting (1:04). Captions are burned in and available as a caption track. <a href="../public/videos/guide-05-petitions-voting.txt">Read the transcript</a>.</figcaption>
</figure>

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

<figure class="tutorial-video" data-guide-section="6" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-06-blog-comments.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 6, Blog and Comments">
<source src="../public/videos/guide-06-blog-comments.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-06-blog-comments.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-06-blog-comments.mp4?v=20261226b">Download the Section 6 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 6: Blog and Comments (1:09). Captions are burned in and available as a caption track. <a href="../public/videos/guide-06-blog-comments.txt">Read the transcript</a>.</figcaption>
</figure>

- The **TownHall Blog** listing shows **5 posts at a time** by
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
  slider, listing, post page and sidebar tabs. On the Blog page, the
  featured slider uses small circle indicators under the slider;
  clicking a circle jumps to that post. No text overlays the
  featured image: the post title sits under the image, with the
  author and publish date directly underneath the title.
- A blog post page shows the featured image, the post body, a
  **Blog Post Author** section above the comments, and the comment
  list. The author's picture, About text and social icons come from
  that author's user record (editable in Admin → Members and in
  Account Settings), so they stay correct everywhere the author
  appears. When one of the author's profile skills matches a word
  in the post title or content, a shield and **Subject Expert** link
  to the author's profile are shown; with no matching skill, neither
  is shown. The same applies on petition pages.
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
[The blog editor (TinyMCE)](#17-the-blog-editor-tinymce).

## 7. Meetings and Zoom

<figure class="tutorial-video" data-guide-section="7" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-07-meetings-zoom.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 7, Meetings and Zoom">
<source src="../public/videos/guide-07-meetings-zoom.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-07-meetings-zoom.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-07-meetings-zoom.mp4?v=20261226b">Download the Section 7 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 7: Meetings and Zoom (1:07). Captions are burned in and available as a caption track. <a href="../public/videos/guide-07-meetings-zoom.txt">Read the transcript</a>.</figcaption>
</figure>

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

<figure class="tutorial-video" data-guide-section="8" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-08-forums.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 8, Forums">
<source src="../public/videos/guide-08-forums.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-08-forums.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-08-forums.mp4?v=20261226b">Download the Section 8 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 8: Forums (1:05). Captions are burned in and available as a caption track. <a href="../public/videos/guide-08-forums.txt">Read the transcript</a>.</figcaption>
</figure>

The Forums page lists categories in two sections (TownHall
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

Writing a new thread requires sign-in. The **Add Thread** modal's body
uses the same self-hosted TinyMCE rich-text editor as the blog editor
(see [The blog editor (TinyMCE)](#17-the-blog-editor-tinymce)) —
formatting, links, lists, tables, images and more, with the same
toolbar, sanitising on save (scripts, event handlers and unsafe links
are stripped) and a plain-text fallback if the editor fails to load.
The formatting is shown on the thread page. **Add a New Category** is
available only to members with the moderate permission, plus admins;
other members do not see it and the API rejects the request.

Administrators manage the forums in **Admin → Forums**: categories
and threads can be created, edited, pinned, locked and hidden, and
replies moderated; changes reflect on the public forums immediately.
The **New thread** / Edit thread body there uses the same self-hosted
TinyMCE rich-text editor, toolbar and sanitising on save as the public
**Add Thread** modal and the blog editor, with the same plain-text
fallback if the editor fails to load. Forum abuse reports also appear
in the Moderation queue.

## 9. Projects, roadmap and releases

<figure class="tutorial-video" data-guide-section="9" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-09-projects-roadmap-releases.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 9, Projects, Roadmap and Releases">
<source src="../public/videos/guide-09-projects-roadmap-releases.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-09-projects-roadmap-releases.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-09-projects-roadmap-releases.mp4?v=20261226b">Download the Section 9 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 9: Projects, Roadmap and Releases (1:06). Captions are burned in and available as a caption track. <a href="../public/videos/guide-09-projects-roadmap-releases.txt">Read the transcript</a>.</figcaption>
</figure>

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

<figure class="tutorial-video" data-guide-section="10" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-10-notifications.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 10, Notifications">
<source src="../public/videos/guide-10-notifications.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-10-notifications.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-10-notifications.mp4?v=20261226b">Download the Section 10 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 10: Notifications (0:57). Captions are burned in and available as a caption track. <a href="../public/videos/guide-10-notifications.txt">Read the transcript</a>.</figcaption>
</figure>

Signed-in members have a notifications page listing petition, comment,
meeting and system notifications. Notification preferences in Account
Settings control which kinds you receive. Administrators can edit
notification templates and send broadcasts from the dashboard; the admin
topbar bell shows recent admin actions. Notifications also go by email where the template channel includes
Email, sent as HTML (settings logo at the top, centred) from the From
address in Admin > Notifications.

## 11. Account settings

<figure class="tutorial-video" data-guide-section="11" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-11-account-settings.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 11, Account Settings">
<source src="../public/videos/guide-11-account-settings.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-11-account-settings.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-11-account-settings.mp4?v=20261226b">Download the Section 11 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 11: Account Settings (1:03). Captions are burned in and available as a caption track. <a href="../public/videos/guide-11-account-settings.txt">Read the transcript</a>.</figcaption>
</figure>

This section explains every user account setting. Account settings have
six pages, shown in a sidebar on each: **Account Settings**,
**Vote History**, **Notifications**, **Security**, **Privacy** and
**Account Deactivation**. Reach them from your name menu in the header
(Account Settings, My Tickets, Notifications, Vote History, Log Out).
You must be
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
  address shown beside the field is your profile address on this
  site: `/<username>` opens your member profile, as does the
  separate profile-URL slug (`/<slug>`) set in Complete Profile.)

**Member Experience**

- **About:** a short summary of your background, shown on your profile
  when Display Biography is on (Privacy page).
- **Website URL, GitHub URL, Facebook URL, X URL, LinkedIn URL,
  Reddit URL:** all optional; if filled they must start with
  `http://` or `https://`. They appear as links/icons on your profile
  and stay hidden while blank. Note the Privacy page's Display Website
  switch gates **all** of these links, not just the website.
- **Skills:** type a skill and press Enter or comma to add it as a
  pill; × removes it; duplicates are ignored. This is the same
  skills list as profile **Add Skill** and the Experience section —
  saving here updates your profile everywhere.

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
Notifications appear in-app, and types whose admin template channel
includes Email are also emailed (HTML, logo header) from the system email in Admin → Notifications (the administrator email is the fallback when no system email is saved).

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
  password plus a current code; the "Two-factor authentication
  turned off" confirmation notification appears centred at the top
  of the screen. If an operator turns on "Two-Factor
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
  Honest limit: no recovery message is sent by email/SMS for this
  setting (notification and password-reset email are wired
  separately), so keep the backup codes themselves somewhere safe.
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
title, skills, gallery, cover photo, About video and profile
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

<figure class="tutorial-video" data-guide-section="12" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-12-roles-permissions.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 12, Roles and Permissions">
<source src="../public/videos/guide-12-roles-permissions.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-12-roles-permissions.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-12-roles-permissions.mp4?v=20261226b">Download the Section 12 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 12: Roles and Permissions (1:02). Captions are burned in and available as a caption track. <a href="../public/videos/guide-12-roles-permissions.txt">Read the transcript</a>.</figcaption>
</figure>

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

<figure class="tutorial-video" data-guide-section="13" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-13-admin-dashboard.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 13, The Admin Dashboard">
<source src="../public/videos/guide-13-admin-dashboard.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-13-admin-dashboard.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-13-admin-dashboard.mp4?v=20261226b">Download the Section 13 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 13: The Admin Dashboard (1:08). Captions are burned in and available as a caption track. <a href="../public/videos/guide-13-admin-dashboard.txt">Read the transcript</a>.</figcaption>
</figure>

This section explains every admin panel section and option. The
**Template** pages (Logo, Theme, Styles, Navigation, Header &
Footer, Login / Register) have their own section next; everything
else is here.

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
Meetings); **Content** (Blog Posts, About Us, Policy Pages, Notifications);
**Community** (Members, Roles & Permissions, Comments, Moderation,
Forums); **Projects** (Projects, PMS: Sprints & Releases, Reports &
Analytics); **Template** (Logo, Theme, Styles, Navigation, Header &
Footer, Login / Register — scroll down, it sits below Projects); **System** (Security &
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
**Log out**. On desktop, the hamburger to the right of the logo at the top of the sidebar collapses the sidebar to icons only (hover an icon to see its label in a tooltip; click the hamburger again to expand it — your choice is remembered). On phones the topbar hamburger opens the sidebar as a slide-in menu. Throughout the panel:

- **"?" icons** beside headings, fields and columns explain what the
  option does and its limits (hover, focus or tap; Escape dismisses).
- **Stat cards** at the top of most pages summarise counts; in the app
  they are filled from the database on load.
- **Search boxes and status filters** narrow list tables; lists are
  paginated five rows per page with Previous/numbered/Next controls.
- **Modals** (add/edit forms) have Close (×) and Cancel; destructive
  actions ask for confirmation first. A toast confirms each save.

### Overview

The landing dashboard. Twelve stat cards: Total Members, Active
Petitions, Votes Cast, Open Projects, Blog Posts, Upcoming Meetings,
Comments in Review (links to the moderation queue), Notifications
Sent, Deactivation Requests (links to Security), and Newsletter Subscribers (links to View Email List; currently subscribed, with total list size and unsubscribed count underneath), Open Tickets (links to List Tickets filtered to open tickets; counts tickets whose status is not Resolved or Closed), and Tickets Awaiting Response (links to List Tickets filtered the same way; counts open tickets where the last public reply is from the Member, or with no staff public reply yet — internal notes do not count as a response; both update live). Below: a
graph with a
**Statistic** dropdown above its title listing all twelve stat cards
above (with the current card total in brackets; Votes Cast is
selected first) and a **Timeframe** dropdown (Hour, Day, Week,
Month — the default — Last 6 Months, or Past Year), plus a breakdown
doughnut for the selected statistic. The **Graph Type** dropdown in the graph section switches the main graph between Line Graph (the default), Bar Graph, Area Graph, Pie Graph and Doughnut Graph; every type shows the same per-period counts for the selected statistic and timeframe (pie and doughnut slices are the periods with records, so they add up to the same in-timeframe total), and your choice is remembered in your browser. Every statistic graphs
per-period counts: each period shows how many records are dated
inside it — for Total Members, how many members joined in that
month — so the period values add up to the count inside the
selected timeframe. Records dated before or after the timeframe,
or with no date shown, are not plotted in any period; the graph
subtitle reconciles them (in-timeframe + before + after + no date
shown = the stat-card total), and when nothing falls inside the
timeframe the graph says so plainly. Upcoming Meetings instead
counts meetings scheduled in each future span. The doughnut always
breaks down the whole current stat card, so it sums to the card
total. For Open Tickets and Tickets Awaiting Response the graph
counts those tickets by the date each ticket was created in each
period, the doughnut breaks them down by status, and the subtitle,
XLS export, and Print view state the definition above.
**Download XLS** and **Print** export the selected statistic
and timeframe with the same per-period meaning and reconciliation.
Then a Recent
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
TownHall Blog listing shows per page (default 5, paginated);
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
  [The blog editor](#17-the-blog-editor-tinymce)), and a **Featured**
  toggle (featuring a draft has no public effect until published).

"Scheduled" does not publish automatically at the date — an admin must
click Publish.

### About Us

**Content → About Us** (info icon) customizes the whole public About
Us page. Everything is stored on the server and shown to every
visitor; **Save About Page** applies your edits, **View About Page**
opens the public page to check them, and **Reset Whole Page to
Default** removes all customization (including uploads) and restores
the shipped page.

- **Page Title & Sharing:** browser/search title, meta description,
  and an uploaded share image (Open Graph/Twitter, recommended
  1200 × 630).
- **Hero Banner** and **Breadcrumb:** heading and subheading, each
  with a **Show section** switch. The breadcrumb's last label follows
  the hero heading.
- **Intro & Video:** heading and subheading, plus the video —
  **YouTube URL** (any watch/youtu.be/Shorts/embed link, shown in the
  privacy-enhanced player), an **uploaded video file** (MP4, WebM or
  MOV up to 50 MB; uploading switches the source to the file), or
  **No video** — and the player's accessible title.
- **Press Logo Slider:** the five logos scrolling in a seamless
  marquee (it pauses when a visitor hovers over it), each shown in
  the same size box. Replace any logo with your own upload
  (transparent PNG or SVG, about 720 × 224, up to
  5 MB) and alt text, or **Reset logo to default**; replacements save
  immediately and persist on the server.
- **Content sections** (Cooperative Web Hosting, Innovative
  Features, Member Voting, Complete Transparency, Monthly Member
  Meetings, Server Redundancy): heading (light part + bold part),
  body text (blank line = new paragraph), bullet points / feature
  items, and an uploaded section image with alt text — each with a
  **Show section** switch.
- **Closing Panel & Button:** heading, body, and the button's label,
  link (a page on this site, a full https:// address, mailto:, or an
  anchor) and **Show button** switch.

Image and video uploads apply as soon as you upload them (unsaved
edits are saved first); **Reset image** returns one image to its
shipped default, and **Reset section** restores one section in the
form (press Save to apply). Saved About content shows exactly as
entered in both themes; text and images left at the shipped default
keep each theme's own wording and imagery. The header/footer "About
Us" link label itself is managed under Template → Navigation /
Header & Footer.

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

**System Email:** set the system email name and address at the top of Admin > Notifications. **By default, all TownHall email is delivered from this system email address** — notifications, broadcasts, password resets and test emails always, and ticket/form emails and the newsletter reply too, unless Ticket System Settings defines its own From address (a valid address there overrides the system email for ticket/form mail and the newsletter reply only; blank or invalid there falls back to the system email). **Use an email address on the same domain as this site** (for example notifications@yourdomain.com) — email from a different domain is likely to be rejected or marked as spam (SPF/DKIM/DMARC). Save, then **Send test email**. Notification, broadcast, password-reset and test emails are HTML with the logo from Template > Logo at the top, centred; broadcasts with the Email channel ticked email the chosen audience (members who disabled notifications are skipped), templates whose channel includes Email also email the member, and password-reset and test emails always use the system email. Sending uses SMTP settings from the server environment when set (`SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`), otherwise the host's sendmail (`TOWNHALL_SENDMAIL_PATH`), otherwise a local mail server. **If the system email is blank, mail falls back to the server `MAIL_FROM`, then the administrator email from installation — the From address is never blank or invalid.** If you left the system email blank in the graphical installer, the administrator email became the system email, so set an own-domain address here; the command-line installers default a blank system email to `notifications@yourdomain.com`.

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
  "Forum report: …"), Author, Status, Actions:
  **Approve**, **Remove**, and **Warn** (records a warning to the
  author and returns the comment to pending for a final decision).

If the **Comment Moderation** toggle is on in
[Settings](#settings), every new comment starts as Pending here until
approved; with it off, comments appear immediately and only reach
this queue when flagged or reported. Decisions update in place
without refreshing, and every approve/remove/warn decision is written
to the [Audit Log](#security-audit).

### Forums

Manage the public forums: categories and threads can be created and
edited (the thread **Body** is the same full TinyMCE rich-text editor
as the public Add Thread modal and the blog editor, sanitised on
save), threads pinned, locked or hidden, and replies moderated.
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
Sprint. Sprints, Backlogs, and Releases are separate sections under
Projects: a sprint can only be created in the Sprints section, a
backlog item only in the Backlogs section, and a release only in the
Releases section.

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

## 14. Support tickets (SUPPORT: Create Ticket, List Tickets, Ticket System Settings)

<figure class="tutorial-video" data-guide-section="14" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-14-support-tickets.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 14, Support Tickets">
<source src="../public/videos/guide-14-support-tickets.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-14-support-tickets.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-14-support-tickets.mp4?v=20261226b">Download the Section 14 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 14: Support Tickets (1:09). Captions are burned in and available as a caption track. <a href="../public/videos/guide-14-support-tickets.txt">Read the transcript</a>.</figcaption>
</figure>

The admin sidebar **SUPPORT** section (between Projects and Template)
runs the built-in support ticket system. Access is the **Manage
tickets** permission in Roles & Permissions (Admin, Board and
Moderator by default; Members never).

- **Create Ticket** — open a ticket for someone: member name,
  email and phone, subject, department, category, priority, status,
  assignee, description and an optional internal note (staff only,
  never emailed). The member and the admin notification email
  both receive the ticket details by email.
- **List Tickets** — live search above the table (reference,
  subject, member, email, message; Clear resets it) combined
  with filters (status, priority, department, source, assignee)
  and sorting, counts at the top, and pagination below the table
  (5/10/20/50 per page, 10 by default, remembered; Previous/Next
  and page numbers). Searching or filtering returns to page 1.
  Each row's Assignee cell has an **Assign** button (or **Change
  Assignment** when someone is already assigned): pick an admin,
  board member or moderator — or **Unassigned** — and **Save
  Assignment**; the list and the open ticket update straight away
  and the new assignee is emailed at their own account address
  (the **Admin — Ticket Assigned to You** template in Ticket
  System Settings; unassigning sends no email). Open a ticket to
  read the original form submission, use the prominent amber
  **Internal Notes**
  panel (staff only — existing notes show in that panel; click
  **Add Internal Ticket Note** to reveal the note textarea, then
  **Add Internal Note** to save it or **Cancel** to hide it again;
  notes are never emailed to the member), post a separate **public reply** (emailed to the
  member), close/reopen
  or delete it. Tickets past their first-response or resolution
  target show an **Overdue** badge. The list refreshes itself every
  30 seconds without disturbing a reply you are typing.
- **Ticket System Settings** — everything that drives the system:
  - **Admin Notification Email** — where new-ticket and
    member-reply emails go. Until you save one, the earliest
    admin account's email is used and the page says so.
  - **Email From Address / Name** — what address ticket and form
    emails go out *from*. Leave blank to use the shared From in
    Admin → Notifications; an address saved here overrides it for
    ticket mail only. Use an address on your own domain, or SPF,
    DKIM and DMARC may cause rejection/spam filing. **Send Test
    Email** saves the page and sends a sample to the admin address.
  - **Email Logo** — use the default logo (Admin → Template → Logo,
    else the shipped TownHall logo) or upload a custom logo used
    only in ticket emails, centred at the top. PNG/JPG/WebP/GIF/SVG
    up to 2 MB, about 440 × 120 pixels recommended; PNG or JPG work
    best because many email programs block SVG. Removing the custom
    logo returns to the default.
  - **Email Signature** — rich-text signature appended to every
    ticket/form email, formatted and plain-text alike. Variables
    such as `{site_name}` work in it; leave empty for none.
  - **Email Templates** — form the content of each type of email:
    Admin New Ticket/Form Notification, Member Auto-Reply/
    Confirmation, Staff Reply/Update to Member, Status Change,
    Admin Member-Reply Notification, and Admin Ticket Assigned
    to You (sent to the admin a ticket is assigned to). Each has its own
    on/off switch, subject and rich-text body (a reduced,
    email-focused toolbar), a **Preview** with sample data
    (including the plain-text version sent alongside), and
    **Reset This Template**; **Reset All Email Templates** resets
    them all. Variables: `{ticket_reference}`, `{requester_name}`,
    `{requester_email}`, `{subject}`, `{form_name}`, `{form_data}`,
    `{status}`, `{priority}`, `{ticket_url}`, `{site_name}` (plus
    `{department}`, `{category}`, `{message}`, `{previous_status}`,
    `{assignee}`, `{assigned_by}`).
    Submitted form values are always escaped, so a form entry can
    never inject markup into an email. Unsaved template/signature
    edits are kept as a draft in your browser and restored if you
    leave and come back; saving clears the draft.
  - Departments, default department/priority/status, reference
    prefix (for example `TH-0001`), first-response and resolution
    SLA targets, the **Ticket System Enabled**, **Client Form Integration**,
    **Email the member**, **Email the admin address**,
    **Email on Reply** and **Email on Status Change** switches —
    **all on by default** on a fresh install and after Reset
    to Defaults — and whether visitors who are not signed in may
    use the website support form. Ticket System Enabled off
    refuses every new ticket (existing tickets stay readable);
    Client Form Integration off stops client-side website forms
    creating tickets or ticket emails while the forms still do
    their own job and Admin → Create Ticket still works; the four
    email switches are the same switches as each matching email
    template's on/off switch, so the two always agree.
  - **Reset to Defaults** restores every ticket setting, including
    templates, signature and logo choice.

**My Tickets (client side).** Signed-in members open **My Tickets**
from their name menu in the top bar (also in the phone menu). It lists
only that member's own tickets — tickets linked to their account or
submitted with their account email — with counts, search, a status
filter, sorting and pagination (5/10/20/50 per page). Clicking a
ticket title opens the ticket page: status, priority, department,
category, member and assignee details, dates, and the conversation
(the member's messages and staff public replies, each with the
author's profile picture left of their name and an **Employee** label
under staff names; internal notes are staff-only and never shown).
The member can reply (the reply is added to the ticket, reopens a
waiting/resolved/closed ticket, and emails the admin address with
the Admin Member-Reply template), **Close Ticket**, **Reopen Ticket**
a resolved/closed ticket, and **Create New Ticket** from the list
(confirmation to the member and notification to the admin address,
per Ticket System Settings). Nobody else can open, reply to, close
or reopen another member's ticket.

**Website forms.** The Support page (and Documentation page)
**Contact Support** form opens a ticket and emails the confirmation
(with reference number and a copy of the form data) to the person
who submitted it and the full form data to the admin notification
email; replying to either email replies to the other party. The
**Reply to a Ticket** form on the same pages adds a reply to an
existing ticket (reference number + the email address used) and
emails the team. **Report Abuse** and account
deactivation/deletion requests also create tickets in addition to
their existing moderation/deactivation records. Sign-in,
registration, password, profile, voting, petition, forum and other
transactional forms work as before and do not create tickets.
Public submissions are rate-limited and protected by a hidden
honeypot field. A ticket is always saved even if email cannot be
sent; the failure is shown on screen and logged, so set a From
address (here or in Notifications) before relying on email.

Updating an existing installation: apply migration
`20_support_tickets` (`npx prisma migrate deploy`, or re-run the
installer) and restart — no re-seed is needed; the 10 demo
tickets only come with the demo-data seed.

## 15. Newsletter (NEWSLETTER: View Email List, Newsletter Settings)

<figure class="tutorial-video" data-guide-section="15" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-15-newsletter.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 15, Newsletter and Mailchimp">
<source src="../public/videos/guide-15-newsletter.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-15-newsletter.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-15-newsletter.mp4?v=20261226b">Download the Section 15 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 15: Newsletter and Mailchimp (1:04). Captions are burned in and available as a caption track. <a href="../public/videos/guide-15-newsletter.txt">Read the transcript</a>.</figcaption>
</figure>

The admin sidebar **NEWSLETTER** section (between Support and
Template) runs the website newsletter. Access is the **Manage
newsletter** permission in Roles & Permissions (Admin and Board by
default; Moderators and Members do not get the email list unless an
admin grants it). The **Subscribe to Our Newsletter** form sits in
the footer of the client pages.

- **View Email List** — every email entered in the footer form,
  with counts (total / subscribed / unsubscribed / showing), live
  search, a status filter, and pagination (5/10/20/50/100 per page,
  remembered). Each row shows the status, source page, its support
  ticket, its Mailchimp sync state, and when it subscribed; rows
  can be deleted. **Export CSV** downloads the filtered list
  (spreadsheet-formula-safe), **Print List** opens the print
  dialog with the full email list — every subscriber, not just
  the current page and regardless of the current search or
  status filter — in a clean print-friendly table (name, email,
  date subscribed, source and status, with the title, print date
  and subscriber count at the top; the admin navigation,
  buttons, search and pagination do not print), and **Export to
  Mailchimp** (below) syncs the filtered list to
  Mailchimp when connected — otherwise it is disabled with a note
  explaining how to connect. The list refreshes itself every
  30 seconds.
- **Add Email Contact** — the blue button at the top right of View
  Email List adds someone by hand: name (optional), email
  (required), status (Subscribed/Unsubscribed), source (prefilled
  "Added by admin") and optional comma-separated tags. The contact
  appears in the list, counts, Overview card/graph, CSV and Print
  exports (including name and tags) and Mailchimp export straight
  away; a Subscribed contact also syncs to Mailchimp with their
  tags merged into the global tags. An address already on the list
  is refused with a message — no duplicate is created and an
  unsubscribed address is never reactivated silently (delete that
  row first if they asked to rejoin, then add them again). Unlike
  footer signups, hand-added contacts get **no reply email and no
  support ticket by default**; tick **Send the newsletter reply
  email** and/or **Create a support ticket** in the form if you
  want those (the reply only goes to Subscribed contacts and
  follows the Newsletter Settings on/off switch).
- **Newsletter Settings** — the reply email sent when someone fills
  out the newsletter form: on/off switches for signups and for the
  reply, an editable subject and rich-text body (reduced,
  email-focused toolbar; prefilled with a welcome message),
  **Preview** with sample data (including the plain-text version),
  **Reset Reply Email**, and **Send Test Email**. Variables:
  `{email}`, `{name}`, `{site_name}`, `{unsubscribe_url}`. If you remove
  `{unsubscribe_url}`, an unsubscribe link is added automatically.
  Unsaved edits are kept as a browser draft. The From address, email
  logo and signature follow Ticket System Settings (override) then
  Admin → Notifications / Template → Logo — the page shows what will
  actually be used. **Reset to Defaults** restores the toggles and
  reply wording; it keeps your Mailchimp connection.
- **How a signup flows.** The email is stored first, then a support
  ticket is opened (source "Newsletter signup", visible in List
  Tickets) and the admin notification email from Ticket System
  Settings is sent the form data, and the subscriber is emailed the
  Newsletter Settings reply with their personal unsubscribe link
  (only its hash is stored; the link asks for one confirming click,
  so mail scanners cannot unsubscribe anyone). Signing up again with
  an already-subscribed address creates no duplicate row, ticket or
  email; an unsubscribed address that signs up again is
  re-subscribed. Signups are rate-limited and honeypot-protected,
  and the signup is always saved even if email or Mailchimp fails —
  the failure is shown/logged and recorded on the row.

**Mailchimp (optional).** In Newsletter Settings, follow the
step-by-step instructions on the page: copy your **Audience ID**
(Mailchimp Audience → Settings → Audience name and defaults),
create an **API key** (profile → Account & billing → Extras → API
keys) and paste it in, optionally set **Tags** and **Double
Opt-In** (Mailchimp emails a confirmation link; the member is
"pending" until clicked — your TownHall reply is sent either way),
switch on **Sync Signups to Mailchimp**, save, then **Test
Connection** and **Sync Existing Subscribers**. The server prefix
(for example `us21`) is taken from the end of your API key; the
override field is only for unusual accounts. The API key is stored
encrypted (AES-256-GCM, using `MAILCHIMP_CONFIG_ENCRYPTION_KEY` or
the installer's existing Zoom/TOTP encryption key) and is **never
shown again** — the page only shows that a key is saved; paste a
new one to replace it or use **Remove API Key**. Sync uses
Mailchimp's official member upsert: new signups are subscribed (or
pending with double opt-in), **Export to Mailchimp** / **Sync
Existing Subscribers** send everyone currently subscribed in
batches with progress and a result summary, duplicates are updated
in place, unsubscribed addresses are not exported and people who
unsubscribed inside Mailchimp are not re-subscribed by a sync, and
unsubscribing here unsubscribes in Mailchimp too. Mailchimp errors
are recorded per subscriber and in the settings status — they never
lose the local signup, ticket or reply.

Updating an existing installation: apply migrations
`21_newsletter` and `22_newsletter_contact_name_tags` (contact
name/tags for Add Email Contact) with `npx prisma migrate deploy`
(or re-run the installer) and restart — no re-seed is needed;
demo subscribers only come with the demo-data seed.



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
- **Audit Log:** search by actor or action (searched on the server,
  so older entries are found too), filter by category (Sign-in,
  Security, Petitions, Moderation, Members, Settings), with Time,
  Actor, Action and Target columns. Every admin change writes an
  entry here. The topbar bell opens a dropdown of the most recent
  admin actions, with a **View all in Security & Audit** link to this
  log.

### Settings

Each block saves with its own **Save Changes** button, except Styles
and Zoom, which save separately (Styles is covered in the next
section).

- **Site Settings:** Site Name, **Blog Posts Per Page** (how many
  posts the public blog listing shows per page, 1–50, default 5),
  Tagline, **GitHub URL** (controls the **GitHub** link in the
  public top bar in both themes: leave it blank — the default — to
  hide that link, or enter a full `https://` address and the top
  bar shows the GitHub link pointing at exactly that URL; GitHub
  links inside page content and on member profiles are separate),
  and the **Maintenance Mode** toggle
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
- **Danger Zone — Delete All Demo Data:** permanently deletes
  **all** content — petitions, votes, blog posts, comments,
  meetings, forum threads/replies, projects, sprints, backlog,
  roadmap and notifications — and **all users except the signed-in
  administrator**, after you type **DELETE** to confirm. ADMIN role
  only. Site settings, policy pages, voting/forum categories, role
  permissions and the audit log are kept; uploaded files are not
  deleted. Back up first: this
  cannot be undone from the dashboard. In the static site it clears
  every TownHall record saved in that browser (sample content built
  into the template files remains).

## 16. Template: Logo, Theme, Styles, Navigation, Header & Footer

<figure class="tutorial-video" data-guide-section="16" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-16-template-marketplace.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 16, Template, Marketplace Templates and Plugins">
<source src="../public/videos/guide-16-template-marketplace.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-16-template-marketplace.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-16-template-marketplace.mp4?v=20261226b">Download the Section 16 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 16: Template, Marketplace Templates and Plugins (1:08). Captions are burned in and available as a caption track. <a href="../public/videos/guide-16-template-marketplace.txt">Read the transcript</a>.</figcaption>
</figure>

The **TEMPLATE** section sits in the admin sidebar under PROJECTS
(scroll down — it is below the fold). Each link has an icon to the left
of its title. In the app these choices are stored in the database and
apply to every visitor; in the static site they are browser-local. The
pages compose: logos from Logo, the site theme, Login / Register
image and backgrounds from Theme, colours/font from Styles, links
from Navigation, and layout plus the copyright name from Header &
Footer.

### Logo

The first link under TEMPLATE, with its own page. Changes apply
immediately.

- **Primary Logo:** upload/change the logo shown in the public site header,
  with a preview, or remove it to restore the default TownHall logo
  (from townhall.software, used in both themes; the admin panel logo
  always stays that logo).
- **Footer Logo:** a separate footer logo with its own upload/remove.
  If unset, the footer falls back to the primary logo, then to the
  default. App uploads accept JPG/PNG/GIF/WebP/AVIF/SVG up to 5 MB;
  static uploads are smaller and stay in that browser.

### Styles

In the app, Styles is a section of the Settings page (the sidebar link
jumps to it); in the static site it is its own page. Styles holds
**only** Colour Scheme and Site Font — site logos live on the Logo
page above, and the admin panel logo is permanent. Changes apply
immediately.

- **Colour Scheme:** presets — TownHall Blue (default), Emerald,
  Royal Purple, Crimson, Forest, Slate & Orange, and Civil & Local
  Government. Each theme has its own default colour scheme (shown
  with swatches and hex on its Theme selector card): Current /
  Default uses **TownHall Blue** (Primary **#2e7cc0**, Accent
  **#f59e0b**) and Civil & Local Government uses **Civil & Local
  Government** (Primary **#1b5e43**, Accent **#b9975b**), and the
  scheme highlighted here is the one the public site is using.
  Clicking a preset applies and saves it across the public site in
  the current theme (an explicit choice overrides that theme's
  default scheme; the admin panel always keeps its original blue),
  and it stays in use until you switch theme, which applies the
  new theme's default scheme instead (your logo and site font are
  kept). For custom colours, use the primary/accent
  colour pickers or type 6-digit hex values, then **Apply Custom
  Colours**; lighter/darker shades are derived automatically.
- **Site Font:** a grid of preview cards, each rendered in its own
  typeface — Poppins (default), Inter, Roboto, Open Sans, Lato,
  Montserrat, Raleway, Nunito, Work Sans, DM Sans, Source Sans 3,
  Playfair Display, Merriweather and Lora. Clicking applies the font
  across the public site immediately (the admin panel keeps its
  original blue look). Non-default fonts
  load from Google Fonts, so they need internet to display; fallback
  stacks are in place.
- **Reset to Default:** restores the default logos (on the Logo page),
  TownHall Blue colours and the Poppins font together.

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
- **Copyright Name:** an input pre-filled with **TownHall**
  (maximum 80 characters), with a live **Preview** of the footer
  line. **Save Copyright Name** replaces only the name in the footer
  copyright line ("Copyright © 2026 <name>") on every public page,
  including the signed-out login/legal footers; page content and
  logos are unchanged. A saved copyright name is used in both
  themes (Default and Civil & Local Government); until you save one,
  the footer shows **TownHall** in the Default theme and
  **City of Riverton** in the Civil theme.
- **Reset to Default:** restores all three layouts and the copyright
  name (TownHall / City of Riverton).

The standalone login page keeps its own header/footer; its logo still
comes from Logo, its colours from Styles, and its links from Navigation.

### Theme

The Theme page holds the site theme selector, the Login / Register
image, and the background panels below. The sidebar **Login /
Register** link jumps straight to that section of this page.

**Site Theme (Vertical)** — nine thumbnail cards, all the same size; click one to select
and save it for every visitor, and the selected card is badged
**✓ Selected** with a status line underneath:

- **Current / Default** — the original TownHall site, unchanged.
  Its card shows its default colour scheme: **TownHall Blue**,
  Primary **#2e7cc0** · Accent **#f59e0b**.
- **Civil & Local Government** — rebrands the whole public site as
  the fictional **City of Riverton**: page titles and sharing
  (Open Graph/Twitter) descriptions, petitions, blog, forums,
  meetings, projects, roadmap and notifications are rewritten as
  local-government demo content (roads, parks, zoning, budget, public
  safety, utilities, library and transit), with a green/gold/slate
  palette and faded civic imagery in the hero, top bar, footer and
  sub-page headers. Its card shows its default colour scheme:
  **Civil & Local Government**, Primary **#1b5e43** · Accent
  **#b9975b** — the colours the Civil site itself uses.
- **Non-Profit** — Bright Futures Foundation (Primary **#665c99** ·
  Accent **#8fbc6b**); **Credit Unions** — Harbor Federal Credit
  Union (Primary **#114a73** · Accent **#b57e10**); **Home Owners
  Associations** — Maple Grove Homeowners Association (Primary
  **#5c7a3f** · Accent **#c96f3b**); **Healthcare** — Willow Creek
  Health Alliance (Primary **#0f7a94** · Accent **#e4572e**);
  **Education** — Riverbend School District (Primary **#2f4da1** ·
  Accent **#f2b705**); **Technology** — Northstar Technology
  Collective (Primary **#5b5bd6** · Accent **#22b8cf**); and **Trade
  Associations** — United Builders Trade Association (Primary
  **#8a3b2e** · Accent **#d6b25e**). Each rebrands the whole public
  site as that fictional organisation, with demo content for that
  vertical. No two themes share a colour scheme.

Switching shows a full-screen overlay with the TownHall logo, a
spinner and "Switching to …" until the reloaded page has finished
loading; if saving fails the overlay clears and the cards are
re-enabled. Each vertical theme is a presentation overlay only — your
database records are never modified, and switching back to Current /
Default restores the original site exactly. The admin panel is never
restyled (it always keeps the TownHall logo and its original blue
sidebar), and the public logo and favicon are the same in every
theme. Switching theme applies that theme's default colour
scheme (above), replacing any [Styles](#styles) colour scheme you
saved, while your logo and site font are kept; a scheme you then
save under Styles applies until the next theme switch. Other
choices you explicitly save win in both themes: a saved
[Copyright Name](#header-footer), an uploaded Login / Register image
(below), customized [About Us](#about-us) page content, an enabled
per-page faded background (below), and members' uploaded profile
cover/profile photos (the
generic TownHall cover and faded default profile photo also show in
both themes until a member uploads their own).

**Login / Register** — upload the right-side image shown on the
Login, Register, Forgot Password and Reset Password pages (and the
admin sign-in), with a preview and status line. JPG, PNG, GIF, WebP
or AVIF up to 5 MB; the recommended size is **1600 × 1260 pixels**
(about 5:4, matching the default). An uploaded image is shown to
every visitor in both themes; **Reset to Default Image** returns to
the current default image, and **View Login Page** opens the login
page to check it.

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

**Per-Page Faded Backgrounds** — below the four areas, every public
page (Home, About Us, Blog, Login, …) has its own row: upload an
image (JPG/PNG/GIF/WebP/AVIF up to 5 MB, wide images about
1920 × 600 work best) and it is shown **faded** behind that page's
hero/header band — the same faded treatment on all pages, in both
themes (pages without a band use the top bar, or a light faded page
background on standalone pages like Login). Uploading switches the
page on; the **Show faded background** toggle turns it off without
losing the upload, **Reset page** removes that page's image, and
**Reset All Page Backgrounds** clears them all. Everything persists
on the server, and an enabled per-page background wins over the
site-wide Hero Slider / Sub Page Header backgrounds for that page
only. Use the filter box to find a page quickly.

## 17. The blog editor (TinyMCE)

<figure class="tutorial-video" data-guide-section="17" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-17-blog-editor-tinymce.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 17, The Blog Editor, Plugins and Templates">
<source src="../public/videos/guide-17-blog-editor-tinymce.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-17-blog-editor-tinymce.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-17-blog-editor-tinymce.mp4?v=20261226b">Download the Section 17 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 17: The Blog Editor, Plugins and Templates (1:03). Captions are burned in and available as a caption track. <a href="../public/videos/guide-17-blog-editor-tinymce.txt">Read the transcript</a>.</figcaption>
</figure>

Admin → Blog Posts → New Post (or Edit) opens the post modal. The
**Body** field is the TinyMCE rich-text editor, self-hosted (no API key
or CDN) in the static/app builds.

- **Same options everywhere:** every TinyMCE editor in TownHall
  (blog post body, forum Write a New Thread, admin thread, ticket
  email templates and signature, and the newsletter Reply Email
  Body) uses the identical option set shown in the Reply Email
  Body text area — no menubar, one toolbar row.
- **Toolbar:** undo/redo, block formats (headings, quote, code),
  font family/size, bold/italic/underline/strikethrough, text and
  background colour, alignment, lists, indent, blockquote,
  horizontal rule, link/unlink, clear formatting and preview.
  Quickbars appear on selection/insert.
- Click in the Body area and type. The editor is drag-resizable, taller in full-screen modal mode,
  and the excerpt field is resizable too.
- Existing styled content (including tables and images already
  in a post) is preserved on save. Content is sanitised on save (client and server):
  scripts, event handlers, `javascript:` links and unsafe iframes are
  stripped; only YouTube-nocookie/Vimeo sandboxed embeds survive.
- Premium TinyMCE plugins (export, powerpaste, spellchecker, mentions,
  AI, etc.) are not part of the open-source package and are not included.
- If the editor ever fails to load, a plain-text fallback is provided so
  the post can still be written and saved.

### Premium templates and plugins (TEMPLATES / PLUGINS)

The admin sidebar has **TEMPLATES** (All Templates, Upload Template,
Purchase Templates) and **PLUGINS** (All Plugins, Upload Plugin,
Purchase Plugins). Purchase opens the central Marketplace at
marketplace.townhall.software in a new window.

1. Purchase the template or plugin on the Marketplace.
2. Copy the **API key** shown for your purchase, and download the
   package ZIP. The ZIP contains the template/plugin alone — your
   API key is never inside the ZIP.
3. In your TownHall admin, open **Templates** or **Plugins** and
   upload the package ZIP there. Packages are only ever uploaded in
   your TownHall admin, never in the Marketplace.
4. Paste your API key into the **API key** field on the uploaded
   template/plugin and click **Activate**. TownHall verifies the
   API key with the Marketplace for that exact template/plugin, so a
   template API key cannot activate a plugin and a plugin API key
   cannot activate a template.
5. The status shows **Active** once verified. An activated
   template applies its full information architecture — its own
   navigation, hero, section order and images — on the six public
   pages (Home, TownHall, Blog, Meetings, Forums, Projects), and
   its palette, layout and content settings on the other public
   pages (the admin panel always keeps its original navy blue, and
   only one template can be Active at a time — activating another
   deactivates the previous one). Template packages are sanitized
   on upload and their JavaScript is never run. Templates uploaded
   before December 27, 2026 keep palette-only behaviour until the
   package ZIP is re-uploaded and re-activated. An activated
   plugin's front-end page inherits the active theme.
6. **View Settings** opens each installed template's palette, layout
   and content settings, or each plugin's settings and records.
   Settings can be edited before activation and apply while the
   template/plugin is Active.
7. **Deactivate** switches it off; paste your API key again to
   re-activate. **Delete** removes it altogether (with a
   confirmation); your Marketplace purchase and API key remain
   valid.

If the Marketplace cannot be reached, nothing is activated and you
will see an error asking you to try again — check this server's
internet connection. Only a scrambled (hashed) copy of your API key
is stored, never the API key itself. Uploading a newer package ZIP
replaces the old one and you activate again with your API key.


The Marketplace catalog currently lists **96 products — 48 templates and 48 plugins** — organized by vertical (cooperatives, non-profits, credit unions, HOAs, healthcare, education, technology, trade associations and local governments), each with its own explainer video. Before you buy a template, its page shows eight screenshot thumbnails you can open larger (Featured, Home, TownHall, Blog, Meetings, Forums, Projects and Mobile) and a **Demo** button, and there is one **Write a Review** button if you want to leave a review. Template explainer videos show full-screen photos with the website screenshot full-frame at the start and the TownHall logo at the beginning and end; they have no closed captions, but the written transcript is still there to read. Plugin videos keep their captions. A template package ZIP you download holds 18 files — its six pages, its stylesheet and its photos — and your API key is never inside it. [Marketplace Documentation](https://marketplace.townhall.software/documentation) is organized by audience — [Buyers](https://marketplace.townhall.software/documentation#buyers), [Installers & TownHall Admins](https://marketplace.townhall.software/documentation#installers), [Sellers, Designers & Developers](https://marketplace.townhall.software/documentation#sellers) and [Marketplace Admin](https://marketplace.townhall.software/documentation#marketplace-admin) — with search, [featured tutorials](https://marketplace.townhall.software/documentation#featured-tutorials), a [19-video tutorial library](https://marketplace.townhall.software/documentation#video-library) and an [FAQ](https://marketplace.townhall.software/documentation#faq).

Watch: [My Downloads: Keys & Packages](../public/videos/marketplace-my-downloads.mp4?v=intro-v7) (1:09, [transcript](../public/videos/marketplace-my-downloads.txt)) · [Troubleshooting Activation](../public/videos/marketplace-troubleshooting-activation.mp4?v=intro-v7) (1:25, [transcript](../public/videos/marketplace-troubleshooting-activation.txt)) · [Updates, Deactivate & Delete](../public/videos/marketplace-updates-deactivate-delete.mp4?v=intro-v7) (1:20, [transcript](../public/videos/marketplace-updates-deactivate-delete.txt)).

More Marketplace tutorials in the Documentation video library: Seller Submission & Payouts; Admin: Orders, Customers & Coupons; Admin: Categories & the Product Editor; Admin: Licenses, Security & Audit Logs; Admin: Settings & Tax Options; Admin: Refunds & Disputes. Building your own? See the [Template & Plugin API](https://marketplace.townhall.software/documentation#template-plugin-api) in Marketplace Documentation (package layout, `product.json` manifest, API-key verification, activation) with sample packages.

Watch: [Marketplace: How It Works](../public/videos/marketplace-how-it-works.mp4?v=intro-v7) (1:09, [transcript](../public/videos/marketplace-how-it-works.txt)) · [Install a Marketplace Template](../public/videos/marketplace-install-template.mp4?v=intro-v7) (0:55, [transcript](../public/videos/marketplace-install-template.txt)) · [Install a Marketplace Plugin](../public/videos/marketplace-install-plugin.mp4?v=intro-v7) (0:56, [transcript](../public/videos/marketplace-install-plugin.txt)). Building your own? See the Template & Plugin API in the Marketplace Documentation Admin and [watch the API build tutorial](../public/videos/marketplace-build-template-plugin-api.mp4?v=intro-v7) (1:20, [transcript](../public/videos/marketplace-build-template-plugin-api.txt)).

#### Templates

Everything about TownHall templates: choosing and buying a premium
template, installing and activating it with your API key, switching,
updating, deactivating or deleting it, styling your site, and creating
and selling your own template.

- **Install a Marketplace Template.** Purchase at the Marketplace, copy
  the API key shown on screen, download the template package ZIP on its
  own, then in your TownHall admin open Templates → Upload Template,
  upload the ZIP, paste the API key and choose Activate. One active
  template styles your public pages; the admin panel stays TownHall blue.
- **How to Create a Template.** Build a template package with a
  `product.json` manifest (kind: template), README, installation and
  documentation files, license, and your template files — keeping the
  TownHall primary navigation: Home, TownHall, Blog, Meetings, Forums,
  Projects. See "How to create a template" below.
- **Template & Styles.** Brand TownHall with your logo, colors, fonts,
  navigation and header/footer layouts from Admin → Template, whether you
  use the built-in styles or an activated Marketplace template. See
  Section 16.
- **My Downloads, Updates & Troubleshooting.** Copy your API key again
  and re-download your package from My Downloads, install updates with
  the same key, and fix activation errors such as the wrong product kind
  or an unreachable Marketplace. See
  [Marketplace Docs](https://marketplace.townhall.software/documentation.html).

Watch: [Install a Marketplace Template](../public/videos/marketplace-install-template.mp4?v=20261226) ([transcript](../public/videos/marketplace-install-template.txt)) · [How to Create a Template](../public/videos/marketplace-create-template.mp4?v=20261226) ([transcript](../public/videos/marketplace-create-template.txt)) · [Build with the Template & Plugin API](../public/videos/marketplace-build-template-plugin-api.mp4?v=20261226) ([transcript](../public/videos/marketplace-build-template-plugin-api.txt)) · [Template & Styles](../public/videos/09-template-styles.mp4?v=20261226) ([transcript](../public/videos/09-template-styles.txt)) · [My Downloads: Keys & Packages](../public/videos/marketplace-my-downloads.mp4?v=20261226) ([transcript](../public/videos/marketplace-my-downloads.txt)) · [Troubleshooting Activation](../public/videos/marketplace-troubleshooting-activation.mp4?v=20261226) ([transcript](../public/videos/marketplace-troubleshooting-activation.txt)) · [Updates, Deactivate & Delete](../public/videos/marketplace-updates-deactivate-delete.mp4?v=20261226) ([transcript](../public/videos/marketplace-updates-deactivate-delete.txt)) · [Seller Submission & Payouts](../public/videos/marketplace-seller-submission-payouts.mp4?v=20261226) ([transcript](../public/videos/marketplace-seller-submission-payouts.txt)).

#### Plugins

Everything about TownHall plugins: choosing and buying a premium plugin,
installing and activating it with your API key, its settings and front
end, updating, deactivating or deleting it, and creating and selling
your own plugin.

- **Install a Marketplace Plugin.** Purchase at the Marketplace, copy
  the API key shown on screen, download the plugin package ZIP on its
  own, then in your TownHall admin open Plugins → Upload Plugin, upload
  the ZIP, paste the API key and choose Activate. A template key cannot
  activate a plugin, and vice versa.
- **How to Create a Plugin.** Build a plugin package with a
  `product.json` manifest (kind: plugin), settings and record
  definitions, README, installation and documentation files, and
  license. Plugin front ends inherit your active TownHall theme style.
  See "How to create a plugin" below.
- **Installed Plugins & Settings.** Installed Plugins lists each plugin
  with its description, status and API-key state, plus View Settings,
  Deactivate and Delete. Deleting removes the local package and
  settings; your Marketplace purchase and API key stay valid in My
  Downloads.
- **My Downloads, Updates & Troubleshooting.** Copy your API key again
  and re-download your package from My Downloads, install updates with
  the same key, and fix activation errors such as the wrong product kind
  or an unreachable Marketplace. See
  [Marketplace Docs](https://marketplace.townhall.software/documentation.html).

Watch: [Install a Marketplace Plugin](../public/videos/marketplace-install-plugin.mp4?v=20261226) ([transcript](../public/videos/marketplace-install-plugin.txt)) · [How to Create a Plugin](../public/videos/marketplace-create-plugin.mp4?v=20261226) ([transcript](../public/videos/marketplace-create-plugin.txt)) · [Build with the Template & Plugin API](../public/videos/marketplace-build-template-plugin-api.mp4?v=20261226) ([transcript](../public/videos/marketplace-build-template-plugin-api.txt)) · [My Downloads: Keys & Packages](../public/videos/marketplace-my-downloads.mp4?v=20261226) ([transcript](../public/videos/marketplace-my-downloads.txt)) · [Troubleshooting Activation](../public/videos/marketplace-troubleshooting-activation.mp4?v=20261226) ([transcript](../public/videos/marketplace-troubleshooting-activation.txt)) · [Updates, Deactivate & Delete](../public/videos/marketplace-updates-deactivate-delete.mp4?v=20261226) ([transcript](../public/videos/marketplace-updates-deactivate-delete.txt)) · [Seller Submission & Payouts](../public/videos/marketplace-seller-submission-payouts.mp4?v=20261226) ([transcript](../public/videos/marketplace-seller-submission-payouts.txt)) · [Marketplace: How It Works](../public/videos/marketplace-how-it-works.mp4?v=20261226) ([transcript](../public/videos/marketplace-how-it-works.txt)).

### How to create a plugin

A TownHall plugin is a **declarative package**: you describe its records,
fields, settings and sample data in JSON, and TownHall renders the admin
settings/records screens and the member-facing page (which inherits the
active theme). Package code is never extracted or executed, so a plugin
cannot break or take over a buyer's site.

1. **Plan it.** Decide the one job the plugin does, the records it keeps
   (for example service requests, bookings or pledges), the fields on each
   record, and the settings an admin can change.
2. **Create the package folder**, named with your slug (lowercase letters,
   numbers and hyphens), containing `product.json`, `plugin.json`,
   `README.md`, `INSTALLATION.md`, `DOCUMENTATION.md` and `LICENSE.txt`.
3. **Write `product.json`** — the manifest TownHall validates on upload:
   `slug` (must match your Marketplace product exactly), `kind` set to
   `"plugin"`, `name`, `version` (semantic, e.g. `1.0.0`), `apiVersion`
   `"1.0"`, `author`, `category` (your vertical) and a short `description`.
4. **Write `plugin.json`** — `purpose`, `recordLabel`, `fields` (each with
   `key`, `label`, `type` — text, textarea, select, number, checkbox or
   date — `required`, and `options` for selects), `settings` (each with
   `key`, `label`, `type` and `default`), and `sampleData` records so the
   buyer sees it working immediately.
5. **Zip and test.** Zip the folder as `my-plugin-1.0.0.zip`. **Never put
   an API key inside the package** (no `API-KEY.txt` — TownHall rejects
   it). Test end to end: create a matching product in Marketplace Admin,
   buy it in Stripe Test / Sandbox mode for a TEST API key, upload the ZIP
   in your TownHall admin under **PLUGINS → Upload Plugin**, paste the key
   and choose **Activate**, then check **View Settings**, Deactivate and
   Delete.
6. **Submit and sell.** Submit the package with screenshots, a description,
   your price and its vertical for Marketplace review. You keep **70% of
   every sale**; buyers copy their API key at checkout or in My Downloads,
   download the ZIP on its own, upload it in their own TownHall admin,
   paste the key and Activate. A plugin API key cannot activate a template.

Package limits: max 50 MB ZIP, 2,000 files, 200 MB uncompressed, 64 KB
manifest; no ZIP64, encryption, symlinks, absolute or `..` paths. Ship
updates as a higher `version` ZIP; buyers upload it over the old one and
activate again with the same API key.

Watch: [How to Create a Plugin](../public/videos/marketplace-create-plugin.mp4?v=20261226) ([transcript](../public/videos/marketplace-create-plugin.txt)).

### How to create a template

A TownHall template is a complete, modern front-end design for a vertical:
its palette, layout, typography and content settings apply to the public
site when activated (the admin panel always keeps its original blue, and
only one template can be Active at a time).

1. **Design it.** Choose a distinct information architecture, layout,
   palette and typography for your vertical — no two templates should share
   a color scheme, and avoid pink. Keep the primary navigation exactly:
   **Home, TownHall, Blog, Meetings, Forums, Projects**.
2. **Build the six pages** — `index.html`, `townhall.html`, `blog.html`,
   `meetings.html`, `forums.html`, `projects.html` — plus `assets/` for
   your CSS, JavaScript and photos. Make it fully responsive (desktop and
   phone), accessible, and dependency-free; use real photos you have the
   rights to sell.
3. **Write `product.json`** in your slug folder: `slug` (matching your
   Marketplace product), `kind` set to `"template"`, `name`, `version`,
   `apiVersion` `"1.0"`, `author`, `category`, `description`,
   `entrypoint` `"index.html"`, your `design` name and `palette`.
4. **Write `template.json`** declaring `palette`, `layout`, `typography`,
   `sections`, `settings` and `nav`, so TownHall can apply the design and
   let the buyer adjust it under **View Settings**.
5. **Zip and test.** Add `README.md`, `INSTALLATION.md`,
   `DOCUMENTATION.md`, `FAQ.md` and `LICENSE.md`, then zip the folder as
   `my-template-1.0.0.zip`. **Never include an API key.** Test with a
   Stripe Test / Sandbox purchase: upload under **TEMPLATES → Upload
   Template** in your TownHall admin, paste the TEST API key, **Activate**,
   and check every public page on desktop and phone.
6. **Submit and sell.** Submit screenshots, a live demo, description,
   price and vertical for Marketplace review. You keep **70% of every
   sale**; buyers copy their API key, download the ZIP alone, upload it in
   their own TownHall admin, paste the key and Activate. A template API
   key cannot activate a plugin.

Watch: [How to Create a Template](../public/videos/marketplace-create-template.mp4?v=20261226) ([transcript](../public/videos/marketplace-create-template.txt)).

## 18. Troubleshooting

<figure class="tutorial-video" data-guide-section="18" style="margin:1rem 0 1.4rem">
<video controls preload="none" playsinline poster="../public/videos/guide-18-troubleshooting.jpg?v=20261226b" style="width:100%;max-width:100%;aspect-ratio:16/9;background:#0d1b2e;border-radius:.9rem" aria-label="Video tutorial: Section 18, Troubleshooting">
<source src="../public/videos/guide-18-troubleshooting.mp4?v=20261226b" type="video/mp4">
<track kind="captions" src="../public/videos/guide-18-troubleshooting.vtt?v=20261226b" srclang="en" label="English captions" default>
Your browser does not support embedded video. <a href="../public/videos/guide-18-troubleshooting.mp4?v=20261226b">Download the Section 18 tutorial (MP4)</a>.
</video>
<figcaption style="font-size:.9rem;color:#475569;margin-top:.45rem"><strong>Watch:</strong> Section 18: Troubleshooting (1:06). Captions are burned in and available as a caption track. <a href="../public/videos/guide-18-troubleshooting.txt">Read the transcript</a>.</figcaption>
</figure>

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
- **"I can't find Logo/Theme/Styles/Navigation."** They are under the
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
- **"Password reset email never arrives."** Check spam, then ask an
  administrator to confirm the From email in Admin > Notifications is
  set (same domain as the site) and that Send test email arrives.
- **"Zoom Join button is missing."** Join appears only when the meeting
  has a Zoom or manual join link; check Admin → Meetings and the Zoom
  settings test connection.
- **After updating the app, pages error.** Apply the new
  migrations (INSTALL.md, advanced) — new features add migrations,
  and the code expects the matching schema.
- **"Port 3000 (or 3306) is already in use."** Another process is
  listening there. Stop it, or set your host's `PORT` to a free
  port (INSTALL.md, advanced).
- **"Can't reach database server" (Prisma P1001) during migrate/seed.**
  MySQL is not running or `DATABASE_URL` points at the wrong host/port.
  Check that your MySQL 8 / MariaDB 10.4+ server is running and reachable from the
  app server, and that its firewall allows the connection.
- **"Access denied for user" from MySQL.** The user/password in
  `DATABASE_URL` do not match the database, or the user was created for
  a different host (`'townhall'@'localhost'` cannot connect from another
  machine). Fix the credentials or the user's host, and URL-encode
  special characters in the password.
- **"Table doesn't exist" / pages error after an update.** Migrations
  have not been applied to this database. Run
  the migration step in INSTALL.md (advanced), then restart the app.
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
  (except 19.0–19.7; 20 LTS recommended), then Restart the Node.js
  app and read its log.
- **Two-factor code rejected.** Check the phone clock is automatic
  (codes are time-based), use the current 6-digit code, or use a
  one-time backup recovery code. Codes cannot be reused.
- **Zoom secret stopped working after changing the encryption key.**
  Stored secrets are encrypted with `ZOOM_CONFIG_ENCRYPTION_KEY`;
  changing it makes the old secret undecryptable. Re-enter the client
  secret in Admin → Settings → Zoom.
