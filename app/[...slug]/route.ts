import { readFile, realpath } from "fs/promises";
import path from "path";
import { getSessionUser, ADMIN_ROLES, siteSettingOn, siteSetting, hasPermission } from "@/lib/auth";
import { getStyleSettings, applyStylesToHtml, isDefaultStyles } from "@/lib/styles";
import { getNavLinks, applyNavigationToHtml, getFooterLinks, applyFooterToHtml } from "@/lib/navigation";
import { getHeaderFooterLayout, applyHeaderFooterToHtml, applyCompanyNameToHtml, isDefaultHeaderFooter } from "@/lib/header-footer";
import { getThemeBackgrounds, applyThemeBackgroundsToHtml, isDefaultThemeBackgrounds } from "@/lib/theme-backgrounds";
import { getVerticalTheme, applyVerticalThemeToHtml, VERTICAL_THEME_BRANDING } from "@/lib/vertical-theme";
import { getActiveTemplate, applyTemplateToHtml, templatePageKeyForFile } from "@/lib/template-runtime";
import { applySessionHeaderToHtml } from "@/lib/session-header";
import { LOGIN_IMAGE_PAGES, getLoginImage, applyLoginImageToHtml } from "@/lib/login-image";
import { ABOUT_PAGE_FILE, getAboutContent, applyAboutPageToHtml } from "@/lib/about-page";
import { PAGE_BACKGROUND_FILES, getPageBackgrounds, applyPageBackgroundToHtml } from "@/lib/page-backgrounds";
import { GITHUB_URL_SETTING_KEY, applyGithubUrlToHtml } from "@/lib/site-github";
import { PROFILE_COVER_PAGES, savedProfileCover, applyProfileCoverToHtml } from "@/lib/profile-cover";
import {
  savedProfilePhoto, applyProfileMainPhotoToHtml,
  applyViewerProfilePhotoToHtml, DEFAULT_PROFILE_PHOTO,
  DEFAULT_PROFILE_PHOTO_ADMIN,
} from "@/lib/profile-photo";
import {
  isProfileRouteCandidate, resolveProfileOwner, canonicalProfileSlug,
  applyProfileIdentityToHtml, type ProfileOwner,
} from "@/lib/profile-url";
import { prisma } from "@/lib/prisma";
import { BASE_PATH, withBasePath } from "@/lib/base-path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEMBER_ONLY = new Set([
  "account-settings.html", "security.html", "notifications.html",
  "privacy-settings.html", "account-deactivation.html",
  "member-profile.html", "member-profile-voting-history.html",
  "member-profile-experience.html", "expert-search.html",
  "my-tickets.html", "my-ticket.html",
]);

const MIME: Record<string, string> = {
  ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".json": "application/json",
  ".txt": "text/plain; charset=utf-8", ".mp4": "video/mp4",
  ".vtt": "text/vtt; charset=utf-8",
};

function safeJoin(base: string, parts: string[]): string | null {
  const resolved = path.resolve(base, ...parts);
  return resolved === base || resolved.startsWith(base + path.sep) ? resolved : null;
}
async function containedFile(base: string, parts: string[]): Promise<string | null> {
  const joined = safeJoin(base, parts);
  if (!joined) return null;
  try {
    const [realBase, realFile] = await Promise.all([realpath(base), realpath(joined)]);
    return realFile === realBase || realFile.startsWith(realBase + path.sep)
      ? realFile : null;
  } catch { return null; }
}

function redirect(location: string) {
  return new Response(null, { status: 307, headers: { Location: withBasePath(location) } });
}

export async function GET(req: Request, ctx: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await ctx.params;
  let parts: string[];
  try { parts = (slug ?? []).map((s) => decodeURIComponent(s)); }
  catch { return new Response("Not found", { status: 404 }); }
  if (parts.some((p) => p.includes("/") || p.includes("\\") || p === ".." || p === ".")) {
    return new Response("Not found", { status: 404 });
  }
  let rel = parts.join("/").toLowerCase();
  if (rel === "" ) rel = "index.html";
  // /admin is the administrator entry point: signed-in admins go to the
  // dashboard; everyone else gets the dedicated admin sign-in served at
  // /admin itself (template admin-login.html, top level so it is not
  // behind the admin gate). The member login page does not link here.
  if (rel === "admin" || rel === "admin/") {
    const adminUser = await getSessionUser(req).catch(() => null);
    if (adminUser && (ADMIN_ROLES as readonly string[]).includes(adminUser.role)) {
      const next = new URL(req.url).searchParams.get("next") ?? "";
      const dest = /^\/admin\/[a-z0-9._/-]+$/i.test(next) && !next.includes("..")
        ? next : "/admin/index.html";
      return redirect(dest);
    }
    rel = "admin-login.html";
  }
  // Accept the obvious aliases for the admin sign-in, landing on /admin.
  if (rel === "admin-login" || rel === "admin/login" || rel === "admin/login.html") {
    const next = new URL(req.url).searchParams.get("next");
    return redirect("/admin" +
      (next ? `?next=${encodeURIComponent(next)}` : ""));
  }
  // Member auth pages live at /register.html, /forgot-password.html and
  // /reset-password.html (linked from login.html); accept the bare
  // aliases, preserving the query (next / reset token).
  if (rel === "register" || rel === "forgot-password" || rel === "reset-password" ||
      rel === "what-is-townhall" || rel === "privacy-public" ||
      rel === "terms-of-service-public" || rel === "cookie-policy-public") {
    const qs = new URL(req.url).search;
    return redirect(`/${rel}.html${qs}`);
  }

  // Member profile address (lib/profile-url.ts): a single segment
  // matching a saved profileUrl or username serves that member's
  // profile template at this URL — /brian-modansky, /DavinciEffect,
  // /emily.chen. Explicit app routes above win over a legacy claim;
  // asset extensions (robots.txt, favicon.ico…) stay files. An
  // unknown or deactivated member's slug is a plain 404. A known
  // slug (rel still the bare segment — /admin has already been
  // rewritten to admin-login.html above) then flows through the
  // normal member-profile.html pipeline
  // below (member-only login gate with `next` back to the slug,
  // maintenance mode, styles/nav/theme, saved cover), with the
  // owner's identity painted server-side and __TH__.profileUserId
  // telling the client wiring whose profile this is.
  let profileOwner: ProfileOwner | null = null;
  let profileSlug: string | null = null;
  if (parts.length === 1 && rel === parts[0].toLowerCase() &&
      isProfileRouteCandidate(parts[0]) &&
      !MIME[path.extname(rel).toLowerCase()]) {
    profileOwner = await resolveProfileOwner(
      prisma as never, parts[0],
    ).catch(() => null);
    if (!profileOwner || profileOwner.status === "DEACTIVATED") {
      return new Response("Not found", { status: 404 });
    }
    profileSlug = parts[0];
    rel = "member-profile.html";
  }

  // Non-HTML: serve from public/ if present (in case this catch-all sees asset
  // requests); otherwise 404. Templates are .html only.
  if (!rel.endsWith(".html")) {
    const ext = path.extname(rel).toLowerCase();
    if (!MIME[ext]) return new Response("Not found", { status: 404 });
    const file = await containedFile(path.join(process.cwd(), "public"), parts);
    if (!file) return new Response("Not found", { status: 404 });
    try {
      const data = await readFile(file);
      const headers: Record<string, string> = {
        "Content-Type": MIME[ext],
        "X-Content-Type-Options": "nosniff",
        "Accept-Ranges": "bytes",
        ...(ext === ".svg" ? { "Content-Security-Policy": "default-src 'none'; sandbox" } : {}),
      };
      // HTTP Range so <video> tutorials can seek/scrub.
      const range = req.headers.get("range");
      const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
      if (m && (m[1] !== "" || m[2] !== "")) {
        let start = m[1] === "" ? Math.max(data.length - Number(m[2]), 0) : Number(m[1]);
        let end = m[1] === "" || m[2] === "" ? data.length - 1 : Math.min(Number(m[2]), data.length - 1);
        if (start > end || start >= data.length) {
          return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${data.length}` } });
        }
        headers["Content-Range"] = `bytes ${start}-${end}/${data.length}`;
        headers["Content-Length"] = String(end - start + 1);
        return new Response(new Uint8Array(data.subarray(start, end + 1)), { status: 206, headers });
      }
      headers["Content-Length"] = String(data.length);
      return new Response(new Uint8Array(data), { headers });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  }

  const isAdmin = rel.startsWith("admin/");
  const fileName = rel.split("/").pop() ?? rel;
  const user = await getSessionUser(req).catch(() => null);

  if (isAdmin && (!user || !(ADMIN_ROLES as readonly string[]).includes(user.role))) {
    // Admin entry points go to /admin (dedicated admin login), not the
    // generic member login; `next` returns them to the page they wanted.
    return redirect(`/admin?next=${encodeURIComponent("/" + rel)}`);
  }
  // Already signed in as an admin: skip the admin login form.
  if (rel === "admin-login.html" && user &&
      (ADMIN_ROLES as readonly string[]).includes(user.role)) {
    const next = new URL(req.url).searchParams.get("next") ?? "";
    const dest = /^\/admin\/[a-z0-9._/-]+$/i.test(next) && !next.includes("..")
      ? next : "/admin/index.html";
    return redirect(dest);
  }
  // Maintenance Mode toggle (admin/settings.html): non-admins get a 503
  // for site pages (the auth pages stay reachable so people can sign in).
  if (!isAdmin && fileName !== "login.html" && fileName !== "admin-login.html" &&
      fileName !== "register.html" && fileName !== "forgot-password.html" &&
      fileName !== "reset-password.html" &&
      fileName !== "privacy-public.html" &&
      fileName !== "terms-of-service-public.html" &&
      fileName !== "cookie-policy-public.html" &&
      fileName !== "newsletter-unsubscribe.html" &&
      !(user && (ADMIN_ROLES as readonly string[]).includes(user.role)) &&
      await siteSettingOn("maintenance_mode", false).catch(() => false)) {
    return new Response("TownHall is temporarily down for maintenance. Please check back soon.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (!isAdmin && MEMBER_ONLY.has(fileName) && !user) {
    // A profile address returns to itself after sign-in, not to
    // member-profile.html.
    const next = profileSlug
      ? `/${encodeURIComponent(profileSlug)}`
      : "/" + rel;
    return redirect(`/login.html?next=${encodeURIComponent(next)}`);
  }

  const file = await containedFile(path.join(process.cwd(), "templates"), rel.split("/"));
  if (!file) return new Response("Not found", { status: 404 });
  let html: string;
  try {
    html = await readFile(file, "utf8");
  } catch {
    return new Response("Not found", { status: 404, headers: { "Content-Type": "text/html" } });
  }

  // Admin Template > Theme vertical selector (SiteSetting
  // "vertical_theme"): any non-default theme overlays that
  // vertical's fictional-organisation presentation (below +
  // public/js/vertical-theme.js); "default" injects nothing and
  // pages stay exactly as shipped.
  const verticalTheme = await getVerticalTheme().catch(() => "default" as const);
  // The admin panel (and the admin sign-in) NEVER changes with the
  // app theme: permanent promo logo, permanent original blue
  // sidebar/hover/active. Vertical branding is public-site only.
  const isAdminSurface = isAdmin || fileName === "admin-login.html";
  const themed = verticalTheme !== "default" && !isAdminSurface;
  // Background veils follow the active vertical theme.
  const veilTheme = themed ? verticalTheme : false;

  // Admin Settings > Site Name / Tagline, applied server-side to public
  // pages: the site name replaces "TownHall" in the <title>, and a custom
  // tagline replaces the seeded default tagline where a template shows it.
  // Skipped under a vertical theme, whose title/meta/company win.
  if (!isAdmin && !themed) {
    const [siteName, tagline] = await Promise.all([
      siteSetting("site_name").catch(() => null),
      siteSetting("tagline").catch(() => null),
    ]);
    const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    if (siteName && siteName.trim() && siteName.trim() !== "TownHall") {
      html = html.replace(/<title>([^<]*)<\/title>/i,
        (_m, inner: string) => `<title>${inner.replace(/TownHall/g, () => escHtml(siteName.trim()))}</title>`);
    }
    const DEFAULT_TAGLINE = "Your Voice, Your Vote — Shape It Together.";
    const LEGACY_TAGLINE = "Your Voice, Your Vote — Shape TownHall Together.";
    if (tagline && tagline.trim() && tagline.trim() !== DEFAULT_TAGLINE && tagline.trim() !== LEGACY_TAGLINE) {
      for (const shipped of [DEFAULT_TAGLINE, LEGACY_TAGLINE]) {
        html = html.split(shipped).join(escHtml(tagline.trim()));
        html = html.split(shipped.replace("—", "&mdash;")).join(escHtml(tagline.trim()));
      }
    }
  }

  // Admin Template > Logo/Styles: custom logo + colour scheme, applied
  // server-side to public pages only. The admin panel is permanent
  // (promo logo, original blue hover/active) whatever Logo/Styles say.
  // No-op when default.
  const styles = !isAdminSurface
    ? await getStyleSettings().catch(() => null)
    : null;
  if (styles && !isDefaultStyles(styles)) html = applyStylesToHtml(html, styles);

  // Admin Styles > Navigation: custom primary-navigation links, applied
  // server-side to public pages. No-op until an admin saves links.
  const STANDALONE = new Set([
    "login.html", "admin-login.html", "register.html",
    "forgot-password.html", "reset-password.html", "what-is-townhall.html",
    "privacy-public.html", "terms-of-service-public.html",
    "cookie-policy-public.html", "newsletter-unsubscribe.html",
  ]);
  // Copyright Name (Header & Footer) replaces the copyright holder
  // on every public page, including standalone login/legal footers.
  // An explicitly saved name wins in every theme (the vertical
  // pass below is told so); untouched defaults are TownHall here
  // and the active theme's fictional organisation under a theme.
  const headerFooter = !isAdmin ? await getHeaderFooterLayout().catch(() => null) : null;
  if (headerFooter && STANDALONE.has(fileName)) {
    html = applyCompanyNameToHtml(html, headerFooter.companyName, headerFooter.companyNameExplicit);
  }
  if (!isAdmin && !STANDALONE.has(fileName)) {
    const navLinks = await getNavLinks().catch(() => null);
    if (navLinks) html = applyNavigationToHtml(html, navLinks, fileName);
    const footerLinks = await getFooterLinks().catch(() => null);
    if (footerLinks) html = applyFooterToHtml(html, footerLinks);

    // Admin Template > Header & Footer: header/navigation/footer
    // layout, applied server-side to public pages. No-op at defaults;
    // composes with the Logo/Styles logo/colours and Navigation links above.
    const layout = headerFooter;
    if (layout && !isDefaultHeaderFooter(layout)) {
      html = applyHeaderFooterToHtml(html, layout);
    }

    // Admin Template > Theme: top bar / hero slider / footer
    // backgrounds (uploaded image, solid colour, gradient or none),
    // applied server-side to public pages. No-op at defaults.
    const backgrounds = await getThemeBackgrounds().catch(() => null);
    if (backgrounds && !isDefaultThemeBackgrounds(backgrounds)) {
      html = applyThemeBackgroundsToHtml(html, backgrounds, veilTheme);
    }
  }

  // Vertical theme (public pages only): server-side title/meta/OG
  // and the theme's copyright name (unless an explicit
  // Copyright Name was saved — that wins). The logo and favicon
  // are never swapped — the promo logo is permanent in every theme
  // (a Styles upload still wins on the public site).
  // Body/demo-content rewriting is the client overlay's job;
  // database records are never touched.
  if (themed) {
    html = applyVerticalThemeToHtml(
      html, verticalTheme,
      headerFooter?.companyName, headerFooter?.companyNameExplicit);
  }

  // Activated Marketplace template (Admin > Templates), public
  // pages only, after Styles/vertical so the template the admin
  // activated is the presentation in force. The six pages the
  // template package ships (index/townhall/blog/board-meetings/
  // forum/inverted-project-management-system; root is index.html)
  // serve the template's own document — its information
  // architecture (navigation/hero/section order), its package
  // images and its scoped CSS. Every other public page gets the
  // palette/layout/typography pass. The admin panel and admin
  // sign-in never get either pass — permanent original blue. No
  // active template (or a package without template.json) injects
  // nothing; a package uploaded before page extraction has no
  // stored pages and stays palette-only until re-uploaded.
  const activeTemplate = !isAdminSurface
    ? await getActiveTemplate().catch(() => null)
    : null;
  const templatePageKey = !isAdminSurface
    ? templatePageKeyForFile(fileName) : null;
  const templateIaApplied = Boolean(
    activeTemplate && templatePageKey &&
    activeTemplate.pages?.pages[templatePageKey]);
  if (activeTemplate) {
    // Session-aware template header: signed in gets My Profile +
    // the user photo dropdown (no Join Now/Login); signed out
    // gets Join Now/Login (no My Profile, no dropdown).
    const viewerPhoto = user ? savedProfilePhoto(user.avatar) : null;
    html = applyTemplateToHtml(
      html, activeTemplate.definition, activeTemplate.settings,
      templatePageKey, activeTemplate.pages,
      user
        ? {
            name: user.name,
            avatarSrc: viewerPhoto
              ? withBasePath(viewerPhoto) : DEFAULT_PROFILE_PHOTO,
          }
        : null);
  }

  // Admin Settings > GitHub URL: controls the public top-bar GitHub
  // link in EVERY theme (applied after the vertical pass, and marked
  // data-vertical-keep, so the overlay cannot rewrite it). Unset or
  // blank removes the link and its separator server-side; a saved
  // URL is shown exactly as entered. Admin surfaces have no top-bar
  // GitHub link and are never touched.
  if (!isAdminSurface) {
    const githubUrl = await siteSetting(GITHUB_URL_SETTING_KEY).catch(() => null);
    html = applyGithubUrlToHtml(html, githubUrl);
  }

  // Admin Template > Theme > Login / Register: uploaded right-side
  // image for the auth pages, applied after the vertical pass so
  // an explicit upload wins in every theme. No upload = the
  // current default image, unchanged.
  if (LOGIN_IMAGE_PAGES.has(fileName)) {
    const loginImage = await getLoginImage().catch(() => null);
    if (loginImage) html = applyLoginImageToHtml(html, loginImage);
  }

  // Admin CONTENT > About Us: whole-page customization of the public
  // About page, applied after the vertical pass so admin-changed
  // content/images/video and section toggles win in every theme.
  // Fields left at the shipped default are untouched here and keep
  // their vertical-overlay treatment (lib/about-page.ts).
  if (fileName === ABOUT_PAGE_FILE && !isAdmin) {
    const about = await getAboutContent().catch(() => null);
    if (about) html = applyAboutPageToHtml(html, about);
  }

  // Admin Template > Theme > Per-Page Faded Backgrounds: this page's
  // own uploaded background, auto-faded behind its header band (top
  // bar / light page background on band-less pages), same treatment
  // on all pages. Applied last so an enabled per-page background
  // wins over the site-wide Theme backgrounds in every theme; the
  // toggle off (or no upload) injects nothing.
  if (!isAdmin && PAGE_BACKGROUND_FILES.has(fileName)) {
    const pageBgs = await getPageBackgrounds().catch(() => null);
    if (pageBgs) html = applyPageBackgroundToHtml(html, pageBgs[fileName], veilTheme);
  }

  // Profile cover + identity, defined at first paint: the templates
  // are authored with the generic TownHall cover and the demo
  // member's name/address, so resolve the profile owner here and
  // paint theirs instead — no generic-then-saved switch/flash while
  // complete-profile.js / app-wiring.js fetch the profile. The
  // owner is the slug route's member, else ?id=, else the viewer.
  // Another member: one lookup, with the same privacy rules as
  // /api/members/:id (a private profile's cover/avatar are never
  // painted for someone else, and the real name is withheld when
  // Display Real Name is off). No saved cover, a private profile,
  // or a failed lookup paints the generic cover, which is also the
  // final cover whenever none is saved.
  if (!isAdmin && PROFILE_COVER_PAGES.has(fileName) && user) {
    const idParam = new URL(req.url).searchParams.get("id");
    const viewId = profileOwner
      ? profileOwner.id
      : idParam && /^\d+$/.test(idParam) ? Number(idParam) : null;
    let owner: ProfileOwner | null = profileOwner;
    if (!owner && viewId !== null && viewId !== user.id) {
      owner = await prisma.user.findUnique({
        where: { id: viewId },
        select: {
          id: true, name: true, role: true, status: true,
          username: true, profileUrl: true, avatar: true,
          coverPhoto: true,
          settings: {
            select: {
              profileVisibility: true, profilePublic: true,
              showRealName: true,
            },
          },
        },
      }).catch(() => null) as ProfileOwner | null;
      if (owner && owner.status === "DEACTIVATED") owner = null;
    }
    const privileged = !!owner && (owner.id === user.id ||
      (ADMIN_ROLES as readonly string[]).includes(user.role));
    const visibility = owner?.settings?.profileVisibility ??
      (owner?.settings?.profilePublic === false ? "private" : "public");
    // These pages are member-only, so a signed-in viewer may see
    // public and members-only profiles (mirrors /api/members/:id).
    const canSeeProfile = privileged || visibility === "public" ||
      visibility === "members-only";
    let cover: string | null = null;
    if (viewId === null || viewId === user.id) {
      cover = savedProfileCover(
        (user as unknown as { coverPhoto?: string | null }).coverPhoto);
    } else if (owner && canSeeProfile) {
      cover = savedProfileCover(owner.coverPhoto);
    }
    html = applyProfileCoverToHtml(html, cover ? withBasePath(cover) : null);

    if (fileName === "member-profile.html") {
      const sessionOwner = user as unknown as {
        profileUrl?: string | null;
      };
      const identityOwner = owner ?? (viewId === null || viewId === user.id
        ? {
            id: user.id, name: user.name, username: user.username ?? null,
            profileUrl: sessionOwner.profileUrl ?? null,
            avatar: user.avatar ?? null, settings: null,
          }
        : null);
      if (identityOwner) {
        const ownOrPrivileged = identityOwner.id === user.id || privileged;
        const displayName = ownOrPrivileged ||
            identityOwner.settings?.showRealName !== false
          ? identityOwner.name : "TownHall Member";
        const slug = canonicalProfileSlug(identityOwner);
        const profileHref = slug
          ? withBasePath(`/${encodeURIComponent(slug)}`) : null;
        const avatar = identityOwner.avatar;
        const avatarSrc = (ownOrPrivileged || canSeeProfile) && avatar &&
            /^(\/(uploads\/avatar|images)\/[A-Za-z0-9._\/-]+|https:\/\/[^\s"'<>]+)$/
              .test(avatar)
          ? withBasePath(avatar) : null;
        html = applyProfileIdentityToHtml(html, {
          displayName,
          profileHref,
          profileUrlText: profileHref
            ? new URL(req.url).origin + profileHref : null,
          avatarSrc,
        });
      }
    }

    // Profile photo, defined at first paint (lib/profile-photo.ts):
    // the owner's uploaded photo on all three profile pages, else
    // the faded default — never default-then-uploaded while the
    // client wiring fetches. Same owner/visibility resolution as
    // the cover above; a private profile's photo is never painted
    // for someone else.
    let ownerPhoto: string | null = null;
    if (viewId === null || viewId === user.id) {
      ownerPhoto = savedProfilePhoto(user.avatar);
    } else if (owner && canSeeProfile) {
      ownerPhoto = savedProfilePhoto(owner.avatar);
    }
    html = applyProfileMainPhotoToHtml(
      html, ownerPhoto ? withBasePath(ownerPhoto) : null);
  }

  // The signed-in viewer's own photo, defined at first paint
  // everywhere it is authored: public header account button,
  // admin topbar, Account Settings picture slot. Uploaded photo
  // when saved, else the faded default; signed-out pages keep
  // the authored Log In icon (no viewer photo to show).
  if (user) {
    const viewerPhoto = savedProfilePhoto(user.avatar);
    html = applyViewerProfilePhotoToHtml(
      html,
      viewerPhoto
        ? withBasePath(viewerPhoto)
        : isAdmin ? DEFAULT_PROFILE_PHOTO_ADMIN : DEFAULT_PROFILE_PHOTO,
      viewerPhoto ? "saved" : "default",
    );
  }

  // Session-aware top bar (Brian 2026-12-27), painted
  // server-side so first paint is already correct: signed in
  // hides Join Now/Login and keeps My Profile + the user photo
  // dropdown; signed out removes My Profile and the dropdown/
  // photo and keeps Join Now/Login. Public pages only — admin
  // surfaces keep their own top bar; template-IA pages built
  // their header from the session above. Content Join Now/Login
  // calls to action outside the account nav are untouched.
  if (!isAdminSurface && !templateIaApplied) {
    html = applySessionHeaderToHtml(
      html, user ? { name: user.name } : null);
  }

  // Forums > Add a New Category: visible only with the moderate
  // permission (moderate_comments) or as an admin; the API enforces
  // the same rule with 403.
  const canAddForumCategory = fileName === "forum.html"
    ? await hasPermission(user, "moderate_comments").catch(() => false)
    : undefined;
  const th = {
    user: user
      ? { id: user.id, name: user.name, email: user.email, role: user.role,
          username: user.username ?? null, avatar: user.avatar ?? null,
          profileUrl:
            (user as unknown as { profileUrl?: string | null }).profileUrl ?? null,
          ...(canAddForumCategory === undefined ? {} : { canAddForumCategory }) }
      : null,
    page: rel,
    basePath: BASE_PATH,
    // Profile-address route (/<profileUrl> or /<username>): whose
    // profile this page is, so the wiring loads that member (and
    // hides the Complete Profile checklist for anyone else).
    ...(profileOwner
      ? { profileUserId: profileOwner.id, profileSlug }
      : {}),
    // Only where the overlay/selector needs it, so default-theme
    // pages other than Admin > Theme are byte-identical to before.
    // Admin pages other than Theme never see the app theme at all.
    ...(themed || rel === "admin/theme.html" ? { verticalTheme } : {}),
    // Active Marketplace template content settings for the wiring
    // (petitions per page etc.); public pages only, like the CSS.
    ...(activeTemplate
      ? {
          template: {
            slug: activeTemplate.slug,
            name: activeTemplate.name,
            layout: activeTemplate.definition.layout.variant,
            settings: activeTemplate.settings,
          },
        }
      : {}),
  };
  const wiring = withBasePath(isAdmin ? "/js/admin-wiring.js" : "/js/app-wiring.js");
  const thScript =
    `<script>window.__TH__=${JSON.stringify(th).replace(/</g, "\\u003c")};</script>`;
  const wiringScript = `<script src="${wiring}" defer></script>`;
  // __TH__ goes right after <body> so the original page scripts (which
  // load at the end of the body) can see it and skip their front-end-only
  // handlers; the wiring script itself stays before </body>.
  // Theme switch in progress (Admin > Theme selector sets the flag
  // before reloading): paint the logo + spinner overlay immediately,
  // before any admin chrome, until vertical-theme.js removes it once
  // the reloaded page has finished loading.
  const switchOverlay = rel === "admin/theme.html"
    ? `<script>(function(){try{var c=sessionStorage.getItem("th-theme-switching");` +
      `if(!c)return;var s=document.createElement("style");s.id="th-theme-switch-style";` +
      `s.textContent="@keyframes th-theme-spin{to{transform:rotate(360deg)}}" +` +
      `"#th-theme-switch-overlay .th-theme-spinner{animation:th-theme-spin .8s linear infinite}" +` +
      `"@media (prefers-reduced-motion:reduce){#th-theme-switch-overlay .th-theme-spinner{animation-duration:2.4s}}";` +
      `document.head.appendChild(s);var o=document.createElement("div");` +
      `o.id="th-theme-switch-overlay";o.setAttribute("role","status");` +
      `o.setAttribute("aria-live","polite");o.setAttribute("aria-label","Switching theme, please wait");` +
      `o.style.cssText="position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.25rem;background:#ffffff;transition:opacity .25s ease";` +
      `o.innerHTML='<img src="${withBasePath("/images/admin-logo.svg?v=20261226d")}" alt="TownHall" style="width:220px;max-width:70vw;height:auto">' +` +
      `'<div class="th-theme-spinner" aria-hidden="true" style="width:44px;height:44px;border-radius:9999px;border:5px solid #dbe9f3;border-top-color:#2e7cc0"></div>' +` +
      `'<p data-th-switch-text style="margin:0;font:600 1rem/1.4 system-ui,sans-serif;color:#0d1b2e">' +` +
      `(({"civil-government":"Switching to Civil &amp; Local Government…","non-profit":"Switching to Non-Profit…",` +
      Object.entries(VERTICAL_THEME_BRANDING)
        .filter(([id]) => id !== "civil-government" && id !== "non-profit")
        .map(([id, b]) => `"${id}":"Switching to ${b.label}…"`)
        .join(",") +
      `})[c]||"Switching to Current / Default…")+"</p>";` +
      `document.body.appendChild(o);}catch(e){}})();</script>`
    : "";
  html = /<body[^>]*>/i.test(html)
    ? html.replace(/<body[^>]*>/i, (m) => `${m}${thScript}${switchOverlay}`)
    : thScript + switchOverlay + html;
  html = /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, () => `${wiringScript}</body>`)
    : html + wiringScript;

  // Vertical-theme overlay/selector script: deferred in <head> so it
  // runs before the wiring script hydrates API content (its
  // MutationObserver then rewrites that content as it renders), and
  // only when a vertical theme is active or on Admin > Theme
  // (selector cards). Under a vertical theme, hide until the
  // overlay's first apply to avoid a flash of default branding;
  // the script removes the hide style, with timed/no-JS fallbacks
  // so a page can never stay hidden. Public themed pages get the
  // overlay; Admin > Theme gets the script for its selector cards
  // only (the script itself refuses to restyle/rewrite any admin
  // page). No other admin page loads it.
  // A template IA page is the template's own document: the
  // vertical overlay must not rewrite its navigation/content.
  if ((themed && !templateIaApplied) || rel === "admin/theme.html") {
    const verticalScript =
      `<script src="${withBasePath("/js/vertical-theme.js")}" defer></script>`;
    // Themed first paint: page hidden until the overlay's first apply,
    // but never blank — logo + spinner show until complete (the
    // pseudo-elements opt back into visibility). The script removes
    // this style in unhide(); timed/no-JS fallbacks clear it too.
    const hide = themed
      ? `<style id="vertical-theme-hide">` +
        `html{visibility:hidden!important}` +
        `html::before{content:"";position:fixed;inset:0;z-index:9998;visibility:visible;` +
        `background:#fff url("${withBasePath("/images/app-logo.svg")}") center calc(50% - 56px)/220px auto no-repeat}` +
        `html::after{content:"";position:fixed;left:50%;top:calc(50% + 24px);z-index:9999;` +
        `width:44px;height:44px;margin-left:-22px;border-radius:9999px;visibility:visible;` +
        `border:5px solid #dbe9f3;border-top-color:#2e7cc0;animation:th-theme-spin .8s linear infinite}` +
        `@keyframes th-theme-spin{to{transform:rotate(360deg)}}` +
        `@media (prefers-reduced-motion:reduce){html::after{animation-duration:2.4s}}` +
        `</style>` +
        `<noscript><style>html{visibility:visible!important}html::before,html::after{display:none}</style></noscript>` +
        `<script>setTimeout(function(){var s=document.getElementById("vertical-theme-hide");if(s)s.remove();},3000);</script>`
      : "";
    html = /<\/head>/i.test(html)
      ? html.replace(/<\/head>/i, () => `${hide}${verticalScript}</head>`)
      : hide + verticalScript + html;
  }

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
