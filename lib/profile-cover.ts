/**
 * Profile cover, defined at first paint (Brian, 2026-12-18).
 *
 * The three member-profile templates are authored with the generic
 * TownHall cover (images/cover-default.svg). Before this module the
 * member's saved cover only arrived later, when
 * public/js/complete-profile.js fetched /api/me/profile (or
 * /api/members/:id) after DOMContentLoaded and swapped
 * #profile-cover-img's src — so a member with a saved cover saw the
 * generic cover first, then a visible switch/flash on every load,
 * reload and navigation between the profile pages.
 *
 * The template route (app/[...slug]/route.ts) now resolves the
 * profile owner's saved cover on the server and rewrites the cover
 * <img> (plus its <link rel="preload">) before the HTML is sent:
 * saved cover when one is set and visible to the viewer, the
 * generic TownHall cover otherwise. The first painted frame is
 * therefore already the final cover; the client wiring only
 * re-assigns the src when it actually changes (a fresh upload).
 */

export const PROFILE_COVER_PAGES = new Set([
  "member-profile.html",
  "member-profile-voting-history.html",
  "member-profile-experience.html",
]);

export const GENERIC_PROFILE_COVER = "images/cover-default.svg";

/**
 * A saved cover value that is safe to paint server-side, or null.
 * Mirrors what the write paths accept (app/api/me/profile-media
 * uploads and the PATCH /api/me/profile media validation, plus the
 * seeded site image /images/member-profile-cover.jpg). The generic
 * default itself never counts as a saved cover.
 */
export function savedProfileCover(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!v || /cover-default\.svg/.test(v) || v.includes("..")) return null;
  if (/^\/(uploads\/(profile|avatar)\/[A-Za-z0-9._-]+|images\/[A-Za-z0-9._/-]+)$/.test(v))
    return v;
  if (/^https:\/\/[^\s"'<>]+$/.test(v)) return v;
  return null;
}

function escAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * Rewrite the authored generic cover in a profile template to the
 * cover that must paint first: `coverSrc` (already base-path
 * resolved by the caller) when a saved cover is set, otherwise the
 * generic TownHall cover exactly as authored. Also points the
 * cover preload at the same URL so the browser fetches that one
 * image early — never the generic cover as well — and marks the
 * <img> fetchpriority="high" so it is not queued behind later
 * page images. No-op on HTML without the profile cover <img>.
 */
export function applyProfileCoverToHtml(
  html: string,
  coverSrc: string | null,
): string {
  const src = coverSrc || GENERIC_PROFILE_COVER;
  const kind = coverSrc ? "saved" : "generic";
  let out = html.replace(
    /<img id="profile-cover-img" src="[^"]*"([^>]*)>/,
    (_m, rest: string) => {
      const attrs = rest
        .replace(/\s*\/\s*$/, "")
        .replace(/\sfetchpriority="[^"]*"/, "")
        .replace(/\sdecoding="[^"]*"/, "")
        .replace(/\sdata-profile-cover="[^"]*"/, "");
      return `<img id="profile-cover-img" src="${escAttr(src)}"${attrs}` +
        ` fetchpriority="high" decoding="async" data-profile-cover="${kind}" />`;
    },
  );
  if (out === html) return html;
  const preload =
    `<link rel="preload" as="image" href="${escAttr(src)}" ` +
    `fetchpriority="high" data-profile-cover-preload />`;
  if (/<link[^>]*data-profile-cover-preload[^>]*>/.test(out)) {
    out = out.replace(/<link[^>]*data-profile-cover-preload[^>]*>/, () => preload);
  } else if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, () => `  ${preload}\n</head>`);
  }
  return out;
}
