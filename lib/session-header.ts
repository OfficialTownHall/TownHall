/**
 * Session-aware public top bar (Brian 2026-12-27).
 *
 * The shipped public templates author every account item at once:
 * "My Profile", the user photo dropdown (#brian-menu-wrap), "Join
 * Now" and "Login". The route knows the session, so it paints the
 * correct set server-side at first paint (no flash, no reliance
 * on window.__TH__ client toggling):
 *
 * - Signed in: "Join Now" and "Login" are removed; "My Profile"
 *   and the "User <FirstName>" photo dropdown stay (Brian
 *   2026-12-27; the viewer's photo is painted by
 *   lib/profile-photo.ts, the first name here). Its options are
 *   authored in every template: My Profile, My Tickets,
 *   Notifications, Vote History, Account Settings, Log Out.
 * - Signed out: "My Profile" and the user dropdown/photo are
 *   removed; "Join Now" and "Login" stay.
 *
 * Only the account navigation (aria-label="Account") is touched,
 * so Join Now / Login calls to action in page content are never
 * removed. Pages without an account nav are returned unchanged.
 * Admin surfaces are never passed here by the route. Template-IA
 * pages get the same treatment in lib/template-runtime.ts, which
 * builds its header from the session instead of editing markup.
 */

export type SessionHeaderUser = {
  name: string;
  /** Viewer photo URL for template-IA headers (already resolved
   *  by the route); normal pages paint it via profile-photo. */
  avatarSrc?: string | null;
};

/** End index (exclusive) of the element starting at `start`,
 *  counting nested elements of the same tag. */
function elementEnd(html: string, start: number, tag: string): number {
  const tagRe = new RegExp(`<(/?)${tag}\\b(?:[^>"']|"[^"]*"|'[^']*')*(/?)>`, "gi");
  tagRe.lastIndex = start;
  let depth = 0;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    if (m[1] === "/") {
      if (--depth === 0) return tagRe.lastIndex;
    } else if (m[2] !== "/") {
      depth++;
    }
  }
  return html.length;
}

/** Remove the element starting at `start`, plus an immediately
 *  adjacent "|" separator span (before it, else after it) so the
 *  top bar never shows a dangling divider. */
function removeElementWithSeparator(
  html: string,
  start: number,
  tag: string,
): string {
  const end = elementEnd(html, start, tag);
  const separator =
    /<span\b[^>]*class="[^"]*text-white\/40[^"]*"[^>]*>\s*\|\s*<\/span>/;
  const before = html.slice(0, start);
  const beforeMatch = new RegExp(separator.source + "\\s*$").exec(before);
  if (beforeMatch) {
    return before.slice(0, beforeMatch.index) + html.slice(end);
  }
  const after = html.slice(end);
  const afterMatch = new RegExp("^\\s*" + separator.source).exec(after);
  if (afterMatch) {
    return before + after.slice(afterMatch[0].length);
  }
  return before + after;
}

/** Find an anchor in `region` by href + visible text. Returns its
 *  start index in the region, or -1. */
function findAnchor(
  region: string,
  hrefs: string[],
  text: string,
): number {
  const anchorRe = /<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(region)) !== null) {
    const href = /\bhref="([^"]*)"/i.exec(m[0])?.[1] ?? "";
    if (!hrefs.includes(href)) continue;
    const end = elementEnd(region, m.index, "a");
    const innerText = region.slice(m.index, end)
      .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    if (innerText === text) return m.index;
  }
  return -1;
}

function removeAnchor(
  region: string,
  hrefs: string[],
  text: string,
): string {
  const at = findAnchor(region, hrefs, text);
  return at < 0 ? region : removeElementWithSeparator(region, at, "a");
}

function escapeHtmlText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Apply the session state to a public page's account top bar.
 * `user` is the signed-in viewer, or null when signed out.
 */
export function applySessionHeaderToHtml(
  html: string,
  user: SessionHeaderUser | null,
): string {
  const navStart = html.search(
    /<nav\b(?:[^>"']|"[^"]*"|'[^']*')*aria-label="Account"(?:[^>"']|"[^"]*"|'[^']*')*>/i,
  );
  if (navStart < 0) return html;
  const navEnd = elementEnd(html, navStart, "nav");
  let region = html.slice(navStart, navEnd);

  if (user) {
    // Signed in: no Join Now / Login in the top bar.
    region = removeAnchor(region, ["register.html", "/register.html"],
      "Join Now");
    region = removeAnchor(region, ["login.html", "/login.html"], "Login");
    // Paint the viewer's first name into the dropdown button at
    // first paint (templates author "Brian"; app-wiring also
    // repaints it, this just avoids the wrong name flashing).
    const firstName = user.name.trim().split(/\s+/)[0] || "Member";
    region = region.replace(
      /(id="brian-menu-btn"[\s\S]*?<\/span>)\s*[^<]+?(\s*<span aria-hidden="true")/,
      (_m, pre: string, post: string) =>
        `${pre}\n          User ${escapeHtmlText(firstName)}${post}`,
    );
  } else {
    // Signed out: no My Profile link, no user dropdown/photo.
    // They sit side by side (… | My Profile [dropdown] | Join
    // Now …): remove the pair as one block plus the separator
    // after it, keeping the separator before it so GitHub and
    // Join Now stay divided.
    const profileAt = findAnchor(
      region, ["#", "member-profile.html", "/member-profile.html"],
      "My Profile");
    const wrapAt = region.search(
      /<div\b(?:[^>"']|"[^"]*"|'[^']*')*id="brian-menu-wrap"/i);
    if (profileAt >= 0 && wrapAt > profileAt &&
        /^\s*$/.test(region.slice(
          elementEnd(region, profileAt, "a"), wrapAt))) {
      const blockEnd = elementEnd(region, wrapAt, "div");
      const after = region.slice(blockEnd);
      const sep = /^\s*<span\b[^>]*class="[^"]*text-white\/40[^"]*"[^>]*>\s*\|\s*<\/span>/
        .exec(after);
      region = region.slice(0, profileAt) +
        after.slice(sep ? sep[0].length : 0);
    } else {
      if (profileAt >= 0) {
        region = removeElementWithSeparator(region, profileAt, "a");
      }
      const wrapNow = region.search(
        /<div\b(?:[^>"']|"[^"]*"|'[^']*')*id="brian-menu-wrap"/i);
      if (wrapNow >= 0) {
        region = removeElementWithSeparator(region, wrapNow, "div");
      }
    }
  }
  return html.slice(0, navStart) + region + html.slice(navEnd);
}
