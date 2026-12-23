/**
 * Admin > Settings > GitHub URL: controls the GitHub link in the
 * public top bar (the account nav at the top of every public page).
 *
 * Persisted as one row in the existing SiteSetting table
 * (key "github_url") through the generic /api/admin/settings
 * endpoint, whose allowlist includes this key and validates it
 * with sanitizeGithubUrl below — no schema change needed.
 *
 * Behaviour (both vertical themes; the admin panel has no top-bar
 * GitHub link and is never touched):
 *   - unset / empty: the top-bar GitHub link (and its separator)
 *     is removed server-side, so it is absent on first paint;
 *   - set: the link is shown pointing at exactly the saved URL.
 * Only the top-bar link is controlled — GitHub links inside page
 * content (project/roadmap cards, member profiles) are untouched.
 */

export const GITHUB_URL_SETTING_KEY = "github_url";

/**
 * Validate an admin-entered GitHub URL. Returns the trimmed URL
 * exactly as entered (case, path, query and trailing slash kept,
 * so the top bar shows precisely what was saved), or null when
 * blank/invalid. Only full http:// or https:// addresses are
 * accepted — no javascript:/data: or relative URLs.
 */
export function sanitizeGithubUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!v || v.length > 500 || /[\s"'<>\\]/.test(v)) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname || url.username || url.password) return null;
  return v;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/**
 * The authored top-bar GitHub anchor, identical in every public
 * template: the hard-coded repository href, the GitHub mark and
 * the "GitHub" label, followed by its "|" separator. Content
 * GitHub links use other classes/hrefs and never match this.
 */
const TOPBAR_GITHUB_RE =
  /<a href="https:\/\/github\.com\/webhostingcoopteam\/townhall" target="_blank" rel="noreferrer" class="flex items-center gap-2 hover:underline">[\s\S]*?GitHub\s*<\/a>(\s*<span class="hidden text-white\/40 sm:inline">\|<\/span>)?/g;

/**
 * Apply the GitHub URL setting to a public template page:
 * a saved URL rewrites the top-bar href to exactly that URL
 * (marked data-vertical-keep so the Civil overlay never rewrites
 * it); no URL removes the link and its separator entirely.
 */
export function applyGithubUrlToHtml(
  html: string,
  githubUrl: string | null | undefined,
): string {
  const url = sanitizeGithubUrl(githubUrl ?? "");
  if (!url) return html.replace(TOPBAR_GITHUB_RE, "");
  return html.replace(TOPBAR_GITHUB_RE, (anchor) => {
    const link = anchor.replace(
      /href="[^"]*"/,
      () => `href="${escapeAttr(url)}" data-github-topbar="1" data-vertical-keep`,
    );
    return link;
  });
}
