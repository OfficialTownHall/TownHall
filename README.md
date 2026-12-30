# TownHall (Next.js + MySQL)

TownHall: member petitions and voting, blog, board meetings, forums,
projects / inverted PMS, roadmap, notifications, and a 29-page admin
dashboard (45 public/member templates; including Admin → Forums,
Admin → Content → About Us, Template → Logo/Theme, and Admin →
Documentation with 18 narrated, captioned tutorials)
— backed by MySQL via Prisma. The public footer **Support** page is
the novice feature guide, with a narrated, captioned video tutorial (MP4 + WebVTT + transcript in `public/videos/`) at the top of every section, including installation.

## Fidelity note

The front end is **not rebuilt**. The original TownHall HTML templates
(`templates/*.html`, `templates/admin/*.html`) and their original CSS, JS,
and images (`public/css`, `public/js`, `public/images`, `public/admin/*`)
are served unchanged. New code is only:

- `app/[...slug]/route.ts` — serves a template at its original `.html` URL,
  enforces admin/member access, and injects
  `window.__TH__ = { user, page }` plus one wiring script before `</body>`.
- `public/js/app-wiring.js` / `public/js/admin-wiring.js` — added scripts
  that hydrate dynamic regions (petitions, votes, comments, forms, admin
  tables) using the templates' own markup patterns and call the APIs below.
- `app/api/**`, `lib/*`, `prisma/*` — the backend described here.

## Setup

**Recommended — the graphical wizard** (see [INSTALL.md](INSTALL.md)):
upload/unzip on your domain, start the Node.js app (`server.js`,
Node 20 LTS; 18.18+ required except 19.0–19.7) in your hosting
panel — domain root or a subpath such as `/townhall/demo` with
`TOWNHALL_BASE_PATH` set to match — then open the private
`…/install?token=…` link from the app log and follow the wizard
(requirements check, your own MySQL 8 / MariaDB 10.4+,
site/administrator, logo, layouts, explicit demo-data yes/no —
choosing yes also requires ticking a wipe-confirmation checkbox —
review, automatic install; the production build is mandatory in the
wizard, and when it finishes you restart the Node.js app in your
hosting panel). The installer token is reusable until the app is
restarted (the cookie it sets lasts 24 hours), and with the token
the install status can still be read after the installer has
locked, so keep the link private.
The administrator account is always created, even with no demo data.
CLI alternative (advanced/developer):

```bash
chmod +x install.sh
./install.sh            # prompts for domain/port/database/passwords
./install.sh --start    # ...or install and start it right away
```

On Windows: `.\install.ps1` (`-BasePath /townhall/demo` for a
subpath; `install.sh --base-path` likewise). A non-interactive CLI
run seeds demo data only when explicitly requested
(`--demo-data yes` / `-DemoData yes`). The installers check Node
(18.18+, except 19.0–19.7)/npm, generate separate Zoom and TOTP
encryption keys, write `.env` (mode 600) including `APP_URL` from
your domain, and handle the system email address (the default From for all TownHall email): the CLI defaults a blank system email to `notifications@<your domain>`, while the graphical wizard makes the administrator email the system email when it is left blank — the From address is never blank; set an own-domain system email in Admin → Notifications. They connect to your own MySQL 8 /
MariaDB 10.4+ (no Docker option), creating the database if it is
missing and the database user has permission to (otherwise create
it in your hosting panel first), run the migration rename shim
(`scripts/rename-legacy-migrations.mjs`, for legacy unpadded
migration records), `npm ci`, `prisma migrate deploy` (27
migrations, `00_init` through `26_plugin_runtime`; newest
`17_employment_history`, `18_promo_logo_default`,
`19_company_name_townhall`, `20_support_tickets`, `21_newsletter`, `22_newsletter_contact_name_tags`, `23_reset_voting_polls`, `24_email_verification_ticket_reply_token`, `25_marketplace_licensing`, `26_plugin_runtime`), the optional seed and the production
build, scrub seed passwords from `.env`, write both `install.lock`
and `.townhall-installed` (either one locks the installer), and
write subpath-aware deploy snippets — graphical:
`deploy/nginx.conf` + `deploy/Caddyfile`; CLI:
`deploy/townhall.service`, `deploy/nginx-townhall.conf`,
`deploy/Caddyfile.example`. Email is wired (SMTP env → sendmail →
localhost; HTML logo emails for notifications, broadcasts and
password reset; same-domain From + Send test in Admin →
Notifications). Relevant env vars: `APP_URL`/`SITE_URL`,
`SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`, `MAIL_FROM`/
`MAIL_FROM_NAME`, `TOWNHALL_SENDMAIL_PATH`, `NODE_ENV`. Updating:
keep `.env`, `public/uploads/`, `storage/` (Marketplace packages), `install.lock` and
`.townhall-installed` — losing the markers lets the installer run
again and re-seeding wipes data. See INSTALL.md for the full
after-installing checklist.

December 30, 2026 default-theme logo integration: the WebHosting Cooperative (Current / Default) theme uses the supplied TownHall logo in the public header, lightened footer variant, favicon, auth pages, Admin Theme card and permanent navy admin panel; switching to another theme and back restores it. The legacy logo-header.jpg/logo-footer.jpg fallbacks were re-rendered as TownHall artwork (no WebHosting.coop logo remains in the app). The installer wizard (header, footer, logo-step preview and favicon) uses the same supplied TownHall logo, cache-busted, and choosing "Use the TownHall logo" installs it as the default public logo.

December 27, 2026: activated Marketplace templates apply their full information architecture and own images on the six public pages (sanitized extraction; admin stays navy blue; pre-December 27 uploads palette-only until re-uploaded); session-aware top bar (Join Now/Login hidden signed-in; signed-in "User <FirstName>" dropdown with My Profile, My Tickets, Notifications, Vote History, Account Settings, Log Out; My Profile/dropdown removed signed-out); “TownHall News” homepage heading; distinct login/register/forgot images with their own tutorial videos; Marketplace catalog 96 products (48 templates + 48 plugins); still 27 migrations (`00_init`–`26_plugin_runtime`). Later December 27 Marketplace update (copy reflected here; no app code or migration change in this package): all 48 template explainer videos remade (modern full-bleed photos, website screenshot once full-frame at the beginning, logo intro before/outro after, no closed captions on template videos with transcripts kept, plugin videos keep captions); template product pages show 8 lightbox screenshot thumbnails (Featured/Home/TownHall/Blog/Meetings/Forums/Projects/Mobile), a Demo icon in the hero Demo button, one orange Write a Review button, smooth reviews anchor and larger demo Back/Buy Now buttons with a cart icon; Marketplace top-bar GitHub link removed and both Marketplace GitHub repositories are private; sandbox purchase → API key → upload → Activate verified for a plugin (Board Election Manager) and templates (Cooperative Commons, Association Pro), template ZIPs are 18 files including 6 pages/style/photos, and wrong-kind keys are rejected.

Manual setup (developer only — Docker here is a dev database, not
an install option for a live site):

```bash
cp .env.example .env    # fill in DATABASE_URL, MYSQL_* and SEED_* first
docker compose up -d    # dev-only MySQL 8 on 127.0.0.1:3306
npm install
npx prisma migrate deploy
npm run db:seed         # needs SEED_ADMIN_PASSWORD / SEED_MEMBER_PASSWORD
npm start               # then open https://yourdomain.com
```

Seed logins: there are **no default passwords**. The ADMIN account is
`SEED_ADMIN_EMAIL` (default `admin@townhall.local` for a manual seed;
the installers use the administrator email you enter) with the
administrator password you choose — created even on an empty
(no-demo-data) install, where its starting username is the email
prefix. Seeded members (e.g. `emily@townhall.local`, one account —
Tom Becker — suspended) use `SEED_MEMBER_PASSWORD`. In both
installers the member password is optional: blank = generated. In
the graphical installer the generated member password is **not
shown, is scrubbed from `.env` after install and cannot be
recovered** — enter one to sign in as `emily.chen`, otherwise reset
her password in Admin → Members → Change Password. The CLI
installers print generated passwords once when they finish (save
them then; they are scrubbed from `.env` afterwards). Sign-in
accepts the email **or the username** (case-insensitive): with demo
data the administrator username is `DavinciEffect` only when the
administrator name entered is Brian Modansky, otherwise it is
derived from the administrator email prefix; Emily is `emily.chen`,
the other
seeded members are `first.last` (e.g. `sarah.lindqvist`). New
registrations get a starting username from their email prefix.
Subpath installs prefix the sign-in URLs (`/<subpath>/admin`,
`/<subpath>/login.html`). The seed wipes and recreates the sample
dataset matching the demo counts: 10 users with filled profiles,
8 voting categories, 15 petitions (0 votes), 23 blog posts with
featured images, 6 meetings, 16 projects, 13 sprints, backlog,
releases, roadmap, 6 forum categories with 48 threads, comments,
10 support tickets, 12 newsletter
subscribers, notification templates, policy pages, role permissions and site
settings. Statistics are computed from live records. Admin →
General Settings → Danger Zone → **Delete All Demo Data** (ADMIN only, type
DELETE) deletes all content and all users except the signed-in
administrator, keeping settings, policies, categories, roles and
the audit log; uploaded files (`public/uploads/` — `about/`,
`avatar/`, `blog/`, `login/`, `logo/`, `profile/`, `theme/`) are
not deleted.

## URL map (original filenames)

- `/` → `/index.html`; public pages keep their names: `/index.html`,
  `/townhall.html`, `/blog.html`, `/board-meetings.html`,
  `/roadmap-and-priorities.html`, `/login.html`, `/register.html`,
  `/forgot-password.html`, `/reset-password.html`, `/admin-login.html`, …
  (45 public/member templates)
- Detail pages take query params: `individual-petition-page.html?id=<id>`,
  `blog-post.html?slug=<slug>`,
  `project-management-individual-page.html?id=<id>`,
  `member-profile.html?id=<id>` (defaults to the signed-in member)
- Admin: `/admin` is the entry point — signed-in admins land on the
  dashboard (`/admin/index.html`, `/admin/petitions.html`, … 29 templates);
  everyone else gets the dedicated admin sign-in served at `/admin`
  (the member login page does not link to it; `/admin-login.html` still
  works as an alias). Requires an ADMIN, BOARD, or MODERATOR session;
  unauthenticated admin pages redirect to `/admin?next=<path>`
  (`POST /api/auth/admin-login` only issues a session to those roles —
  member credentials are denied there; use `/login.html` for members).
  Admin logout returns to `/admin`. Member-only pages (account settings, security,
  notifications, privacy settings, account deactivation, member profile)
  redirect to login when signed out.
- Registration: "Join Now" on `/login.html` links to `/register.html`
  (name, email, password + confirm). `POST /api/auth/register` always
  creates a `MEMBER` account (any role in the request body is ignored,
  so a self-registered member is denied at the admin login), hashes the
  password, and signs the new member in, landing on their profile.
- Password reset: "Forgot Password?" on `/login.html` (and "Reset it"
  on `/admin-login.html`) links to `/forgot-password.html`;
  `POST /api/auth/forgot-password` always returns the same generic
  message (no account enumeration) and, for an active account, stores
  a hashed (`sha256`), single-use reset token that expires after
  1 hour (`PasswordResetToken`, migration `08_password_reset_tokens` —
  run `npx prisma migrate deploy` on existing databases).
  `/reset-password.html?token=…` + `POST /api/auth/reset-password`
  set the new password, revoke every existing session, and return to
  the login page. **Email is wired**: the reset link is emailed as
  HTML (Template → Logo logo at the top) from the system email in Admin → Notifications (the CLI installer defaults a blank system email to `notifications@<your domain>`; the graphical wizard makes the administrator email the system email when it is left blank — same-domain address + Send test there; the From address is never blank), via `SMTP_*` env
  settings when set, else the host's sendmail
  (`TOWNHALL_SENDMAIL_PATH`), else a local mail server; the token is
  never in the API response. For local testing only, starting the
  app outside production with `PASSWORD_RESET_DEV_TOKEN` set makes the
  forgot-password response/page show a clearly labelled dev reset
  URL; never enable that flag on a deployed site.

## Auth

Cookie `th_session` (httpOnly, 30 days); the database stores only
`sha256(token)` in `LoginSession`. Suspended users cannot sign in, vote, or
comment (403). Unauthenticated votes return 401; members calling admin APIs
return 403. Every admin mutation writes an `AuditLog` row.

## API summary (JSON; errors `{ "error": string }`)

Auth: `POST /api/auth/register|login|admin-login|logout|password|forgot-password|reset-password`, `GET /api/auth/me`.

Public/member:

- `GET /api/petitions?category=<slug|all>&q=&sort=top|new`,
  `POST /api/petitions` (auth; logged in the database and created ACTIVE so it
  appears immediately on the index and townhall pages, admins notified),
  `GET /api/petitions/:id`, `POST /api/petitions/:id/vote {choice}`
- `POST /api/comments {body, petitionId?|blogPostId?|projectId?}`
- Forums: `GET /api/forum` (categories by section with counts/last post/
  latest thread id), `POST /api/forum/categories {name, description?,
  section?}` (auth), `POST /api/forum/threads {title, body, categorySlug}`
  (auth), `GET /api/forum/threads/:id` and
  `GET /api/forum/threads/latest?category=<slug>` (thread page detail),
  `POST /api/forum/threads/:id/rating {value}` / `.../helpful` /
  `.../replies {body, parentId?}` / `.../report {reason, replyId?}` (auth)
- `GET /api/blog`, `GET /api/blog/:slug` (increments views)
- `GET /api/categories`, `GET /api/meetings`,
  `POST /api/meetings/:id/rsvp {status}`
- `GET /api/projects`, `GET /api/projects/:id`, `GET /api/roadmap`,
  `GET /api/pms`, `GET /api/policies/:slug`, `GET /api/members/:id`
  (privacy settings respected), `GET /api/stats`
- `GET|PATCH /api/me/profile` (every account-settings field incl.
  username/email/phone/country/language/GitHub; 409 on a taken
  username or email), `GET|PATCH /api/me/settings` (incl. recovery
  type/email/phone), `POST /api/me/avatar` (profile photo upload),
  `GET|POST /api/me/recovery-codes` (backup codes),
  `DELETE /api/me/sessions/:id`
- `GET /api/notifications`, `POST /api/notifications/read {ids?|all}`,
  `POST /api/deactivation {reason}`

Admin (`/api/admin/*`, ADMIN/BOARD/MODERATOR only):

- `GET overview`, `GET|POST petitions`, `GET|PATCH|DELETE petitions/:id`
- `GET|POST categories`, `PATCH categories {order:[ids]}` (reorder),
  `PATCH|DELETE categories/:id`; same pattern for `roadmap`
- `GET|POST meetings`, `PATCH|DELETE meetings/:id` (agenda/minutes/status;
  POST/PATCH also accept `createZoom` + `manualZoomJoinUrl`, see Zoom below)
- `GET|POST blog`, `PATCH|DELETE blog/:id`
  (PATCH also accepts `{action:"publish"|"unpublish"|"feature"|"unfeature"}`)
- `GET policies`, `GET|PATCH policies/:slug`
- `GET notifications`, `PATCH notifications/templates/:id`,
  `POST notifications/broadcast {title,body}` → `{sentCount}`
- `GET|POST members`, `GET|PATCH members/:id` (role/status; you cannot
  demote/suspend yourself or the last admin)
- `GET|PATCH roles` (permission matrix; ADMIN row locked on)
- `GET comments?status=FLAGGED,PENDING` (moderation queue),
  `PATCH|DELETE comments/:id`
- `GET|POST projects`, `PATCH|DELETE projects/:id` — PATCH accepts
  `tasks: [...]` / `milestones: [...]` arrays that replace the project's
  tasks/milestones wholesale; `POST|PATCH projects/:id/tasks` and
  `projects/:id/milestones` edit single items
- `GET|POST|PATCH|DELETE pms` with `{type:"sprint"|"backlog"|"release", …}`
  (PATCH/DELETE also take `id`)
- `GET reports`, `GET reports/export` (CSV download, `text/csv` attachment)
- `GET security`, `POST security/sessions/:id/revoke`,
  `PATCH security/deactivations/:id {status}`,
  `GET security/audit?q=&action=`
- `GET|PATCH settings` (SiteSetting key/values; PATCH takes a flat map or
  `{settings:{…}}`)
- `GET|PATCH zoom-settings`, `POST zoom-settings/test` (Zoom config; the
  client secret is write-only — responses carry `clientSecretSet` + mask)

## Forums (forum.html + forum-thread.html)

Primary navigation is Home, TownHall, Blog, Meetings, Forums, Projects
(Home links to index.html on every page, desktop and mobile menu). The Forums page lists categories in two
sections — `announcements` (WebHosting.coop Announcements) and `services`
(WebHosting Services) — with collapsible section bars (`js/forum.js`).
Each category title opens that category's latest thread on
`forum-thread.html?id=<threadId>` (`?category=<slug>` also resolves to the
latest thread). The thread page shows the author, then the 1–5 star
rating, then the title on its own line, then the post date as relative
time plus the exact date (e.g. “17 years ago · June 15, 2009”); comment
dates are relative too. Star rating
(grey until rated, then yellow; one rating per member, average shown),
a Helpful button (one vote per member), collapsible comments with nested
replies, Leave a Reply forms (thread, per-comment, and bottom), and a
Report Abuse modal. Rating/helpful/reply/report require sign-in (401
otherwise, redirect to login); reports land in the admin moderation queue
(`GET|PATCH /api/admin/forum-reports`, Reviewed/Dismiss actions).

Models: `ForumCategory` (name, unique slug, description, section, sortOrder,
`baseThreadCount`/`basePostCount`, last-post author/time, optional creator),
`ForumThread` (title, body, category, author, `baseHelpfulCount`),
`ForumReply` (thread, optional member author or legacy `authorName`,
optional parent for nesting), `ForumThreadRating` and `ForumHelpfulVote`
(unique per thread+member), and `ForumReport` (reporter, thread or reply
target, reason, OPEN/REVIEWED/DISMISSED). Display counts are the base
counts plus actual thread/reply rows: the six seeded categories read the
mockup's 417 threads / 423 posts (bases are 416/421 because each seeded
category has one real thread and one real comment). The seed gives every
category Brian's "Should Website Statistics Be Added To The Homepage?"
thread from forum-thread2.pdf (June 15, 2009, base helpful 11) with John
Smith's reply; categories created in the app get the same PDF thread, so
no thread page ever shows placeholder welcome content. Creating a thread or reply moves the category's last-post
author/time to the author and now.

API: `GET /api/forum` returns `{categories}` ordered by section then
sortOrder with computed `threadCount`/`postCount` and `latestThreadId`;
`POST /api/forum/categories` (signed-in, maintenance-aware) creates a
category in the announcements section unless `section` says otherwise
(slug uniquified with a `-2`, `-3`, … suffix) plus its PDF thread;
`POST /api/forum/threads` (signed-in) creates a thread and returns it plus
the category with updated counts. The seed upserts the six mockup
categories by slug and recreates the seeded threads/comments, so
re-seeding never duplicates them and keeps member-created categories.
Migrations: `prisma/migrations/03_forum/`, `prisma/migrations/04_forum_thread/`.

## Voting: 0 votes, per-member countdown, pagination

All petitions start at **0 votes** with status **INCOMPLETE** and the
option to vote (seed creates no votes; migration
`10_reset_petition_votes` clears existing votes and reopens every
petition Active on existing databases — run `npx prisma migrate
deploy`). There is no global voting close. The hour countdown
starts **per user once they vote**: within the configured window
(default **1 hour** from their first vote, `Vote.createdAt`) they
may change their vote and their status reads **COMPLETE**; after it
their status reads **CLOSED**, their buttons disable, and the vote
API refuses changes with 409. Members who have not voted can still
cast a first vote at any time. Changing sides does not restart the
countdown.

Admin > Petitions & Voting > **Voting close time** sets the default
per-member duration (minutes/hours/days); editing a petition sets
its own per-member duration. The legacy exact-close-time field no
longer closes voting for members who have not voted.

Vote-list pagination: **10 petitions per page**, and pagination
numbers only appear after the vote list exceeds 10 (the nav is
hidden while the list fits on one page).

## Zoom meetings

Scheduling a meeting in Admin > Board Meetings can create a real Zoom
meeting and give members a **Launch Zoom Meeting** button (admin meeting
cards/rows/detail and the public board-meetings page, opening the join URL
in a new tab). If Zoom is disabled, not configured, or the Zoom API fails,
the TownHall meeting is still saved, the admin sees a clear notice, and a
manually pasted Zoom join link (meeting form, "Manual Zoom join link")
works as the fallback.

### Setup (one time)

1. At [marketplace.zoom.us](https://marketplace.zoom.us) sign in with the
   cooperative's Zoom account, choose **Develop > Build App**, and create a
   **Server-to-Server OAuth** app (name it e.g. "TownHall").
2. On the app's **Scopes** step add the meeting scope:
   `meeting:write:admin` (account-level apps) or `meeting:write`
   (user-level), whichever Zoom offers for your app. No other scope is
   required; the connection test's optional `/users/me` check is
   best-effort and passes on token success alone.
3. Activate the app, then copy its **Account ID**, **Client ID**, and
   **Client Secret** from the app's credentials page. (These are your
   credentials — they are never in this codebase.)
4. In TownHall go to **Admin > Settings > Zoom Meetings**: turn on
   **Enable Zoom**, enter Account ID / Client ID / Client Secret, the
   **host email or Zoom user ID** that will host meetings (blank = the
   account owner, `me`), default duration and timezone, then
   **Save Zoom Settings**.
5. Click **Test Connection**. Success means TownHall obtained an OAuth
   token from `https://zoom.us/oauth/token`
   (`grant_type=account_credentials`). Fix any error it reports (wrong
   secret, missing scope, unknown host) before scheduling.
6. Schedule a meeting in **Admin > Board Meetings** with
   **Create Zoom meeting** checked. TownHall calls
   `POST https://api.zoom.us/v2/users/{host}/meetings` and stores
   `zoomMeetingId`, `zoomJoinUrl`, and `zoomStartUrl` on the meeting.
   Editing a meeting with the box checked retries creation if it has no
   Zoom meeting yet (it never creates a duplicate).

### Security

- Credentials live server-side only in the `ZoomConfig` table (singleton),
  deliberately **not** in `SiteSetting`, so the generic settings API can
  never return them (it also rejects zoom-secret keys as a backstop).
- The client secret is encrypted at rest with **AES-256-GCM**. Set
  `ZOOM_CONFIG_ENCRYPTION_KEY` in the server environment to a long random
  value (base64/hex 32 bytes, or any passphrase) before entering the
  secret in production. If it is unset, a weaker fallback key is derived
  from `DATABASE_URL` so local development works. Changing the key makes
  the stored secret undecryptable — re-enter it in Admin > Settings.
- The secret is **write-only**: no API returns it or its ciphertext, only
  `clientSecretSet` and a fixed mask (`••••••••`). Leaving the secret field
  blank on save keeps the stored secret. It is never logged; audit entries
  record field names/outcomes only.
- `zoomStartUrl` (the host link) is returned by admin meeting APIs only —
  the public `/api/meetings` payload has the join URL but never the start
  URL. Manual join links must be `https://` URLs.
- Zoom endpoints require the same admin role/permission checks as other
  admin APIs (`manage_settings` for config/test, `manage_meetings` for
  meeting creation).

### Testing without a Zoom account

```bash
npm run test:zoom          # unit tests, mocked Zoom API (success/failure/unconfigured)
node scripts/mock-zoom.mjs # mock Zoom server on 127.0.0.1:8799
ZOOM_OAUTH_BASE_URL=http://127.0.0.1:8799 \
ZOOM_API_BASE_URL=http://127.0.0.1:8799/v2 npm run dev
# Admin > Settings > Zoom: Account ID mock-account, Client ID mock-client,
# Client Secret mock-secret, host host@example.com
```

`ZOOM_OAUTH_BASE_URL` / `ZOOM_API_BASE_URL` exist only for that mock —
leave them unset in production so TownHall talks to `zoom.us` /
`api.zoom.us`. Schema: `prisma/migrations/05_zoom/` (`ZoomConfig` table +
`Meeting.zoomMeetingId/zoomJoinUrl/zoomStartUrl/manualZoomJoinUrl`);
existing databases need `npx prisma migrate deploy` (or `db:push`).


## Caveats

- **Email is wired** for notifications, broadcasts and password
  reset (HTML, logo header; SMTP env → sendmail → localhost;
  same-domain system email + Send test in Admin → Notifications; blank system email falls back to the administrator email). By default all email is delivered from the system email, unless Ticket System Settings defines its own From for ticket/form mail and the newsletter reply. There is still no email verification on
  registration and no SMS delivery.
- **2FA is real TOTP** (enrollment, sign-in challenge, single-use
  backup codes; see Security hardening below). Account-recovery
  email/SMS messages are not sent — backup codes are the recovery
  path, so keep them safe.
- **Roberts Rules assistant** (`board-meetings-roberts-rules-ai-assistant.html`)
  is the original template's static guide/wizard — it is not connected to an
  AI model.
- Seed passwords come from `SEED_ADMIN_PASSWORD` / `SEED_MEMBER_PASSWORD`
  (no defaults exist); sample content is for exploration — replace it
  before any public deployment.
- Policy page bodies are sample text managed via `/api/admin/policies/:slug`;
  have counsel review before publishing.

## Toggles (2026-12-11)

Every switch/checkbox toggle in the 29 public + 17 admin templates now flips,
persists to MySQL, reflects saved state on reload, and enforces where it
controls behaviour:

- **Notification preferences** (notifications.html, 10): one `UserSettings`
  field per toggle (`notifyNewPetitions` … `notifyMemberMentions`); delivery
  is gated by the recipient's preference, the matching admin notification
  template's enabled flag, and the Disable Notifications master toggle.
- **Privacy** (privacy-settings.html, 7 toggles + 3 radio groups): real
  name/email/location/website/biography/online-status/profile-comments each
  persist separately; profile, vote-history and member-message visibility
  store public/members-only/private. `/api/members/:id` enforces all of them.
- **Security** (security.html): login-notification checkbox and 2FA flag
  persist; login alerts create an in-app notification when the admin
  `login_alerts` site toggle is on.
- **Account deactivation** (4): deactivate creates a request, toggling off
  cancels it; hide-profile, disable-notifications and retain-contributions
  persist and reflect on reload.
- **Login** Remember me: 30-day vs 1-day session/cookie.
- **Member profile** Complete Profile checklist (3): manual state persists
  (`completePhoto/About/Tags`), falling back to real profile data.
- **Admin categories** (8): disabled categories disappear from public lists
  and block petition creation/voting in them.
- **Admin notification templates** (10, incl. new roadmap/project/mention):
  disabled templates block delivery. Broadcast Email/In-app channel
  checkboxes are honoured (Email channel sends HTML logo email from the system email in Admin → Notifications; blank system email falls back to the administrator email).
- **Admin policies** (4): unpublished policies 404 publicly.
- **Admin roles** (36): the permission matrix gates every admin API
  (ADMIN always passes; BOARD/MODERATOR/MEMBER need the allowed row).
- **Admin blog** Featured toggle + Publish/Unpublish persist and show
  publicly.
- **Admin settings** (7) + **admin security** (4): maintenance mode 503s
  non-admins (login stays reachable, admins bypass); submitted petitions are
  published immediately on the index/townhall pages (admins notified, can
  flag/close from the dashboard, which removes them from listings); comment moderation holds new comments
  PENDING until approved; new-petition/moderation alerts gate admin
  notifications; two-factor-required blocks admin APIs until 2FA is enabled.
  Weekly digest, trusted devices and account recovery persist but have no
  email/device/recovery backend to enforce yet.
- **Petition submit redirect**: submitting a petition saves it to the
  database, closes the modal, and redirects to its individual petition
  page (`/individual-petition-page.html?id=…`) populated with the submitted
  title/body/category/author. Listing cards link to the same page (title
  and "Read Full Vote" both open the individual petition page). TownHall
  sections are in descending order, newest first; the index petition
  listing is ordered by vote count descending (highest votes first,
  pagination starting on page 1), so a just-submitted 0-vote petition
  ranks by its votes on the index while still topping TownHall and
  opening on its own page after submit.
- **Temporary hero slides**: the seed includes three TEMPORARY featured
  blog posts ("Welcome to TownHall: Your Voice, Your Vote", "How Member
  Voting Shapes WebHosting.coop", "Inside Your Cooperative Server Hall")
  so the index hero slider has slides; each slide links to that post's
  blog page. Replace or delete them in Admin > Blog — the slider updates
  itself. Every blog post (listing, slider, related, admin View) links to
  its generated `/blog-post.html?slug=…` page; new posts get theirs
  automatically, and the admin create form's Featured checkbox puts a
  published post in the slider.
- **Featured image upload**: the admin blog create/edit form has a
  Featured Image file upload (JPG/PNG/GIF/WebP/AVIF, max 5 MB, validated
  by content). Files are stored in `public/uploads/blog/` with unique
  names and served at `/uploads/blog/<file>`; the saved image shows as
  the blog listing thumbnail, the index hero slider image and thumbnail,
  and the post page hero image. Posts without an upload keep their
  existing image. Note: uploaded files live on the server's disk — back
  up `public/uploads/` with the database, and on ephemeral/container
  hosting mount it as a persistent volume.
- PMS backlog/release row checkboxes and project task checkboxes are
  selection/status UI in the original templates; they flip natively and are
  not persisted.

Schema additions are in `prisma/migrations/01_toggles/migration.sql`
(`prisma db push` / `migrate deploy` applies them; re-seed adds the three
missing notification templates and security site settings).

## Account settings — 2026-12-13

Every control on the account-settings pages now loads, saves and
restores from MySQL (migration `11_account_settings_fields` — run
`npx prisma migrate deploy` on existing databases; no re-seed needed,
though the seed now sets usernames/country/language):

- **Account Settings** (account-settings.html): first/last name,
  username, About, website/GitHub/Facebook/X/LinkedIn/Reddit URLs,
  expert tags, email, phone, country and language (both selects have
  full option lists) save in one `PATCH /api/me/profile`; Cancel
  reverts every field including tags/selects/photo. Username
  (3-30 chars, letters/numbers/`.`/`_`/`-`) and email must be unique
  (409, shown inline); changing either changes the sign-in identity —
  both email and username are accepted at member and admin login.
  Phone/country/language are private: they never appear on
  `/api/members/:id` except country surfacing as the profile location
  when Display Location is on and no location is set. Username is
  public; the GitHub URL is gated by Display Website like the other
  social links and shows on the member profile.
- **Profile photo**: Change Photo uploads for real
  (`POST /api/me/avatar`, JPG/PNG/GIF/WebP/AVIF, 5 MB,
  content-signature checked like the blog/theme uploads), stored in
  `public/uploads/avatar/`, served at `/uploads/avatar/<file>`, saved
  on `User.avatar`, replaced uploads deleted, and reflected in the
  header account button and member profile. On ephemeral/container
  hosting mount `public/uploads/` as a persistent volume and back it
  up with the database.
- **Security** (security.html): login notifications, active
  sessions / trusted devices / login history (removing a device
  revokes that session; Sign Out All Devices revokes the rest),
  change password (wrong current password rejected; other sessions
  revoked, current kept), 2FA preference flag (honest copy/toasts —
  sign-in verification is **not** active, entered codes are not
  verified), and Account Recovery: recovery type
  (Email/SMS/Backup codes), recovery email/phone and the
  notifications toggle persist and restore; **Generate Recovery
  Codes** creates 10 backup codes shown once in the modal, stored
  only as sha256 hashes (`RecoveryCode` table), and regenerating
  invalidates the previous set. Email/SMS recovery delivery is not
  wired until mail/messaging are connected.
- **Notifications / Privacy / Deactivation**: the 10 notification
  toggles, 7 privacy toggles + 3 visibility radios, and the 4
  deactivation toggles persist and restore; delete confirms create a
  deactivation request and the Temporarily Deactivate toggle reflects
  a pending request on reload (toggling it off cancels the request).

Tests: `npm run test:account-settings` (stubbed-Prisma route tests)
and the Chrome harness
`~/workspace/mobile-check/account-settings-app-2026-12-13.js`
(real templates + wiring, stateful stubbed APIs, save/reload-restore
for every control).

## Blog sidebar tabs + featured image — 2026-12-13
Right "Blog Posts" Featured/Recent tabs render through the same item
markup (96x64 featured image, same links); Featured = featured posts
from the API, Recent = newest published, both newest first; authored
sidebar markup matches the featured set on first paint. Blog page
slider has no thumbnail strip (dots only); blog post pages show only
that post's featured image — no slider thumbnails/chevrons. Home hero
is exactly 7 slides + 7 thumbnails (featured set deduped by
slug/image/title; rebuild replaces nodes in place, never appends
clones).

## Home slider limit 7 — 2026-12-13
Homepage hero slider is capped at 7 slides + 7 thumbnails in code
(public/js/app-wiring.js rebuildSlider + public/js/site.js),
superseding the earlier 14 cap on the home page; with more than 7
featured posts only the 7 most recent show on the home page. Blog
page featured slider keeps its 14 cap.

## Blog-post placeholder flash fix — 2026-12-13
Blog post featured image, title and breadcrumb are authored hidden
(`data-hydrate-hide`, `visibility:hidden` so layout is preserved, with
a `<noscript>` fallback) until app-wiring sets that post's own
image/title from the API and the image can paint (decode wait bounded
at 1.2s; 6s safety reveal if the API never answers). Clicking a home
hero slide no longer briefly shows slide 1's image/title.

## Home slider maximum 14 — 2026-12-13
Homepage slider extended to max 14 slides/thumbnails, only actual
featured posts (7 featured = 7 slides, no empty slides past 7);
thumbnail strip shows max 7 at once and slides to reveal extras.
Supersedes the brief 7-slide home cap above.

## Admin blog post creation — 2026-12-13
Verified end-to-end in Chrome: Admin → Blog Posts → New Post (title,
body, category, excerpt, Featured toggle, featured-image upload)
creates a post that appears in the admin list, blog listing and its
`/blog-post.html?slug=…` page; featured posts join the home hero and
blog featured sliders newest-first with the uploaded image as slide,
thumbnail, listing and post-page image. The form now defaults to
**Published** (Draft/Scheduled remain selectable and stay off the
public site; the create API likewise defaults to PUBLISHED and
rejects an invalid status with 400). Slugs are generated from the
title and uniquified with `-2`, `-3`, …; empty title/body are
rejected in the form and by the API; creating/uploading requires the
`publish_blog_posts` admin permission (member 403, signed-out 401).
Blog API responses include the real comment count, shown in the
admin list and blog slider meta. Existing databases need no
migration or re-seed for this round.

## Petition approvals + vote status (2026-12-13)

Admin → Petitions lists petitions **most recent first**
(`createdAt desc, id desc`; overview Pending Approvals likewise).
**Approve** (pending/flagged/closed → ACTIVE) persists in the
database, the button becomes **Mark Passed** once Active and
disappears once Passed (APPROVED), and the petition joins the public
listings (TownHall newest first, index highest vote count first;
pending/flagged/closed stay out, and voting on a flagged petition is
rejected). Vote status: an approved petition shows **INCOMPLETE**
(grey) until the signed-in user votes, then **COMPLETE** on the blue
strip — persisted per user in the Vote table (`myVote`), so it
survives reload and differs per account. No migration or re-seed
needed for this round.

The petitions **Close** button is now **Delete**: it asks for
confirmation, deletes the petition, and the admin/public lists update
(static: persisted in the browser store; app: `DELETE
/api/admin/petitions/:id`, audit-logged).

## Blog comments per page (2026-12-13)

The blog post page Comments section has a **Comments per page**
dropdown (5 / 10 / 20 / 50, default 5). Choosing a value
re-paginates immediately from page 1 using that server page size
(`/api/comments?limit=…`); the choice persists in the browser's
localStorage (`townhall.blogCommentsPerPage`). No migration needed.
- Meetings page: completed meetings with minutes in the database show a **Minutes Published** link opening a Meeting Minutes modal with the real minutes, Download (.txt) and Print (minutes only) buttons; meetings without minutes don't show the link.

## Admin Board Meetings Edit button — 2026-12-13

Admin → Board Meetings: every entry now has a plain **Edit** button —
upcoming meeting cards (renamed from "Edit Agenda") and past-meeting
rows alike (past rows keep their separate **Edit Minutes**, View,
Publish Minutes and Zoom launch actions). Edit opens the meeting form
prefilled from the database record (title, date, time, location,
agenda, manual Zoom link / existing Zoom state) for past meetings too,
and saving PATCHes `/api/admin/meetings/:id`, reloads the admin list,
and is reflected on the public meetings page (`/api/meetings`). The
form never sends minutes/status/attendance, and the PATCH endpoint
only updates fields present, so editing a past meeting does not
clobber its minutes, published state or attendance; "Create Zoom
meeting" is left unchecked when editing a past/completed meeting so
an edit cannot spawn a Zoom meeting for it (tick it deliberately to
retry creation). No schema change, migration or re-seed needed.
The Past Meetings table no longer has Attendance or Motions columns —
it is Meeting / Date / Minutes / Actions only (the Motions Passed and
Avg Attendance stat cards above the table remain).
The Roberts Rules AI Assistant section was removed from Admin → Board
Meetings (no admin nav/page/link to it remains; the public
`board-meetings-roberts-rules-ai-assistant.html` page is untouched).

Upcoming-meeting cards in Admin → Board Meetings show a single
**Join Meeting** action only when the meeting has a Zoom/manual join
URL: it opens that URL in a new tab (replacing the separate Launch
Zoom button on cards; past rows keep Launch Zoom). With no join link
the button is omitted entirely.

## Admin topbar bell + user menu — 2026-12-13

The admin topbar bell no longer links to the public notifications
page: on every admin page it opens a **Recent admin actions**
dropdown (newest first, up to 10) fed by
`GET /api/admin/security/audit?recent=1&limit=10` — a sanitized,
admin-role-gated view of the audit log returning only actor name,
action, target and time (no details, IP addresses or emails; the
full audit log still requires `manage_settings`). Loading, empty and
error states are shown in the dropdown, with a **View all in
Security & Audit** link; Escape/outside click closes it. The sidebar
Notifications link is unchanged. The topbar user name/avatar likewise
opens an account menu showing the signed-in user with **Log out**,
which POSTs `/api/auth/logout` (session destroyed server-side) and
redirects to `/login.html`.

## Reports & Analytics fix + Print — 2026-12-13

`GET /api/admin/reports` now also returns `stats` (votes this month,
new members this month, petition approval rate with passed/total,
meeting attendance as the GOING share of RSVPs) and
`petitionActivity` (created vs. resolved, last 6 months), so the
stat cards and Petition Activity chart show real figures instead of
all-time totals. If the reports API is unreachable the page keeps
the authored sample stats/charts with a toast instead of blanking,
and the wiring creates a chart if the initial Chart.js render was
missed. The Petition Activity card also has a **Print** button
beside Export CSV/PDF, opening a print window with the stat cards,
both chart images and Top Petitions only.

## Releases admin + ticket links — 2026-12-13

Admin → PMS → Releases rows now have **Edit** and **Delete** actions
(the wiring adds the Actions column; the template is unchanged).
Edit prefills the release form (version/date/status/notes, heading and
submit switch to Edit Release / Save Changes, with Cancel) and saving
PATCHes `/api/admin/pms {type:"release", id, …}`; Delete confirms, then
DELETEs the same endpoint. Create, edit, delete and status-pill cycling
all reload the admin list and are reflected on the public releases page
(name, date, status label and notes render from `GET /api/pms`; zero
releases shows a "No releases yet" empty state instead of the authored
sections, and a release with no issues still gets its section).
Ticket numbers on the public releases page are the backlog key
`BKL-<id>` (as on the backlog page; `PRO-<id>` only for project
stand-ins when there is no backlog) and link to the ticket's individual
project page: `project-management-individual-page.html?id=<projectId>&ticket=BKL-<id>`,
which shows the ticket in the detail box. A backlog item with no
project links as `?ticket=BKL-<id>` alone; that page resolves the
ticket, opens its project if one has since been linked, and otherwise
renders the ticket itself ("Not linked to a project yet"). No schema
change or migration.

Admin → Template → Navigation (2026-12-13): the primary navigation
links (desktop header + mobile menu) and the footer links can be added, removed, edited
(label + URL) and reordered in `admin/navigation.html`. Links persist
in the database (`SiteSetting` keys `primary_navigation` / `footer_navigation`, validated by
`/api/admin/navigation`, manage_settings-gated) and are applied
server-side to every public page; until an admin saves, the authored
default links (Home, TownHall, Blog, Meetings, Forums, Projects) are
served untouched. Reset deletes the saved links. No migration needed.

## Admin Template > Header & Footer — 2026-12-13

Admin sidebar TEMPLATE section gains **Header & Footer**
(`admin/header-footer.html`, after Navigation; link authored into every
admin template). Picking a card applies immediately and persists in
the `SiteSetting` table (key `header_footer_layout`, JSON — no schema
change/migration): Header — Logo Left + Nav Right (default),
Centered Logo, Stacked (full-width brand nav bar), Logo Right + Nav
Left; Navigation — Horizontal (default), Centered, Pills, Spread;
Footer — Standard (default, authored), Columns, Centered, Minimal.
Validated/audited via `GET|PATCH|DELETE /api/admin/header-footer`
(`manage_settings`); the generic settings endpoint refuses
`header_footer*` keys. Layouts are injected server-side
(`lib/header-footer.ts`) on public pages only, compose with Styles
logo/colours and Navigation links, and inject nothing at the defaults
(authored pages unchanged). The same page has a Copyright Name input
(default `TownHall`, stored in the same JSON as `companyName` for
back-compat, validated 1–80 chars/no markup): saving it marks it
explicit (`companyNameExplicit`, like `coloursExplicit`) and replaces
only the name in the footer copyright line (`Copyright © 2026 <name>`)
server-side on every public page, including standalone login/legal
footers, in every vertical theme. Untouched, the footer shows
TownHall (Default) / City of Riverton (Civil); legacy stored
non-default names count as explicit. Reset to Default clears the row
(layouts and copyright name). The standalone login page
keeps its own header/footer layout.

- **What is TownHall? (2026-12-13):** the "What is TownHall?" link was removed from the `/login.html` header (desktop + mobile menu; "How TownHall Works" and "Join Now" remain). New public `/what-is-townhall.html` (alias `/what-is-townhall`) carries the full logged-in content (voting petitions hydrated from the database, Monthly Board Meetings, Flexible Roadmap, The New WebHosting.coop) with no session required — it is not in the member-only set, so non-sessioned visitors and logged-in members see the same content.
- **What is TownHall? login chrome (2026-12-13):** `/what-is-townhall.html` is its own new page copying the How TownHall Works content, framed by the login page header + footer for non-sessioned visitors (not the logged-in top bar/main nav/site footer). The "How TownHall Works" link on login/register/forgot/reset (desktop + mobile) points to `/what-is-townhall.html`; logged-in pages keep linking to `/how-townhall-works.html`. Server-side Navigation/Header-&-Footer rewrites skip standalone auth/what-is pages.
- **Public legal pages (2026-12-13):** new non-sessioned `/privacy-public.html`, `/terms-of-service-public.html` and `/cookie-policy-public.html` (bare aliases accepted) copy the sessioned policy content — including database policy hydration via the same `/api/policies/<slug>` — framed by the login page header + footer with no blue sub-header/hero or breadcrumbs. Legal links on login/register/forgot/reset/what-is/admin-login point to the public pages; logged-in pages keep linking to the sessioned pages. Server-side Navigation/Header-&-Footer rewrites skip these standalone pages. The reset-password page right image is vertically centered against the form column (measured delta ~0px at 1280px); the forgot page has no “Already have a reset code?” link.
- **Social sign-in buttons removed (2026-12-13):** "Login with Google" / "Login with Apple" buttons and the "or" divider removed from `/login.html` entirely; email/password + Join Now remain. No OAuth routes/credentials.
- **login/register image centering (2026-12-13):** right-hand illustration vertically centered against the left column on `login.html` and `register.html` (`md:items-center`); register page left side compacted to match login (smaller header/title, tighter spacing, smaller inputs/button).

- 2026-12-13: Account Settings social URLs (Facebook, X, LinkedIn, Reddit) stored on the user record (migration `09_user_social_urls`; existing DBs need `npx prisma migrate deploy`) and shown as icons on the member profile. No Myspace share button exists in this build.
- 2026-12-13: Sessioned voting — petition votes (API, 401 unauthenticated), comment votes and forum star/Helpful votes require a signed-in session; non-sessioned visitors get a "Please log in to vote" prompt (Log In returns via /login.html?reason=vote&next=…) and counts/status do not move. Vote clicks are intercepted in capture phase so template handlers cannot paint local-only votes on authored rows.
- 2026-12-13: Forums Add a New Category is visible only to users with the moderate permission (`moderate_comments` in the role matrix — seeded BOARD/MODERATOR) and admins (ADMIN always passes). Server injects `user.canAddForumCategory` on forum.html, the link is hidden in the template until wiring unhides it, and `POST /api/forum/categories` returns 403 without the permission.

## Admin Template > Theme — 2026-12-13

Admin sidebar TEMPLATE section gains **Theme** (`admin/theme.html`,
after Header & Footer; link authored into every admin template, with
an image icon). Per area — top bar, hero slider, footer, sub page header — choose:
Default Image (template as drawn), Upload Image (new background
picture), Solid Color or Gradient (from/to + direction) with no
background image, or No Background (transparent). Live preview per
area, Save & Apply, Reset This Area, Reset to Default. Persisted in
`SiteSetting` (key `theme_backgrounds`, JSON — no migration) via
validated/audited `GET|PATCH|DELETE /api/admin/theme`
(`manage_settings`; generic settings endpoint refuses
`theme_background*` keys). Uploads: `POST /api/admin/theme/upload`
(multipart file+area, JPG/PNG/GIF/WebP/AVIF, 5 MB, signature-checked)
to `public/uploads/theme/`, served by `app/uploads/theme/[file]`
(needs a persistent volume on container hosting; back up with the
DB; replaced/reset uploads are deleted). Backgrounds are injected
server-side (`lib/theme-backgrounds.ts`) on public pages after
Styles/Navigation/Header & Footer, and inject nothing at the
defaults.

## Admin Settings > Styles — primary + footer logos — 2026-12-13

> Superseded: logos now live on their own Admin → Template → **Logo**
> page (primary + footer); Template → **Styles** holds only Colour
> Scheme and Site Font, and the admin panel logo is permanent. The
> upload/storage details below still apply.

Admin > Settings > **Styles** has two independent logo uploads, each with
its own preview (the footer preview sits on a dark tile like the real
footer), Upload and Remove buttons: **Primary Logo** (site header + admin
sidebar) and **Footer Logo** (site footer only — e.g. a light version for
the dark footer). The footer uses its own logo when one is set and falls
back to the primary logo (then the authored defaults) when it is not, so
existing saved settings without a footer logo behave exactly as before.
Removing the footer logo does not touch the primary logo or colours (and
vice versa); **Reset to Default** clears both logos and the colours.
Both logos share the same rules — JPG/PNG/GIF/WebP/AVIF/SVG, 5 MB max,
validated by content signature with SVGs screened for scripts/external
references — via `POST /api/admin/styles/logo` (multipart `file` +
`target=primary|footer`, default primary) and
`DELETE /api/admin/styles/logo?target=primary|footer`
(`manage_settings`-gated, audited). URLs persist as `logoUrl` /
`footerLogoUrl` in the existing `style_settings` SiteSetting JSON (no
schema change/migration; older rows sanitize to `footerLogoUrl: null`)
and are applied server-side on every template page (`lib/styles.ts`:
footer `logo-footer.svg` sources get the footer/primary logo, header/
admin sources get the primary logo). Files land in
`public/uploads/logo/` (`logo-…` / `logo-footer-…`), served by
`app/uploads/logo/[file]`; replaced/removed/reset uploads are deleted.
On ephemeral/container hosting mount `public/uploads/` as a persistent
volume and back it up with the database, or uploaded logos will be lost
on redeploy.

## Blog WYSIWYG editor — 2026-12-13

Admin > Blog Posts > New Post / Edit: the Body field is a
dependency-free contenteditable editor (toolbar authored in
`templates/admin/blog.html`, behaviour in `public/js/admin-wiring.js`)
with bold/italic/underline, H2/H3/paragraph, bulleted/numbered lists,
quote, link (Ctrl+K), clear formatting and undo/redo. It syncs
sanitized HTML into the hidden `post-body-input` field the form
already submitted; pasted/dropped content is sanitized before it
lands in the editor (`public/js/blog-html.js`).

Bodies are stored as HTML. The server allowlist-sanitizes on blog
create/update (`lib/sanitize-html.ts`, no new dependency): only
p/br/strong/em/u/s/h2–h4/ul/ol/li/blockquote/a/code/pre survive,
links keep only http/https/mailto/tel/relative hrefs (external links
gain `rel="noopener noreferrer" target="_blank"`), and scripts,
event handlers, `javascript:`/`data:` URLs, iframes and styles are
stripped. The public post page re-sanitizes before rendering
(`renderBlogBody` in `public/js/app-wiring.js`) as defense in depth.
Older plain-text (seeded) bodies still render as escaped paragraphs
(blank line = paragraph, `**bold**` kept) and load into the editor
as paragraphs, saving back as HTML. A blank excerpt now falls back
to the body's visible text, not raw markup. No schema change.
Tests: `npm run test:sanitize-html`.

## Blog modal expand + resizable editor — 2026-12-13

Admin > Blog Posts > New Post / Edit: an expand icon button beside
Close at the top of the modal toggles it to full screen (icon/label
switch to Exit full screen; Escape or closing resets to normal
size). The Body WYSIWYG editor is drag-resizable taller via its
bottom-right handle (`resize:vertical`) and starts taller (45vh)
full screen; the Excerpt textarea is resizable too. Verified
headless Chrome (blog-modal-expand-2026-12-13.js, ALL PASS).

## TinyMCE blog editor — 2026-12-13

The Add/Edit Blog Post modal body editor is now self-hosted TinyMCE
7.9.3 (GPL, `license_key: "gpl"` — no API key, no CDN), vendored under
`public/js/vendor/tinymce/` (also declared in `package.json`
dependencies) with the wrapper in `public/js/tinymce-blog-editor.js`,
wired from `public/js/admin-wiring.js`. It replaces the
dependency-free contenteditable editor. Toolbar: undo/redo, blocks,
bold/italic/underline/strikethrough, lists, link/unlink, clear
formatting, search/replace, preview, source code and word count;
drag-resizable via the status-bar handle, and the modal expand icon
grows it with the full-screen panel. Output is allowlist-sanitized
client-side (`public/js/blog-html.js`) into the hidden field and
re-sanitized server-side on save (`lib/sanitize-html.ts`). If TinyMCE
fails to load, a plain textarea fallback is shown and sanitized the
same way.

**All free options (2026-12-13):** menubar plus every feasible GPL plugin enabled (accordion, anchor, charmap, codesample, directionality, emoticons, fullscreen, help, image, insertdatetime, media, nonbreaking, pagebreak, quickbars, table, visualblocks/visualchars, etc.) with fonts/colors/alignment; client+server sanitizer allowlists expanded safely (filtered styles, tables, figures, safe img/video, YouTube-nocookie/Vimeo sandboxed embeds only). Premium plugins and save/autosave/autoresize/importcss excluded.

**Admin Styles — site-wide font (2026-12-13):** Settings > Styles has a
Site Font picker (14 previewed choices, Poppins default). Saved as `font`
in the `style_settings` SiteSetting via `PATCH /api/admin/styles`
`{font:"<id>"}` (no migration); non-default fonts inject a Google Fonts
stylesheet + `--font-sans` override server-side on every template page.
Reset to Default restores Poppins with the logos/colours.

## Complete Profile 10 steps (2026-12-13)
Member profile "Complete Profile" lists all 10 steps (Create Username,
Select Profile URL, Upload Profile Photo, Upload Cover Photo, Write About
Description, Upload About Video, Write Experience Paragraph, Add Subject
Matter Expert Tags, Add Current Occupation, Add Photos For Photo Gallery),
10% each, each opening a modal; saving checks the box, updates the
ring/percentage and reflects the data on the profile. At 10/10 the whole
section is removed. Persisted in MySQL: migration
`12_complete_profile_fields` (existing DBs need `npx prisma migrate
deploy`) adds `profileUrl` (unique), `coverPhoto`, `aboutVideo`,
`experienceParagraph`, `expertTags`, `galleryPhotos` to `User`; text steps
save via `PATCH /api/me/profile`, photo via `POST /api/me/avatar`,
cover/gallery/video via `POST /api/me/profile-media` (images 5 MB,
video MP4/WebM/MOV 50 MB, signature-checked) into
`public/uploads/profile/` (persistent volume on container hosting).

About section hidden until completed (2026-12-13): the profile
"About Brian" section is authored hidden with no text and only
appears, showing the saved bio, once the Write About Description
step is completed (no fallback sentence for members without a bio).

Profile headline under the name (2026-12-13): saving Complete Profile
steps updates the text underneath the person's name immediately —
@username and current occupation in the headline, plus the
profile URL line (the "Expert in: ..." tags line was removed
2026-12-13; Subject Matter Expert Tags still fill the
Experience section skill list) — and it is repainted from the
saved database fields on reload. No About text is shown under the username/name;
the About description only appears in the main About section.

Add Skill replaces Subject Matter Expert Tags (2026-12-18): Complete
Profile step 8 is now **Add Skill** (skill, level, optional years,
optional more skills; current skills removable in the same modal),
the same form as **+ Add Skill** in the Experience section — both
save to the existing `expertTags` column (no migration; `PATCH
/api/me/profile` accepts `skills` or the legacy `expertTags` key)
and fill the Experience skill list. Account Settings **Skills**
edits the same list (it no longer writes the separate `experience`
comma list; a legacy comma list there is read as skills until the
next save). Find an Expert search and the Subject Expert
shield/link match against skill names (level/years suffixes are
not matched). The profile templates also load
`js/member-profile.js` again (ring/percentage, member-link modal),
which the Next.js templates had omitted.

## Blog comments, gallery lightbox, About video + portfolio (2026-12-13)
Posting a blog comment shows it below the composer immediately with
its content, author, vote count, INCOMPLETE/COMPLETE strip and thumbs
up/down voting options (visible on mobile too). When comment
moderation holds it as PENDING, the author still sees their own
comment with a "Pending moderation" badge (GET /api/comments and the
blog detail API return approved comments plus the signed-in author's
own pending ones; other members never see pending comments).
Right-rail Photo Gallery photos open a full-screen lightbox with a
large X close button, prev/next, counter, Escape/backdrop close. The
About Brian video card shows an "About video coming soon"
placeholder until an About video is uploaded in Complete Profile.
Complete Profile gains step 11, Add Portfolio Link (11 steps total);
the Portfolio link is hidden until entered there. Migration
`13_portfolio_url` adds `portfolioUrl` to `User` (existing DBs need
`npx prisma migrate deploy`); saved via `PATCH /api/me/profile`
(URL-validated) and exposed on the member profile gated like the
website link.

Cover upload checked 2026-12-13 with a real JPEG via Update Cover
Image (multipart `kind=cover` to `/api/me/profile-media`, signature-
validated, 5 MB max, stored in `public/uploads/profile/`). The Write
Experience Paragraph textarea now opens empty by default (never
pre-filled; a saved paragraph stays until a new one is saved). The
Add Current Occupation modal gains an optional Portfolio URL field,
saved with the occupation via `PATCH /api/me/profile`
(`portfolioUrl`); saving it shows the Portfolio link and checks
step 11, clearing it hides the link again.
The Write Experience Paragraph modal also gains an optional GitHub
URL field, saved with the paragraph via `PATCH /api/me/profile`
(`githubUrl`, existing column — no new migration): saving it shows a
GitHub icon with the social links on the profile (hidden until
entered, removed when cleared). Leaving the empty textarea blank
keeps the saved paragraph.

- Profile photo propagation (2026-12-13): uploading a profile photo in Complete Profile updates the main profile photo, header avatar, and own comment avatars immediately (stale comment payloads cannot repaint the old photo). Cover upload verified the same round.
- Experience skills emptied (2026-12-13): the right-rail Experience card skill list starts empty (authored template skills removed from all profile templates; app no longer derives skills from the experience paragraph); skills appear only from saved expert tags (placeholder "No skills added yet." meanwhile) / + Add Skill.
- About first name dynamic (2026-12-13): "About <first name>" headings (main section + right-rail video card, all profile templates), their tooltip aria labels and the About video modal use the member's first name (own profile and other members) instead of hard-coded Brian.

## Gallery multi-upload + Occupation placeholder/logo (2026-12-13)
Add Photos For Photo Gallery accepts multiple photos at once (previews +
"N photos selected" count, up to 24, one POST per photo). Occupation card
shows "No occupation added yet." and a "No company logo uploaded yet"
placeholder until entered in Complete Profile; the Add Current Occupation
modal has an optional Company logo upload (profile-media kind=companyLogo)
shown in the Occupation section. Existing DBs need
`npx prisma migrate deploy` (migration 14_company_logo).

## Experience paragraph in Experience tab (2026-12-13)
Saving Write Experience Paragraph (any length, short text included)
now shows the saved `experienceParagraph` in the right-rail
Experience card and as the Professional Summary in the Experience
tab panel / standalone Experience page; app-wiring no longer falls
back to bio/seeded experience when a paragraph is saved. No migration.


## Security hardening (2026-12-16)

- Real TOTP two-factor: enroll from Account Settings → Security; sign-in
  (member and admin) asks for the authenticator code, backup recovery
  codes are single-use. Set `TOTP_ENCRYPTION_KEY` (or reuse
  `ZOOM_CONFIG_ENCRYPTION_KEY`) in production. Existing databases need
  `npx prisma migrate deploy` (migration `16_security_hardening`).
- Only ADMIN can create/promote admin-panel accounts or change the role
  permission matrix; members cannot be granted admin permissions.
- Same-origin (CSRF) checks on mutations, security headers/CSP, rate
  limits on auth/posting/uploads, body/upload size caps, allowlist
  sanitization for blog and policy HTML, CSV formula neutralization.
- Installer: token is exchanged for an HttpOnly cookie (24 hours)
  and stripped from the URL; the token itself is reusable until the
  app is restarted, and with it the install status can still be read
  after locking. Installer APIs are dead once either `install.lock`
  or `.townhall-installed` exists (both markers are written and
  honoured by the graphical and CLI installers); seed passwords are
  removed from `.env` after seeding.
- The static site is a browser-local demo only — its sign-in is not
  real authentication. Deploy the Next.js app for real accounts.
- Registration is still instant (no email verification yet, though
  notification/password-reset email is wired), so voting integrity
  relies on rate limits and admin moderation until email
  verification is added.

## Admin CONTENT > About Us + per-page faded backgrounds (2026-12-18)

- Admin sidebar **CONTENT** gains **About Us** (info icon, after Blog
  Posts, on every admin page): `templates/admin/about-us.html`
  customizes the whole public About page — title/meta/share image,
  hero, breadcrumb, intro + video (YouTube URL or uploaded
  MP4/WebM/MOV ≤50 MB, or none), press logo marquee (5 replaceable
  logos, uniform size box, seamless CSS scroll like the promo index,
  pauses on hover, stops for reduced motion), every content
  section (heading/body/bullets-or-features/image+alt), closing
  panel + CTA — each section with a show/hide toggle, per-image/logo
  upload + reset, per-section reset, and whole-page reset.
  Persisted server-side as SiteSetting `about_page` via the validated
  `GET/PATCH/DELETE /api/admin/about-page` + `POST
  /api/admin/about-page/upload` (manage_settings; generic settings
  endpoint refuses the key; uploads in `public/uploads/about/`,
  served Range-capable by `app/uploads/about/[file]`). Applied
  server-side after the civil pass: changed fields win in both
  themes (marked `data-vertical-keep`), defaults keep each theme's
  wording/imagery. No migration.
- Admin **Template > Theme** gains **Per-Page Faded Backgrounds**:
  every public page (41) has an upload + toggle + reset row; the
  image is auto-faded behind that page's hero/header band (top bar /
  light page background on band-less pages), same treatment on all
  pages, both themes, winning over the site-wide hero/sub-page
  backgrounds for that page. Persisted as SiteSetting
  `page_backgrounds` via validated `/api/admin/page-backgrounds`
  (+ `/upload`; files in `public/uploads/theme/page-bg-…`). Toggle
  off keeps the upload stored; reset removes it. No migration.
- Tests: `npm run test:about-page`, `npm run test:page-backgrounds`.

## Installer, theme and admin updates (2026-12-18)

- **Civil & Local Government theme** (City of Riverton) alongside
  Current / Default in Template → Theme, each with a default colour
  scheme applied on switch: Default TownHall Blue `#2e7cc0` /
  `#f59e0b`, Civil `#1b5e43` / `#b9975b`.
- **Template → Logo** is its own page (primary + footer uploads);
  Template → Styles is Colour Scheme + Site Font only; the admin
  logo is permanent.
- **Content → About Us** admin page edits the whole public About
  page (see the dated section above).
- **System email**: by default all TownHall email (notifications, broadcasts, password reset, test emails, and ticket/form mail and the newsletter reply unless Ticket System Settings defines its own From) is delivered from the system email in Admin → Notifications (HTML logo emails; SMTP env → sendmail → localhost; the CLI installer defaults a blank system email to `notifications@<domain>`, the graphical wizard makes the administrator email the system email when it is left blank; same-domain address + Send test there; the From address is never blank).
- **Overview**: Statistic + Timeframe dropdowns (per-period counts),
  Download XLS and Print.
- **TinyMCE thread editor**: forum Write a New Thread uses the same
  self-hosted TinyMCE editor as the blog editor.
- **Hamburger rail**: desktop hamburger collapses the admin sidebar
  to an icon rail; phones get a slide-in sidebar.
- **16 tutorials**: Support and Admin → Documentation carry 16
  narrated, captioned video tutorials (one per guide section).
- **Installer**: graphical + CLI both create the administrator even
  with no demo data; the wizard requires an explicit demo-data
  yes/no (yes also needs the wipe-confirmation checkbox) and a
  non-interactive CLI run seeds only with `--demo-data yes`; a blank
  member password is generated — not shown/not recoverable in the
  graphical installer (reset `emily.chen` in Admin → Members),
  printed once by the CLI installers; Node 18.18+ except 19.0–19.7;
  the database is created if missing when the user has permission
  (otherwise create it in the hosting panel first); the token is
  reusable until the app restarts (24-hour cookie; status readable
  after locking with the token); `install.lock` +
  `.townhall-installed` both written/guarded by both installers;
  `APP_URL` written from the domain; graphical build mandatory;
  MySQL 8 / MariaDB 10.4+; separate Zoom/TOTP keys; seed passwords
  scrubbed from `.env` after install.

### Deep security audit 2026-12-22

- Email verification: new registrations, admin-created members and
  email changes send a single-use 24-hour verification link
  (link redirects to the login page); sign-in still works immediately, but an
  unverified address no longer claims support tickets by email match
  (account-linked tickets are unaffected; existing accounts are
  grandfathered as verified by migration 24).
- Anonymous support-ticket replies require the private reply token
  from the ticket email (`{reply_url}` / `{reply_token}` template
  variables); signed-in owners reply as before.
- Admin-panel hierarchy: a non-ADMIN with member management can no
  longer modify, reset the password of, deactivate or revoke the
  sessions of another ADMIN/BOARD/MODERATOR account, and the last
  active ADMIN cannot be deactivated.
- Login rate limiting counts failed attempts per identity (shared by
  member/admin sign-in, cleared on success); successful sign-ins can
  no longer lock an account.
- Password reset verifies the email, invalidates other reset links
  and deletes recovery codes; TOTP enroll/disable codes are
  replay-guarded and disabling 2FA revokes other sessions.
- Voting honours the admin close override and petition deadline for
  first-time voters too; Display Real Name off is honoured in public
  author names; hidden/suspended profile data, flagged petitions and
  future-dated posts are no longer exposed by direct API reads.
- Avatar/profile image uploads strip EXIF/XMP/text metadata.
- Installer: standalone wizard binds loopback by default, database
  TLS is on by default in the wizard, `package-lock.json` is
  required (no `npm install` fallback), secrets are kept out of
  package-install/build child environments, `.env` is written after
  `npm ci`, install locks are owner-tokened, and the generated
  systemd unit binds loopback, never runs as root, and is sandboxed.
  CLI installers reject database passwords passed as parameters.

## Marketplace templates/plugins + API key activation (2026-12-25)

Admin sidebar **TEMPLATES** (All Templates / Upload Template /
Purchase Templates) and **PLUGINS** (All Plugins / Upload Plugin /
Purchase Plugins); Purchase opens https://marketplace.townhall.software
in a new window. Traditional licensing only:

1. Purchase the template/plugin on the central Marketplace.
2. Copy the **API key** shown for the purchase and download the
   package ZIP alone. The API key is never inside the ZIP (a package
   containing `API-KEY.txt` is rejected), and there is no
   download/print/upload API key flow.
3. Upload the package ZIP here in the TownHall admin — uploads exist
   only here, never in the Marketplace. The ZIP (50 MB max) is
   validated (zip-slip paths, symlinks, encryption, entry/unpacked
   size, `product.json` manifest `slug`/`kind`/`version`; manifest
   kind must match the Templates/Plugins section) and stored in
   private `storage/marketplace-packages/` (outside `public/`,
   `TOWNHALL_PACKAGE_STORAGE_DIR` overrides). Package code is not
   extracted or executed by the licensing layer.
4. Paste the API key into the product's **API key** field and click
   **Activate**. The API key is verified with the central Marketplace
   (`POST {MARKETPLACE_API_URL}/api/licenses/verify`, default
   `https://marketplace.townhall.software`, 8s timeout) with the
   product slug + kind, so a template API key cannot activate a
   plugin and vice versa; an API key already bound to another
   installed product is also rejected. Only `sha256(API key)` + its
   last 4 characters are stored. If the Marketplace is unreachable,
   nothing is activated and the admin sees an honest error — success
   is never faked. **Deactivate** switches a product off; paste the
   API key again to re-activate (re-verified). Re-uploading a product
   replaces the package and requires activation again.

Browsing the Marketplace (December 27, 2026): the catalog lists 96
products — 48 templates and 48 plugins. Each template page shows
eight lightbox screenshot thumbnails (Featured, Home, TownHall,
Blog, Meetings, Forums, Projects, Mobile), a hero **Demo** button
and one **Write a Review** button. Template explainer videos have
no closed captions (transcripts are kept); plugin videos keep
captions. A template package ZIP holds 18 files (six pages,
stylesheet and photos).

Existing databases need migrations `25_marketplace_licensing` and `26_plugin_runtime`
(`npx prisma migrate deploy`, then `npx prisma generate` and rebuild/restart). Demo verification is opt-in only
(`MARKETPLACE_LICENSE_MODE=demo`, demo API keys
`TH-DEMO-TEMPLATE-<slug>-...` / `TH-DEMO-PLUGIN-<slug>-...`) and is
labelled as demo in the admin; never enable it on a live site.
