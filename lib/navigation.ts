import { prisma } from "./prisma";

/**
 * Admin Styles > Navigation: primary navigation links (desktop header +
 * mobile menu). Persisted as one JSON row in SiteSetting
 * (key "primary_navigation") — no schema change / migration needed.
 * When no row exists, templates keep their authored links untouched;
 * once saved, app/[...slug]/route.ts rewrites the Main/Mobile nav
 * anchors server-side on every public page.
 */

export const NAV_SETTING_KEY = "primary_navigation";
export const FOOTER_NAV_SETTING_KEY = "footer_navigation";

export type NavLink = { label: string; url: string };

export const DEFAULT_NAV_LINKS: NavLink[] = [
  { label: "Home", url: "index.html" },
  { label: "TownHall", url: "townhall.html" },
  { label: "Blog", url: "blog.html" },
  { label: "Meetings", url: "board-meetings.html" },
  { label: "Forums", url: "forum.html" },
  { label: "Projects", url: "inverted-project-management-system.html" },
];

// Exactly the authored footer (no Home; Support last), so opening
// the editor and saving untouched changes nothing on the front site.
export const DEFAULT_FOOTER_LINKS: NavLink[] = [
  { label: "TownHall", url: "townhall.html" },
  { label: "Blog", url: "blog.html" },
  { label: "Meetings", url: "board-meetings.html" },
  { label: "Forums", url: "forum.html" },
  { label: "About Us", url: "about-us.html" },
  { label: "Projects", url: "inverted-project-management-system.html" },
  { label: "Support", url: "support.html" },
];

export function isValidNavUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const u = url.trim();
  if (!u || u.length > 500 || /\s/.test(u)) return false;
  if (/^(javascript|data|vbscript):/i.test(u)) return false;
  return /^(https?:\/\/|\/|\.\/|\.\.\/|#|[A-Za-z0-9][A-Za-z0-9._~/-]*(\?[A-Za-z0-9._~=&%+-]*)?(#[A-Za-z0-9._~-]*)?)$/.test(u);
}

/** Validate an untrusted link list; null when invalid. */
export function sanitizeNavLinks(raw: unknown): NavLink[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) return null;
  const out: NavLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const label = typeof (item as NavLink).label === "string"
      ? (item as NavLink).label.trim().slice(0, 60) : "";
    const url = typeof (item as NavLink).url === "string"
      ? (item as NavLink).url.trim() : "";
    if (!label || !isValidNavUrl(url)) return null;
    out.push({ label, url });
  }
  return out;
}

/** Saved custom links, or null when the authored defaults apply. */
export async function getNavLinks(key: string = NAV_SETTING_KEY): Promise<NavLink[] | null> {
  const row = await prisma.siteSetting
    .findUnique({ where: { key } })
    .catch(() => null);
  if (!row) return null;
  try {
    return sanitizeNavLinks(JSON.parse(row.value));
  } catch {
    return null;
  }
}

export async function saveNavLinks(links: NavLink[], key: string = NAV_SETTING_KEY): Promise<NavLink[]> {
  const clean = sanitizeNavLinks(links);
  if (!clean) throw new Error("Invalid navigation links");
  await prisma.siteSetting.upsert({
    where: { key },
    create: { key, value: JSON.stringify(clean) },
    update: { value: JSON.stringify(clean) },
  });
  return clean;
}

export async function resetNavLinks(key: string = NAV_SETTING_KEY): Promise<void> {
  await prisma.siteSetting
    .delete({ where: { key } })
    .catch(() => {});
}

export const getFooterLinks = () => getNavLinks(FOOTER_NAV_SETTING_KEY);
export const saveFooterLinks = (links: NavLink[]) => saveNavLinks(links, FOOTER_NAV_SETTING_KEY);
export const resetFooterLinks = () => resetNavLinks(FOOTER_NAV_SETTING_KEY);

/** Rewrite the footer links (nav[aria-label="Footer"]) in a public page. */
export function applyFooterToHtml(html: string, links: NavLink[]): string {
  return html.replace(
    /(<nav[^>]*aria-label="Footer"[^>]*>)([\s\S]*?)(<\/nav>)/,
    (_m, open: string, _inner: string, close: string) =>
      `${open}\n${links.map((l) => `        <a href="${esc(l.url)}" data-footer-nav="1" data-vertical-keep class="hover:underline">${esc(l.label)}</a>`).join("\n")}\n      ${close}`,
  );
}

function esc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function desktopLink(link: NavLink, currentFile: string): string {
  const target = link.url.split(/[?#]/)[0].split("/").pop()?.toLowerCase();
  const active = !!target && target === currentFile.toLowerCase();
  return `<a${active ? ' aria-current="page"' : ""} href="${esc(link.url)}" data-nav="${esc(link.label)}" data-primary-nav="1" data-vertical-keep class="nav-link hidden pb-1 text-black hover:text-brand lg:inline-block${active ? " border-b-4 border-brand font-medium" : ""}">${esc(link.label)}</a>`;
}
function mobileLink(link: NavLink): string {
  return `<a href="${esc(link.url)}" data-primary-nav="1" data-vertical-keep class="border-b border-[#dbe9f3] px-2 py-3 text-brand-dark hover:bg-[#dbe9f3]">${esc(link.label)}</a>`;
}

/**
 * Rewrite the primary navigation anchors in a public template page.
 * Desktop: every anchor in nav[aria-label="Main"] is replaced (the
 * Submit Petition button is kept). Mobile: the first six anchors (the
 * primary links) are replaced, keeping the extra utility links and
 * button that follow.
 */
export function applyNavigationToHtml(html: string, links: NavLink[], currentFile: string): string {
  let out = html.replace(
    /(<nav[^>]*aria-label="Main"[^>]*>)([\s\S]*?)(<\/nav>)/,
    (_m, open: string, inner: string, close: string) => {
      const button = inner.match(/<button[\s\S]*?<\/button>/)?.[0] ?? "";
      const anchors = links.map((l) => "      " + desktopLink(l, currentFile)).join("\n");
      return `${open}\n${anchors}\n      ${button}\n    ${close}`;
    },
  );
  // Standalone non-sessioned pages (login/register/what-is) have a
  // Mobile menu but no Main nav: keep their login chrome untouched.
  if (!/aria-label="Main"/.test(html)) return out;
  out = out.replace(
    /(<nav[^>]*aria-label="Mobile"[^>]*>)([\s\S]*?)(<\/nav>)/,
    (_m, open: string, inner: string, close: string) => {
      let seen = 0;
      const rest = inner.replace(/<a\b[^>]*>[\s\S]*?<\/a>\s*/g, (a) =>
        ++seen <= 6 ? "" : a,
      );
      const anchors = links.map((l) => "    " + mobileLink(l)).join("\n");
      return `${open}\n${anchors}\n${rest.replace(/^\s+/, "    ")}${close}`;
    },
  );
  return out;
}
