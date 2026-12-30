# TownHall graphical installer

A no-dependency Node wizard that installs TownHall on a server.

Updated December 27, 2026: this installer ships inside
`townhall-nextjs.zip` with the current TownHall application (still 27
migrations, `00_init` through `26_plugin_runtime` — no new migration
on December 27), the December 26 audit/security fixes, the
18-section Full User Guide with video tutorials in Admin →
Documentation, create-a-template/plugin docs, and Marketplace
copy-key → upload ZIP alone → paste key → **Activate** (the
Marketplace catalog now lists 48 templates and 48 plugins).
December 27 application changes in this package:

- **Marketplace templates apply their full design.** Uploading a
  template package extracts its six pages (Home, TownHall, Blog,
  Meetings, Forums, Projects), stylesheet and its own images,
  sanitized server-side (package JavaScript is never extracted or
  run); **Activate** then serves the template's own information
  architecture, navigation, section order and correct images on
  those six public pages, with its CSS scoped to the template.
  Every other public page keeps the template palette/layout pass,
  and the admin panel always stays its permanent navy blue.
  Templates uploaded before December 27 keep the palette-only
  behaviour until the package ZIP is re-uploaded and re-activated.
- **Session-aware top bar.** Signed in, the top bar hides
  **Join Now** / **Login** and shows the **“User <FirstName>”** dropdown
  (My Profile, My Tickets, Notifications, Vote History,
  Account Settings, Log Out); signed out, My Profile and the photo dropdown are
  removed and Join Now / Login are shown.
- The homepage news heading reads **“TownHall News”** (replacing
  “Web Hosting Cooperative News”); vertical themes rename it for
  their organisation.
- **Login, register and forgot-password each have their own image
  and tutorial video** — login, register and forgot-password
  tutorials respectively (logo intro/outro, captions, transcript;
  an admin-uploaded custom login image still overrides the default
  image).
- **Marketplace browsing (later December 27 update).** The catalog
  lists **96 products — 48 templates and 48 plugins**. Each template
  page shows eight screenshot thumbnails you can open larger
  (Featured, Home, TownHall, Blog, Meetings, Forums, Projects and
  Mobile), a **Demo** button, and one **Write a Review** button, so
  you can look a template over before you buy. All 48 template
  explainer videos were remade with full-screen photos and the
  website screenshot shown full-frame at the start, with the TownHall
  logo intro before and outro after; template videos have **no
  closed captions** (the written transcript is still there), while
  plugin videos keep their captions. The buy → copy API key →
  upload package ZIP → paste key → **Activate** flow was checked
  end to end in sandbox testing for a plugin and for templates;
  a template package ZIP holds 18 files (its six pages, stylesheet
  and photos), and an API key for the wrong kind of product (a
  template key used for a plugin, or the other way round) is
  rejected.

December 30, 2026 default-theme logo integration: the WebHosting Cooperative (Current / Default) theme uses the supplied TownHall logo in the public header, lightened footer variant, favicon, auth pages, Admin Theme card and permanent navy admin panel; switching to another theme and back restores it. The legacy logo-header.jpg/logo-footer.jpg fallbacks were re-rendered as TownHall artwork (no WebHosting.coop logo remains in the app). The installer wizard (header, footer, logo-step preview and favicon) uses the same supplied TownHall logo, cache-busted, and choosing "Use the TownHall logo" installs it as the default public logo.

The admin panel logo is permanently the TownHall logo
from townhall.software; the wizard's logo choice changes only the
public-site logo. The TownHall page subheader says “TownHall” once
(default tagline: “Your Voice, Your Vote — Shape It Together.”).
The supplied TownHall logo is used in the public navigation, footer,
admin panel and installer, and scales proportionally in the header so
the logo and mobile menu button stay on one row from 320px phones
through tablet and desktop widths.
December 26, 2026 installer audit: the wizard is themed to townhall.software (navy/blue/amber, pill buttons) and uses the supplied TownHall logo in its header, footer, logo step and favicon, scaling proportionally at phone widths; fixed an undefined CSS variable, MariaDB-client TLS flag, UTF-8 request body handling, invalid logo-mode validation, honest requirement labels, and finish-screen handling if the installer restarts.
Also in this package: Admin → Template → Theme names the default
theme **WebHosting Cooperative (Current / Default)** with the
supplied TownHall logo on its card; and
the Admin Overview graph has five summary statistic cards under
it, included in the XLS export. Second December 26, 2026
installer audit: non-text Zoom fields and non-boolean database
TLS are rejected at validation (no mid-install crash, no silent
TLS), the connection test rejects non-text fields plainly,
oversized requests return a clean 413 instead of a reset
connection, Disk space says "Needed" under 2 GB free, and the
wizard accepts an SVG logo with an empty system file type.

## Install on your own domain

1. Unzip `townhall-nextjs.zip` on your computer.
2. Upload the unzipped folder via FTP to your domain's server folder.
3. In your hosting panel, start the Node.js app for your domain
   with startup file `server.js` and Node 20 LTS (18.18+ minimum,
   except 19.0–19.7, which is not supported).
   Domain root: Application URL path blank, go to
   **`https://yourdomain.com/install`**. Subpath (e.g.
   `yourdomain.com/townhall/demo`): Application URL path
   `townhall/demo` plus environment variable
   `TOWNHALL_BASE_PATH=/townhall/demo` before starting, then go to
   **`https://yourdomain.com/townhall/demo/install`**. No port
   number is needed. On cPanel, create the MySQL user first and enter
   the full account-prefixed names in the wizard; the installer
   creates the database if it is missing and your user has
   permission to, otherwise create the database in your hosting
   panel first.
4. Follow the wizard instructions.

Use the full private, token-protected link
`https://yourdomain.com/install?token=…` (the private token part is
shown in the Node.js app log in your hosting panel). Keep it private:
the token is reusable until the Node.js app is restarted (the cookie
it sets lasts 24 hours), and with the token the install status can
still be read after the installer has locked. Open it in your
browser and follow
the steps: server requirements listed and checked → database (your
own MySQL 8 or MariaDB 10.4+ host/port/database/username/password
with a connection test that creates the database if it is missing
and your user has permission to — otherwise create it in your
hosting panel first; no Docker option) → site and administrator questions (including the
optional application path for subpath installs, an optional
member/demo password — in this graphical installer, blank means a
generated password that is not shown and cannot be recovered, so
enter one to sign in as `emily.chen` or reset it later in
Admin → Members — and an optional system email address, the default
From for all TownHall email; leaving it blank in the wizard makes
the administrator email the system email until you set an own-domain
address in Admin → Notifications) → logo upload or keep the default
TownHall logo (change it later in Admin → Template → Logo; Styles
is Colour Scheme + Site Font only, and the admin logo is permanent)
→ header/footer layout choice with previews (same layouts as Admin
→ Template → Header & Footer, saved on install) → options (explicit
“Install demo data?” yes/no, and choosing yes also requires ticking
a confirmation checkbox acknowledging that demo data replaces existing TownHall data in this database — content, users, site settings (theme/About/styles reset), policies and the stored Mailchimp API key are deleted; user-created tickets, forum categories and Zoom settings are kept. Back up first — yes installs 10 users, 15 petitions
with 0 votes, 23 blog posts, 6 meetings, 6 forum categories with 48
threads, 16 projects, 13 sprints, backlog/roadmap matching the
demo, 10 support tickets and 12 newsletter subscribers; no still
creates your administrator account plus the default settings
(ticket/newsletter settings, role permissions, notification
templates) — plus optional
Zoom keys; the production build always runs) → review → automatic
install with progress (27 migrations, `00_init` through
`26_plugin_runtime`; `APP_URL` written from your domain;
separate generated Zoom and TOTP encryption keys; seed passwords
scrubbed from `.env`; `deploy/nginx.conf` + `deploy/Caddyfile`
written; both `install.lock` and `.townhall-installed` written,
either of which locks the installer) → finish instructions. Restart
the Node.js app in your hosting panel once after the wizard, then
open your domain.
Demo data can later be removed in Admin → General Settings → Danger Zone →
Delete All Demo Data (deletes all content and all users except the
signed-in administrator; keeps settings/policies/categories/roles/
audit log; uploads are not deleted).

Replace `yourdomain.com` with your own domain. Your domain points to
the Node.js app (`server.js`), which serves the installer at `/install`
and TownHall itself after installation — visitors only ever use your
domain, with no port number. `INSTALLER_TOKEN` sets your own token (at least 32 characters; shorter values are ignored and a random token is used). Restart the app after installing to rotate the token.

## Safety

- The wizard requires the private installation link. The token is
  reusable until the Node.js app is restarted (the cookie it sets
  lasts 24 hours), and with the token the install status can still
  be read after the installer has locked — keep the link private.
- Passwords are never shown in the review step or written to the log;
  the secret is stored AES-256-GCM encrypted in the database (never in `.env`).
- After a successful install it writes both `install.lock` and
  `.townhall-installed` and refuses to run again while either
  exists. Keep both (with `.env`, `public/uploads/` and `storage/` Marketplace packages) when you
  update — losing them lets the installer run again, and re-seeding
  wipes existing data. Delete both only if you really want to
  reinstall.
- Advanced server administrators can see `../INSTALL.md`.

## After installing (short checklist)

1. Sign in at `https://yourdomain.com/admin` (prefix your subpath if
   you used one).
2. Template → **Logo** (primary/footer; admin logo is permanent),
   **Theme** (nine themes in rows of three: WebHosting Cooperative (Current / Default, with the TownHall logo on its card), Civil & Local Government, Non-Profit, Credit Unions, Home Owners Associations, Healthcare, Education, Technology, Trade Associations — each with its own distinct colour scheme, images and demo-data presentation; admin stays TownHall blue), **Styles** (Colour Scheme + Site Font),
   **Header & Footer** (Copyright Name).
3. Content → **About Us**: plays the active theme's example explainer video by default; replace sample content or set a custom/no video.
4. Admin → **Notifications**: set/confirm the same-domain system
   email address (leaving it blank in the wizard made the
   administrator email the system email), save, **Send test email**.
   By default all TownHall email is delivered from the system
   email, unless Ticket System Settings defines its own From.
5. **Overview**: Statistic/Timeframe/Graph Type dropdowns, five
   summary statistic cards under the graph, Download XLS, Print;
   hamburger collapses the sidebar to an icon rail. The login,
   register and forgot-password pages each show their own image
   with a play button opening that page's own tutorial video.
   Signed in, the public top bar hides Join Now / Login and shows
   My Profile with your photo dropdown; signed out it shows Join
   Now / Login only. The homepage news heading is “TownHall News”.
6. Footer **Support** + Admin **Documentation**: Full User Guide
   (18 sections, each with a video tutorial), including how to
   create a template or a plugin. Marketplace (48 templates and
   48 plugins): copy the API key
   shown on screen/My Downloads, upload the package ZIP alone in
   Admin → Templates/Plugins, paste the key, **Activate**. An
   activated template applies its full information architecture
   and its own images on the six public pages (Home, TownHall,
   Blog, Meetings, Forums, Projects); the admin panel stays navy
   blue. Templates uploaded before December 27, 2026 stay
   palette-only until re-uploaded and re-activated.
7. Replace the demo data (or Delete All Demo Data), then back up
   database + `public/uploads/` + `.env` + `install.lock` +
   `.townhall-installed`. Full checklist: `../INSTALL.md`.
