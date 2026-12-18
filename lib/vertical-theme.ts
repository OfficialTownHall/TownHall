import { withBasePath } from "@/lib/base-path";

/**
 * Admin Template > Theme: site-wide vertical theme selector.
 *   "default"          — Current / Default: the TownHall site
 *                        exactly as shipped (nothing injected).
 *   "civil-government" — Civil & Local Government: the fictional
 *                        City of Riverton demo.
 *
 * Persisted as one row in the existing SiteSetting table
 * (key "vertical_theme") — no schema change / migration needed.
 * It is written through the generic /api/admin/settings endpoint,
 * whose allowlist includes this key and validates the value to
 * "default" | "civil-government" (manage_settings role-gated there).
 * Each theme has its own default colour scheme (selector cards
 * show swatches + hex: Default TownHall Blue #2e7cc0/#f59e0b,
 * Civil #1b5e43/#b9975b — lib/styles.ts themeDefaultScheme); an
 * actual switch resets any Styles colours in the same transaction
 * so the new theme's default scheme applies, logo/font kept.
 *
 * Application is a presentation overlay only — demo/database records
 * are never modified, so switching back to Default restores the
 * original site exactly:
 *   - server-side here (app/[...slug]/route.ts): civil <title>, meta
 *     description / Open Graph / Twitter tags and the footer company
 *     name, so first paint and social crawlers already see the civil
 *     branding. The logo is NOT theme-dependent: header/footer/admin
 *     always use the promotional townhall.software logo by default
 *     (a Styles upload may override the public header/footer), and
 *     the favicon is that same promo logo in both themes;
 *   - client-side (public/js/vertical-theme.js, injected only when
 *     civil is active, plus on the Admin Theme page so the selector
 *     cards work in both themes): rewrites branding/demo text and
 *     imagery in the rendered page, including API-hydrated lists via
 *     MutationObserver. The script reads the active theme from
 *     window.__TH__.verticalTheme, injected by the template route.
 */

export const VERTICAL_THEME_SETTING_KEY = "vertical_theme";
export const VERTICAL_THEMES = ["default", "civil-government"] as const;
export type VerticalTheme = (typeof VERTICAL_THEMES)[number];

export const CIVIL_COMPANY_NAME = "City of Riverton";
/* Promo logo (both themes; kept here for callers/tests that name it). */
export const PROMO_LOGO_URL = "/images/app-logo.svg";
export const PROMO_FOOTER_LOGO_URL = "/images/app-logo-footer.svg";
export const CIVIL_OG_IMAGE_URL = "/images/civil/civil-audience-meeting.jpg";
export const CIVIL_DESCRIPTION =
  "City of Riverton TownHall: petitions, public comment, city council meetings, " +
  "roads, parks, zoning, budget, public safety, utilities, library and transit — " +
  "residents deciding local government priorities together.";

export function sanitizeVerticalTheme(raw: unknown): VerticalTheme {
  return raw === "civil-government" ? "civil-government" : "default";
}

export async function getVerticalTheme(): Promise<VerticalTheme> {
  // Lazy import keeps the pure helpers above importable in tests
  // without a database configuration.
  const { prisma } = await import("./prisma");
  const row = await prisma.siteSetting
    .findUnique({ where: { key: VERTICAL_THEME_SETTING_KEY } })
    .catch(() => null);
  return sanitizeVerticalTheme(row?.value);
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Civil page title derived from the authored title. */
export function civilTitle(authored: string): string {
  let title = authored
    .replace(/&mdash;/g, "—").replace(/&amp;/g, "&")
    .replace(/TownHall Blog/g, "City of Riverton Blog")
    .replace(/Board Meetings/g, "City Council Meetings")
    .replace(/Board Meeting/g, "City Council Meeting")
    .replace(/Directors Meeting/g, "City Council Meeting")
    .replace(/Cooperative Web Hosting/g, "City Services")
    .replace(/Member-Owned Hosting/g, "Resident-Led City Government")
    .replace(/Website Statistics/g, "City Budget Dashboard")
    .replace(/Petition: Code This Design in Next\.js/g, "Petition: Build the Resident Portal")
    .trim();
  if (!/Riverton/.test(title)) {
    title = /TownHall/.test(title)
      ? title.replace(/TownHall/, `${CIVIL_COMPANY_NAME} TownHall`)
      : `${title} — ${CIVIL_COMPANY_NAME} TownHall`;
  }
  return title;
}

function setMeta(html: string, attr: string, name: string, value: string): string {
  const re = new RegExp(
    `<meta\\b[^>]*\\b${attr}="${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`, "i");
  const tag = `<meta ${attr}="${name}" content="${escapeAttr(value)}">`;
  if (re.test(html)) return html.replace(re, tag);
  return /<\/head>/i.test(html)
    ? html.replace(/<\/head>/i, `  ${tag}\n</head>`)
    : tag + html;
}

/**
 * Apply the civil branding that must be right in the served HTML:
 * title/meta/OG and footer copyright name. An explicitly saved
 * copyright name (Admin > Header & Footer > Copyright Name) wins
 * over the civil default; only an untouched copyright name becomes
 * City of Riverton. Logo and favicon are
 * deliberately untouched — the promo logo is permanent in both
 * themes (and in the admin panel, which never gets this pass).
 * Body/demo-content rewriting is the client overlay's job.
 */
export function applyCivilThemeToHtml(
  html: string,
  companyName?: string | null,
  companyNameExplicit = false,
): string {
  const ogImage = withBasePath(CIVIL_OG_IMAGE_URL);

  let title = `${CIVIL_COMPANY_NAME} TownHall`;
  let out = html.replace(/<title>([^<]*)<\/title>/i, (_m, inner: string) => {
    title = civilTitle(inner);
    return `<title>${escapeAttr(title)}</title>`;
  });

  out = setMeta(out, "name", "description", CIVIL_DESCRIPTION);
  out = setMeta(out, "property", "og:title", title);
  out = setMeta(out, "property", "og:description", CIVIL_DESCRIPTION);
  out = setMeta(out, "property", "og:type", "website");
  out = setMeta(out, "property", "og:site_name", `${CIVIL_COMPANY_NAME} TownHall`);
  out = setMeta(out, "property", "og:image", ogImage);
  out = setMeta(out, "name", "twitter:card", "summary_large_image");
  out = setMeta(out, "name", "twitter:title", title);
  out = setMeta(out, "name", "twitter:description", CIVIL_DESCRIPTION);
  out = setMeta(out, "name", "twitter:image", ogImage);

  /* Footer copyright name. Explicitly saved (Header & Footer >
     Copyright Name): that name wins in this theme too — it is
     already applied server-side wrapped in data-vertical-keep
     (lib/header-footer.ts); if the authored holder is still here
     (direct callers), put the saved name in, wrapped the same way.
     Untouched: the civil copyright holder is City of Riverton. */
  const custom = (companyName ?? "").replace(/\s+/g, " ").trim();
  if (companyNameExplicit && custom && !/[<>]/.test(custom)) {
    out = out.replace(
      /(Copyright\s+(?:©|&copy;)\s+\d{4}\s+)TownHall/g,
      (_m, prefix: string) =>
        `${prefix}<span data-vertical-keep>${escapeAttr(custom)}</span>`,
    );
  } else {
    const holders = ["TownHall"];
    if (custom && custom !== "TownHall") {
      holders.push(escapeAttr(custom).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    }
    out = out.replace(
      new RegExp(`(Copyright\\s+(?:©|&copy;)\\s+\\d{4}\\s+)(?:${holders.join("|")})`, "g"),
      `$1${CIVIL_COMPANY_NAME}`,
    );
  }

  out = out.replace(
    /<html\b([^>]*)>/i,
    `<html$1 data-vertical-theme="civil-government">`,
  );
  return out;
}
