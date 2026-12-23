/**
 * Member profile addresses (Brian, 2026-12-18).
 *
 * A member's saved Complete Profile slug (`User.profileUrl`) and
 * their username (`User.username`, set in Account Settings /
 * Complete Profile step 1) are both real app routes:
 *
 *   /<profileUrl>   e.g. /brian-modansky
 *   /<username>     e.g. /DavinciEffect, /emily.chen
 *
 * The catch-all template route (app/[...slug]/route.ts) resolves a
 * single-segment path against these two columns (profileUrl first,
 * then username) and serves templates/member-profile.html for that
 * member, with the member's identity painted server-side (below)
 * and window.__TH__.profileUserId set so the client wiring loads
 * that member instead of the signed-in one. An unknown slug is a
 * 404; a known slug for a signed-out visitor redirects to the
 * member login with `next` back to the slug, exactly like
 * member-profile.html (profiles stay member-only pages).
 *
 * No schema change: both columns already exist and are unique
 * (migrations 11/12). Cross-column collisions (one member's
 * username equal to another's profileUrl) are rejected at save
 * time in PATCH /api/me/profile and avoided by registration's
 * auto-username, so a slug can only ever name one member. A
 * legacy collision still resolves deterministically: the
 * profileUrl owner wins.
 */

// Complete Profile step 2 slug: 3-40 letters/numbers/dashes.
export const PROFILE_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,39}$/;
// Either address form: profileUrl (above) or username (3-30,
// dots/underscores/dashes — lib/account-settings.ts USERNAME_RE).
// The route accepts up to the longer of the two.
export const PROFILE_ROUTE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/;

/**
 * Words a member may not claim as a profileUrl or username: the
 * app's own routes and every template page name, so a profile
 * address can never shadow (or be shadowed by) a site page if an
 * extensionless alias is added later. Enforced on save; the route
 * itself still resolves a legacy saved value (explicit app routes
 * such as /admin and /register are matched first and win).
 */
export const RESERVED_PROFILE_SLUGS = new Set([
  // App routes / namespaces
  "admin", "admin-login", "api", "uploads", "images", "css", "js",
  "login", "register", "forgot-password", "reset-password",
  "favicon.ico", "robots.txt", "sitemap.xml",
  // Previously reserved
  "blog", "townhall", "forum", "forums", "meetings", "projects",
  "member-profile", "account-settings", "privacy", "terms-of-service",
  "cookie-policy", "support", "help", "www", "webhosting", "coop",
  // Template page names (templates/*.html)
  "about-us", "account-deactivation", "blog-post",
  "board-meetings", "board-meetings-roberts-rules-ai-assistant",
  "cookie-policy-public", "cooperative-webhosting", "documentation",
  "expert-search", "forum-thread", "how-townhall-works",
  "index", "individual-petition-page",
  "inverted-project-management-system",
  "inverted-project-management-system-backlogs",
  "inverted-project-management-system-releases",
  "inverted-project-management-system-reports",
  "member-profile-experience", "member-profile-voting-history",
  "my-tickets", "my-ticket",
  "notifications", "privacy-public", "privacy-settings",
  "project-management-individual-page", "roadmap-and-priorities",
  "security", "terms-of-service-public", "vote-history",
  "what-is-townhall",
]);

export function isReservedProfileSlug(slug: string): boolean {
  return RESERVED_PROFILE_SLUGS.has(slug.trim().toLowerCase());
}

/** A single URL segment that could be a member profile address. */
export function isProfileRouteCandidate(segment: string): boolean {
  return (
    PROFILE_ROUTE_RE.test(segment) &&
    !segment.includes("..") &&
    !segment.endsWith(".") &&
    !/\.html?$/i.test(segment)
  );
}

export type ProfileSlugOwner = {
  profileUrl?: string | null;
  username?: string | null;
};

/** The member's canonical profile slug: profileUrl, else username. */
export function canonicalProfileSlug(
  user: ProfileSlugOwner | null | undefined,
): string | null {
  const slug = (user?.profileUrl || user?.username || "").trim();
  return slug && isProfileRouteCandidate(slug) ? slug : null;
}

/** Root-absolute profile path ("/<slug>"), or null with no slug. */
export function profilePathFor(
  user: ProfileSlugOwner | null | undefined,
): string | null {
  const slug = canonicalProfileSlug(user);
  return slug ? `/${encodeURIComponent(slug)}` : null;
}

export type ProfileOwner = {
  id: number;
  name: string;
  role: string;
  status: string;
  username: string | null;
  profileUrl: string | null;
  avatar: string | null;
  coverPhoto: string | null;
  settings: {
    profileVisibility: string | null;
    profilePublic: boolean | null;
    showRealName: boolean | null;
  } | null;
};

type ProfileOwnerFinder = {
  user: {
    findUnique: (args: {
      where: { profileUrl: string } | { username: string };
      select: Record<string, unknown>;
    }) => Promise<ProfileOwner | null>;
  };
};

const OWNER_SELECT = {
  id: true, name: true, role: true, status: true,
  username: true, profileUrl: true, avatar: true, coverPhoto: true,
  settings: {
    select: {
      profileVisibility: true, profilePublic: true, showRealName: true,
    },
  },
} as const;

/**
 * Resolve a profile address to its member, or null. profileUrl is
 * checked before username so a legacy cross-column collision has
 * one deterministic owner. Matching relies on the database's
 * case-insensitive collation (MySQL default), the same assumption
 * sign-in by username already makes (lib/auth.ts).
 */
export async function resolveProfileOwner(
  db: ProfileOwnerFinder,
  slug: string,
): Promise<ProfileOwner | null> {
  if (!isProfileRouteCandidate(slug)) return null;
  const byProfileUrl = await db.user
    .findUnique({ where: { profileUrl: slug }, select: { ...OWNER_SELECT } })
    .catch(() => null);
  if (byProfileUrl) return byProfileUrl;
  return db.user
    .findUnique({ where: { username: slug }, select: { ...OWNER_SELECT } })
    .catch(() => null);
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Paint the profile owner's identity into member-profile.html
 * before it is sent, so the first frame is already that member —
 * not the authored Brian Modansky placeholder swapped in later by
 * the client wiring (which still hydrates votes/experience/etc.
 * and repaints the same values). Rewrites <title>, the
 * description/Open Graph/Twitter meta, the <h1>, the "About
 * <first name>" spans, the main photo (when `avatarSrc` is given)
 * and the URL line: `profileHref` (already base-path resolved) is
 * the link target and `profileUrlText` its visible text; with no
 * slug the URL line is hidden instead of showing someone else's
 * address (complete-profile.js unhides it when a slug is saved).
 */
export function applyProfileIdentityToHtml(
  html: string,
  identity: {
    displayName: string;
    profileHref: string | null;
    profileUrlText: string | null;
    avatarSrc?: string | null;
  },
): string {
  const name = identity.displayName.trim() || "TownHall Member";
  const first = name.split(/\s+/)[0];
  const title = `${name} — Member Profile | TownHall`;
  const description = `View ${name}'s TownHall member profile, votes, and contributions.`;
  let out = html;
  out = out.replace(/<title>[^<]*<\/title>/i, () => `<title>${escHtml(title)}</title>`);
  out = out.replace(
    /(<meta name="description" content=")[^"]*(")/i,
    (_m, a: string, b: string) => `${a}${escHtml(description)}${b}`,
  );
  out = out.replace(
    /(<meta property="og:title" content=")[^"]*(")/i,
    (_m, a: string, b: string) => `${a}${escHtml(title)}${b}`,
  );
  out = out.replace(
    /(<meta property="og:description" content=")[^"]*(")/i,
    (_m, a: string, b: string) => `${a}${escHtml(description)}${b}`,
  );
  out = out.replace(
    /(<meta name="twitter:title" content=")[^"]*(")/i,
    (_m, a: string, b: string) => `${a}${escHtml(title)}${b}`,
  );
  out = out.replace(
    /(<meta name="twitter:description" content=")[^"]*(")/i,
    (_m, a: string, b: string) => `${a}${escHtml(description)}${b}`,
  );
  if (identity.profileHref) {
    const canonical =
      `<link rel="canonical" href="${escHtml(identity.profileHref)}" />`;
    out = /<link rel="canonical"[^>]*>/i.test(out)
      ? out.replace(/<link rel="canonical"[^>]*>/i, () => canonical)
      : out.replace(/<\/head>/i, () => `  ${canonical}\n</head>`);
  }
  // The profile <h1> (authored with the demo member's name).
  out = out.replace(
    /(<h1 class="pt-10 text-4xl font-medium md:text-5xl">)[^<]*(<\/h1>)/,
    (_m, a: string, b: string) => `${a}${escHtml(name)}${b}`,
  );
  out = out.replace(
    /(<span data-about-firstname>)[^<]*(<\/span>)/g,
    (_m, a: string, b: string) => `${a}${escHtml(first)}${b}`,
  );
  if (identity.avatarSrc) {
    out = out.replace(
      /(<img id="profile-main-photo"[^>]*\bsrc=")[^"]*(")/,
      (_m, a: string, b: string) => `${a}${escHtml(identity.avatarSrc!)}${b}`,
    );
    out = out.replace(
      /(<img id="profile-main-photo"[^>]*\balt=")[^"]*(")/,
      (_m, a: string, b: string) => `${a}${escHtml(name)}${b}`,
    );
  }
  // URL line: the member's own address, same-tab, or hidden.
  out = out.replace(
    /<p class="mb-8 mt-2 text-sm">(<span class="font-bold">URL:<\/span> )<a id="profile-url-link"[^>]*>[^<]*<\/a><\/p>/,
    (_m, label: string) =>
      identity.profileHref
        ? `<p class="mb-8 mt-2 text-sm">${label}` +
          `<a id="profile-url-link" href="${escHtml(identity.profileHref)}" ` +
          `class="italic text-brand hover:underline">` +
          `${escHtml(identity.profileUrlText || identity.profileHref)}</a></p>`
        : `<p class="mb-8 mt-2 hidden text-sm">${label}` +
          `<a id="profile-url-link" href="#" ` +
          `class="italic text-brand hover:underline"></a></p>`,
  );
  return out;
}
