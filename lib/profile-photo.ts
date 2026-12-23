/**
 * Profile photo, defined at first paint (Brian, 2026-12-18).
 *
 * Rule everywhere a member's profile photo shows: the photo they
 * uploaded (Complete Profile step "Upload Profile Photo", or
 * Account Settings > Change — both POST /api/me/avatar and save
 * User.avatar), else the faded default (images/avatar-default.svg,
 * drawn at 0.45 opacity). No flash: the first painted frame must
 * already be that photo, never a placeholder that client wiring
 * swaps after a fetch.
 *
 * Before this module only member-profile.html painted the owner's
 * photo server-side (lib/profile-url.ts identity pass). The
 * voting-history/experience profile pages were authored with the
 * faded default and swapped to the uploaded photo when
 * complete-profile.js fetched the profile; the public header
 * account button was authored with a generic person icon and
 * swapped by app-wiring.js; the admin topbar was authored with
 * the faded default and swapped by admin-wiring.js; and the
 * Account Settings picture slot was authored with a black
 * silhouette and swapped after /api/me/profile answered.
 *
 * The template route (app/[...slug]/route.ts) now rewrites all of
 * those before the HTML is sent, from the session record (viewer)
 * and the profile owner record it already resolves for the cover.
 * Client wiring then only re-assigns a src when it actually
 * changes (a fresh upload), and never downgrades the painted
 * photo because a fetch failed.
 */

/** Faded default, as authored in the public templates. */
export const DEFAULT_PROFILE_PHOTO = "images/avatar-default.svg";
/** Same default from the admin templates (one folder deeper). */
export const DEFAULT_PROFILE_PHOTO_ADMIN = "../images/avatar-default.svg";

/**
 * A saved profile-photo value that is safe to paint server-side,
 * or null (paint the faded default). Mirrors what the write paths
 * accept: /api/me/avatar uploads, the PATCH /api/me/profile avatar
 * validation, plus the seeded site images (/images/avatar-brian.jpg,
 * /images/avatars/<username>.png). The faded default itself never
 * counts as an uploaded photo.
 */
export function savedProfilePhoto(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!v || /avatar-default\.svg/.test(v) || v.includes("..")) return null;
  if (/^\/(uploads\/(avatar|profile)\/[A-Za-z0-9._-]+|images\/[A-Za-z0-9._/-]+)$/.test(v))
    return v;
  if (/^https:\/\/[^\s"'<>]+$/.test(v)) return v;
  return null;
}

function escAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * Rewrite the profile owner's main photo (#profile-main-photo on
 * the three member-profile templates) to the photo that must
 * paint first: `photoSrc` (already base-path resolved by the
 * caller) when a saved photo is set and visible, otherwise the
 * faded default exactly as authored. Also points a preload at
 * the same URL so the browser fetches that one image early —
 * never the default as well — and marks the <img>
 * fetchpriority="high". No-op on HTML without the main photo.
 * Alt text is left as-is (the identity pass / client wiring own
 * the owner's display name).
 */
export function applyProfileMainPhotoToHtml(
  html: string,
  photoSrc: string | null,
): string {
  const src = photoSrc || DEFAULT_PROFILE_PHOTO;
  const kind = photoSrc ? "saved" : "default";
  let out = html.replace(
    /<img id="profile-main-photo"([^>]*)>/,
    (_m, rest: string) => {
      const attrs = rest
        .replace(/\s*\/\s*$/, "")
        .replace(/\ssrc="[^"]*"/, "")
        .replace(/\sfetchpriority="[^"]*"/, "")
        .replace(/\sdecoding="[^"]*"/, "")
        .replace(/\sdata-profile-photo-owner="[^"]*"/, "");
      return `<img id="profile-main-photo"${attrs} src="${escAttr(src)}"` +
        ` fetchpriority="high" decoding="async"` +
        ` data-profile-photo-owner="${kind}" />`;
    },
  );
  if (out === html) return html;
  const preload =
    `<link rel="preload" as="image" href="${escAttr(src)}" ` +
    `fetchpriority="high" data-profile-photo-preload />`;
  if (/<link[^>]*data-profile-photo-preload[^>]*>/.test(out)) {
    out = out.replace(/<link[^>]*data-profile-photo-preload[^>]*>/, () => preload);
  } else if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, () => `  ${preload}\n</head>`);
  }
  return out;
}

/**
 * Rewrite every authored slot that shows the SIGNED-IN viewer's
 * own photo to `photoSrc` (the viewer's saved photo, base-path
 * resolved, or the faded default path for the surface):
 *   - public header account button (#brian-menu-btn): authored
 *     generic person icon -> the photo, same 36px round slot the
 *     client wiring used to create after load;
 *   - admin topbar: authored faded-default <img> -> the photo;
 *   - Account Settings picture slot (#profile-picture-slot):
 *     authored black silhouette -> the photo filling the slot.
 * Each painted <img> is marked data-profile-photo-viewer so the
 * client wiring can find it whatever the photo URL looks like
 * (an https photo has no "avatar" in its path) and so the civil
 * overlay never themes it. No-op where a slot is absent (signed
 * out pages never reach here: the route only calls this with a
 * session user, so the Log In affordance keeps its icon).
 */
export function applyViewerProfilePhotoToHtml(
  html: string,
  photoSrc: string,
  kind: "saved" | "default",
): string {
  const src = escAttr(photoSrc);
  let out = html;
  // Public header account button icon slot.
  out = out.replace(
    /(<button[^>]*id="brian-menu-btn"[^>]*>\s*<span class="flex h-9 w-9 items-center justify-center rounded-full bg-white\/25" aria-hidden="true">)<svg[\s\S]*?<\/svg>(<\/span>)/,
    (_m, open: string, close: string) =>
      `${open}<img src="${src}" alt="" class="h-9 w-9 rounded-full object-cover"` +
      ` data-profile-photo-viewer="${kind}" />${close}`,
  );
  // Admin topbar avatar (authored faded default, alt="Brian").
  out = out.replace(
    /<img src="\.\.\/images\/avatar-default\.svg" alt="Brian" class="h-9 w-9 rounded-full object-cover"\s*\/?>/,
    `<img src="${src}" alt="Brian" class="h-9 w-9 rounded-full object-cover"` +
      ` data-profile-photo-viewer="${kind}" />`,
  );
  // Account Settings picture slot silhouette.
  out = out.replace(
    /(<span id="profile-picture-slot"[^>]*>)\s*<svg[\s\S]*?<\/svg>\s*(<\/span>)/,
    (_m, open: string, close: string) =>
      `${open}<img src="${src}" alt="" class="h-full w-full object-cover"` +
      ` data-profile-photo-viewer="${kind}" />${close}`,
  );
  return out;
}
