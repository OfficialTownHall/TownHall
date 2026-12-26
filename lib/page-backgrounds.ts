import { withBasePath } from "@/lib/base-path";
import { backgroundVeil, isThemeImageUrl, type BackgroundVeilTheme } from "@/lib/theme-backgrounds";

/**
 * Admin Template > Theme > Per-Page Faded Backgrounds: every public
 * page can have its own uploaded background image, shown faded
 * (auto-faded under a navy veil in the Default theme, green/slate
 * in Civil & Local Government, muted violet/amber in Non-Profit, so
 * headings stay readable) behind
 * that page's hero / sub-page header band — the same treatment on
 * all pages. Pages without a header band get it behind the top bar;
 * standalone pages (login, register, legal, …) get a light faded
 * page background. Each page has an on/off toggle: off keeps the
 * uploaded image stored but shows the normal theme background;
 * Reset removes the upload. An enabled per-page background wins
 * over the site-wide Theme hero/sub-page backgrounds for that page,
 * in both themes.
 *
 * Persisted as one JSON row in the existing SiteSetting table
 * (key "page_backgrounds", map of template file -> {enabled,image})
 * — no schema change / migration needed. Written only through the
 * validated /api/admin/page-backgrounds routes; the generic
 * /api/admin/settings endpoint refuses page_background* keys.
 * Uploads live in public/uploads/theme/ (page-bg-… filenames) and
 * are served by app/uploads/theme/[file]/route.ts.
 */

export const PAGE_BACKGROUNDS_SETTING_KEY = "page_backgrounds";

/** Every public page (top-level templates except the admin sign-in). */
export const PAGE_BACKGROUND_PAGES: { file: string; label: string }[] = [
  { file: "index.html", label: "Home" },
  { file: "townhall.html", label: "TownHall (Voting)" },
  { file: "blog.html", label: "Blog" },
  { file: "blog-post.html", label: "Blog Post" },
  { file: "board-meetings.html", label: "Board Meetings" },
  { file: "board-meetings-roberts-rules-ai-assistant.html", label: "Roberts Rules AI Assistant" },
  { file: "forum.html", label: "Forums" },
  { file: "forum-thread.html", label: "Forum Thread" },
  { file: "about-us.html", label: "About Us" },
  { file: "cooperative-webhosting.html", label: "Cooperative Web Hosting" },
  { file: "how-townhall-works.html", label: "How TownHall Works" },
  { file: "what-is-townhall.html", label: "What Is TownHall" },
  { file: "individual-petition-page.html", label: "Petition" },
  { file: "roadmap-and-priorities.html", label: "Roadmap & Priorities" },
  { file: "vote-history.html", label: "Vote History" },
  { file: "inverted-project-management-system.html", label: "Projects" },
  { file: "project-management-individual-page.html", label: "Project" },
  { file: "inverted-project-management-system-backlogs.html", label: "Backlogs" },
  { file: "inverted-project-management-system-releases.html", label: "Releases" },
  { file: "inverted-project-management-system-reports.html", label: "Project Reports" },
  { file: "expert-search.html", label: "Expert Search" },
  { file: "member-profile.html", label: "Member Profile" },
  { file: "member-profile-experience.html", label: "Member Experience" },
  { file: "member-profile-voting-history.html", label: "Member Voting History" },
  { file: "account-settings.html", label: "Account Settings" },
  { file: "security.html", label: "Security" },
  { file: "privacy-settings.html", label: "Privacy Settings" },
  { file: "notifications.html", label: "Notifications" },
  { file: "my-tickets.html", label: "My Tickets" },
  { file: "my-ticket.html", label: "My Ticket" },
  { file: "account-deactivation.html", label: "Account Deactivation" },
  { file: "support.html", label: "Support" },
  { file: "documentation.html", label: "Documentation" },
  { file: "login.html", label: "Login" },
  { file: "register.html", label: "Register" },
  { file: "forgot-password.html", label: "Forgot Password" },
  { file: "reset-password.html", label: "Reset Password" },
  { file: "privacy.html", label: "Privacy Policy" },
  { file: "terms-of-service.html", label: "Terms of Service" },
  { file: "cookie-policy.html", label: "Cookie Policy" },
  { file: "privacy-public.html", label: "Privacy Policy (public)" },
  { file: "terms-of-service-public.html", label: "Terms of Service (public)" },
  { file: "cookie-policy-public.html", label: "Cookie Policy (public)" },
  { file: "newsletter-unsubscribe.html", label: "Newsletter Unsubscribe" },
  { file: "plugin.html", label: "Plugin" },
];
export const PAGE_BACKGROUND_FILES = new Set(
  PAGE_BACKGROUND_PAGES.map((p) => p.file));

export interface PageBackground { enabled: boolean; image: string | null }
export type PageBackgrounds = Record<string, PageBackground>;

export class PageBackgroundValidationError extends Error {}

export function defaultPageBackgrounds(): PageBackgrounds {
  return Object.fromEntries(PAGE_BACKGROUND_PAGES.map(
    (p) => [p.file, { enabled: false, image: null }]));
}

export function isDefaultPageBackgrounds(b: PageBackgrounds): boolean {
  return PAGE_BACKGROUND_PAGES.every(
    (p) => !b[p.file]?.enabled && !b[p.file]?.image);
}

/** Lenient read path for the stored JSON. */
export function sanitizePageBackgrounds(raw: unknown): PageBackgrounds {
  const out = defaultPageBackgrounds();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [file, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!PAGE_BACKGROUND_FILES.has(file)) continue;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const v = value as Record<string, unknown>;
    const image = isThemeImageUrl(v.image) ? v.image : null;
    out[file] = { enabled: v.enabled === true && Boolean(image), image };
  }
  return out;
}

/**
 * Strict validation of a partial update {file: {enabled?, image?}}
 * merged over the current map (admin PATCH).
 */
export function validatePageBackgroundUpdate(
  raw: unknown, current: PageBackgrounds,
): PageBackgrounds {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new PageBackgroundValidationError("pages must be an object");
  const entries = Object.entries(raw as Record<string, unknown>);
  if (!entries.length)
    throw new PageBackgroundValidationError("Provide at least one page");
  const next: PageBackgrounds = JSON.parse(JSON.stringify(current));
  for (const [file, value] of entries) {
    if (!PAGE_BACKGROUND_FILES.has(file))
      throw new PageBackgroundValidationError(`Unknown page: ${file}`);
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new PageBackgroundValidationError(`${file} must be an object`);
    const v = value as Record<string, unknown>;
    for (const k of Object.keys(v))
      if (k !== "enabled" && k !== "image")
        throw new PageBackgroundValidationError(`Unknown field: ${file}.${k}`);
    const entry = { ...next[file] };
    if (v.enabled !== undefined) {
      if (typeof v.enabled !== "boolean")
        throw new PageBackgroundValidationError(
          `${file}.enabled must be true or false`);
      entry.enabled = v.enabled;
    }
    if (v.image !== undefined) {
      if (v.image !== null && !isThemeImageUrl(v.image))
        throw new PageBackgroundValidationError(
          `${file}.image must be an uploaded page background or null`);
      entry.image = v.image as string | null;
    }
    if (entry.enabled && !entry.image)
      throw new PageBackgroundValidationError(
        `Upload a faded background image for ${file} before turning it on`);
    next[file] = entry;
  }
  return next;
}

export async function getPageBackgrounds(): Promise<PageBackgrounds> {
  const { prisma } = await import("./prisma");
  const row = await prisma.siteSetting
    .findUnique({ where: { key: PAGE_BACKGROUNDS_SETTING_KEY } })
    .catch(() => null);
  if (!row) return defaultPageBackgrounds();
  try { return sanitizePageBackgrounds(JSON.parse(row.value)); }
  catch { return defaultPageBackgrounds(); }
}

export async function savePageBackgrounds(
  b: PageBackgrounds,
): Promise<PageBackgrounds> {
  const clean = sanitizePageBackgrounds(b);
  const { prisma } = await import("./prisma");
  if (isDefaultPageBackgrounds(clean)) {
    await prisma.siteSetting
      .delete({ where: { key: PAGE_BACKGROUNDS_SETTING_KEY } })
      .catch(() => {});
  } else {
    await prisma.siteSetting.upsert({
      where: { key: PAGE_BACKGROUNDS_SETTING_KEY },
      create: {
        key: PAGE_BACKGROUNDS_SETTING_KEY, value: JSON.stringify(clean),
      },
      update: { value: JSON.stringify(clean) },
    });
  }
  return clean;
}

export async function resetPageBackgrounds(): Promise<void> {
  const { prisma } = await import("./prisma");
  await prisma.siteSetting
    .delete({ where: { key: PAGE_BACKGROUNDS_SETTING_KEY } })
    .catch(() => {});
}

export function collectPageBackgroundUploads(b: PageBackgrounds): string[] {
  return [...new Set(PAGE_BACKGROUND_PAGES
    .map((p) => b[p.file]?.image)
    .filter((u): u is string => isThemeImageUrl(u)))];
}

/**
 * Faded-background CSS for one page. The veil matches the faded
 * sub-header treatment: navy/blue in Default, each vertical
 * theme's own deep/primary veil otherwise. Standalone pages (no header
 * band/top bar) fade under a
 * light veil as the page background instead.
 */
/** Active theme's own background image for a page (Brian
 * 2026-12-20): the faded sub-header photo the public page shows
 * under that theme — vertical themes rotate their seven photos by
 * page-name hash (public/js/vertical-theme.js ROTATE), Default
 * uses the template hero image. Admin per-page previews show this
 * until an upload replaces it. */
const THEME_ROTATE: Record<string, string[]> = {
  "civil-government": ["civil/civil-audience-meeting.jpg", "civil/civil-townhall.jpg", "civil/civil-ballot-box.jpg", "civil/civil-meetings.jpg", "civil/civil-residents.jpg", "civil/civil-projects.jpg", "civil/civil-budget-analytics.jpg"],
  "non-profit": ["nonprofit/nonprofit-volunteers.jpg", "nonprofit/nonprofit-community.jpg", "nonprofit/nonprofit-food-pantry.jpg", "nonprofit/nonprofit-mentoring.jpg", "nonprofit/nonprofit-supporters.jpg", "nonprofit/nonprofit-programs.jpg", "nonprofit/nonprofit-impact.jpg"],
  "credit-unions": ["credit-unions/credit-unions-meeting.jpg", "credit-unions/credit-unions-community.jpg", "credit-unions/credit-unions-ballot.jpg", "credit-unions/credit-unions-meetings.jpg", "credit-unions/credit-unions-members.jpg", "credit-unions/credit-unions-projects.jpg", "credit-unions/credit-unions-impact.jpg"],
  "homeowners-associations": ["homeowners-associations/homeowners-associations-meeting.jpg", "homeowners-associations/homeowners-associations-community.jpg", "homeowners-associations/homeowners-associations-ballot.jpg", "homeowners-associations/homeowners-associations-meetings.jpg", "homeowners-associations/homeowners-associations-members.jpg", "homeowners-associations/homeowners-associations-projects.jpg", "homeowners-associations/homeowners-associations-impact.jpg"],
  "healthcare": ["healthcare/healthcare-meeting.jpg", "healthcare/healthcare-community.jpg", "healthcare/healthcare-ballot.jpg", "healthcare/healthcare-meetings.jpg", "healthcare/healthcare-members.jpg", "healthcare/healthcare-projects.jpg", "healthcare/healthcare-impact.jpg"],
  "education": ["education/education-meeting.jpg", "education/education-community.jpg", "education/education-ballot.jpg", "education/education-meetings.jpg", "education/education-members.jpg", "education/education-projects.jpg", "education/education-impact.jpg"],
  "technology": ["technology/technology-meeting.jpg", "technology/technology-community.jpg", "technology/technology-ballot.jpg", "technology/technology-meetings.jpg", "technology/technology-members.jpg", "technology/technology-projects.jpg", "technology/technology-impact.jpg"],
  "trade-associations": ["trade-associations/trade-associations-meeting.jpg", "trade-associations/trade-associations-community.jpg", "trade-associations/trade-associations-ballot.jpg", "trade-associations/trade-associations-meetings.jpg", "trade-associations/trade-associations-members.jpg", "trade-associations/trade-associations-projects.jpg", "trade-associations/trade-associations-impact.jpg"],
};
export const THEME_BACKGROUND_LABELS: Record<string, string> = {
  "civil-government": "Civil & Local Government", "non-profit": "Non-Profit",
  "credit-unions": "Credit Unions", "homeowners-associations": "Home Owners Associations",
  healthcare: "Healthcare", education: "Education",
  technology: "Technology", "trade-associations": "Trade Associations",
};
export function themePageBackgroundImage(theme: string, file: string): string {
  const rotate = THEME_ROTATE[theme];
  if (!rotate) return "/images/uploaded/Index/hero-background-large.png";
  const name = file.replace(/\.html$/, "");
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return "/images/" + rotate[h % rotate.length];
}
export function themePageBackgroundDefaults(theme: string): Record<string, string> {
  return Object.fromEntries(PAGE_BACKGROUND_PAGES.map(
    (p) => [p.file, themePageBackgroundImage(theme, p.file)]));
}

export function pageBackgroundCss(
  html: string, entry: PageBackground,
  civil: BackgroundVeilTheme = false,
): string {
  if (!entry.enabled || !entry.image) return "";
  const url = `url("${withBasePath(entry.image)}")`;
  const themeVeil = backgroundVeil(civil);
  const veil = themeVeil
    ? themeVeil.page
    : "linear-gradient(rgba(13,27,46,0.84),rgba(21,82,130,0.8))";
  const band = `background-image:${veil},${url} !important;` +
    "background-size:cover !important;background-position:center !important;" +
    "background-repeat:no-repeat !important;" +
    `background-color:${themeVeil ? themeVeil.background : "#0d1b2e"} !important`;
  if (/class="[^"]*\b(?:hex-bg|subpage-header-bg)\b/.test(html))
    return `.hex-bg,.subpage-header-bg{${band}}`;
  if (/class="[^"]*\btopbar-bg\b/.test(html))
    return `.topbar-bg{${band}}`;
  return "body{background-image:" +
    `linear-gradient(rgba(255,255,255,0.88),rgba(255,255,255,0.93)),${url} !important;` +
    "background-size:cover !important;background-position:center !important;" +
    "background-repeat:no-repeat !important;background-attachment:fixed !important}";
}

/** Apply a page's faded background (no-op when toggled off / none). */
export function applyPageBackgroundToHtml(
  html: string, entry: PageBackground | undefined,
  civil: BackgroundVeilTheme = false,
): string {
  if (!entry) return html;
  const css = pageBackgroundCss(html, entry, civil);
  if (!css) return html;
  const style = `<style id="th-page-background">\n${css}\n</style>`;
  let out = /<\/head>/i.test(html)
    ? html.replace(/<\/head>/i, () => `${style}</head>`)
    : style + html;
  out = out.replace(/<html\b([^>]*)>/i,
    (_m, attrs: string) => `<html${attrs} data-th-page-bg="custom">`);
  return out;
}
