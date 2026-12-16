import { readFile, realpath } from "fs/promises";
import path from "path";
import { getSessionUser, ADMIN_ROLES, siteSettingOn, siteSetting, hasPermission } from "@/lib/auth";
import { getStyleSettings, applyStylesToHtml, isDefaultStyles } from "@/lib/styles";
import { getNavLinks, applyNavigationToHtml, getFooterLinks, applyFooterToHtml } from "@/lib/navigation";
import { getHeaderFooterLayout, applyHeaderFooterToHtml, applyCompanyNameToHtml, isDefaultHeaderFooter } from "@/lib/header-footer";
import { getThemeBackgrounds, applyThemeBackgroundsToHtml, isDefaultThemeBackgrounds } from "@/lib/theme-backgrounds";
import { BASE_PATH, withBasePath } from "@/lib/base-path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEMBER_ONLY = new Set([
  "account-settings.html", "security.html", "notifications.html",
  "privacy-settings.html", "account-deactivation.html",
  "member-profile.html", "member-profile-voting-history.html",
  "member-profile-experience.html", "expert-search.html",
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
      !(user && (ADMIN_ROLES as readonly string[]).includes(user.role)) &&
      await siteSettingOn("maintenance_mode", false).catch(() => false)) {
    return new Response("TownHall is temporarily down for maintenance. Please check back soon.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (!isAdmin && MEMBER_ONLY.has(fileName) && !user) {
    return redirect(`/login.html?next=${encodeURIComponent("/" + rel)}`);
  }

  const file = await containedFile(path.join(process.cwd(), "templates"), rel.split("/"));
  if (!file) return new Response("Not found", { status: 404 });
  let html: string;
  try {
    html = await readFile(file, "utf8");
  } catch {
    return new Response("Not found", { status: 404, headers: { "Content-Type": "text/html" } });
  }

  // Admin Settings > Site Name / Tagline, applied server-side to public
  // pages: the site name replaces "TownHall" in the <title>, and a custom
  // tagline replaces the seeded default tagline where a template shows it.
  if (!isAdmin) {
    const [siteName, tagline] = await Promise.all([
      siteSetting("site_name").catch(() => null),
      siteSetting("tagline").catch(() => null),
    ]);
    const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    if (siteName && siteName.trim() && siteName.trim() !== "TownHall") {
      html = html.replace(/<title>([^<]*)<\/title>/i,
        (_m, inner: string) => `<title>${inner.replace(/TownHall/g, escHtml(siteName.trim()))}</title>`);
    }
    const DEFAULT_TAGLINE = "Your Voice, Your Vote — Shape WebHosting.coop Through Townhall.";
    if (tagline && tagline.trim() && tagline.trim() !== DEFAULT_TAGLINE) {
      html = html.split(DEFAULT_TAGLINE).join(escHtml(tagline.trim()));
      html = html.split(DEFAULT_TAGLINE.replace("—", "&mdash;")).join(escHtml(tagline.trim()));
    }
  }

  // Admin Styles: custom logo + colour scheme, applied server-side to
  // every page (public header/footer + admin). No-op when default.
  const styles = await getStyleSettings().catch(() => null);
  if (styles && !isDefaultStyles(styles)) html = applyStylesToHtml(html, styles);

  // Admin Styles > Navigation: custom primary-navigation links, applied
  // server-side to public pages. No-op until an admin saves links.
  const STANDALONE = new Set([
    "login.html", "admin-login.html", "register.html",
    "forgot-password.html", "reset-password.html", "what-is-townhall.html",
    "privacy-public.html", "terms-of-service-public.html",
    "cookie-policy-public.html",
  ]);
  // Company name (Header & Footer) replaces the copyright holder on
  // every public page, including standalone login/legal footers.
  const headerFooter = !isAdmin ? await getHeaderFooterLayout().catch(() => null) : null;
  if (headerFooter && STANDALONE.has(fileName)) {
    html = applyCompanyNameToHtml(html, headerFooter.companyName);
  }
  if (!isAdmin && !STANDALONE.has(fileName)) {
    const navLinks = await getNavLinks().catch(() => null);
    if (navLinks) html = applyNavigationToHtml(html, navLinks, fileName);
    const footerLinks = await getFooterLinks().catch(() => null);
    if (footerLinks) html = applyFooterToHtml(html, footerLinks);

    // Admin Template > Header & Footer: header/navigation/footer
    // layout, applied server-side to public pages. No-op at defaults;
    // composes with the Styles logo/colours and Navigation links above.
    const layout = headerFooter;
    if (layout && !isDefaultHeaderFooter(layout)) {
      html = applyHeaderFooterToHtml(html, layout);
    }

    // Admin Template > Theme: top bar / hero slider / footer
    // backgrounds (uploaded image, solid colour, gradient or none),
    // applied server-side to public pages. No-op at defaults.
    const backgrounds = await getThemeBackgrounds().catch(() => null);
    if (backgrounds && !isDefaultThemeBackgrounds(backgrounds)) {
      html = applyThemeBackgroundsToHtml(html, backgrounds);
    }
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
          ...(canAddForumCategory === undefined ? {} : { canAddForumCategory }) }
      : null,
    page: rel,
    basePath: BASE_PATH,
  };
  const wiring = withBasePath(isAdmin ? "/js/admin-wiring.js" : "/js/app-wiring.js");
  const thScript =
    `<script>window.__TH__=${JSON.stringify(th).replace(/</g, "\\u003c")};</script>`;
  const wiringScript = `<script src="${wiring}" defer></script>`;
  // __TH__ goes right after <body> so the original page scripts (which
  // load at the end of the body) can see it and skip their front-end-only
  // handlers; the wiring script itself stays before </body>.
  html = /<body[^>]*>/i.test(html)
    ? html.replace(/<body[^>]*>/i, (m) => `${m}${thScript}`)
    : thScript + html;
  html = /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, `${wiringScript}</body>`)
    : html + wiringScript;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
