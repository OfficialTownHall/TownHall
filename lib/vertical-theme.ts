import { withBasePath } from "@/lib/base-path";

/**
 * Admin Template > Theme: site-wide vertical theme selector.
 *   "default"                  — Current / Default: the TownHall site
 *                                exactly as shipped (nothing injected).
 *   "civil-government"         — Civil & Local Government: the fictional
 *                                City of Riverton demo.
 *   "non-profit"               — Non-Profit: the fictional Bright Futures
 *                                Foundation demo.
 *   "credit-unions"            — Credit Unions: Harbor Federal Credit Union.
 *   "homeowners-associations"  — Home Owners Associations: Maple Grove
 *                                Homeowners Association.
 *   "healthcare"               — Healthcare: Willow Creek Health Alliance.
 *   "education"                — Education: Riverbend School District.
 *   "technology"               — Technology: Northstar Technology Collective.
 *   "trade-associations"       — Trade Associations: United Builders
 *                                Trade Association.
 * All organisations above are fictional demos.
 *
 * Persisted as one row in the existing SiteSetting table
 * (key "vertical_theme") — no schema change / migration needed.
 * It is written through the generic /api/admin/settings endpoint,
 * whose allowlist includes this key and validates the value against
 * VERTICAL_THEMES (manage_settings role-gated there). Each theme has
 * its own default colour scheme (selector cards show swatches + hex;
 * lib/styles.ts themeDefaultScheme — no two schemes are the same);
 * an actual switch resets any Styles colours in the same transaction
 * so the new theme's default scheme applies, logo/font kept.
 *
 * Application is a presentation overlay only — demo/database records
 * are never modified, so switching back to Default restores the
 * original site exactly. There is no per-theme seed data: the seeded
 * demo content (petitions at 0 votes / INCOMPLETE, blog, meetings,
 * forums, projects, members) is re-presented per vertical by:
 *   - server-side here (app/[...slug]/route.ts): themed <title>,
 *     meta description / Open Graph / Twitter tags and the footer
 *     company name, so first paint and social crawlers already see
 *     the themed branding. The logo is NOT theme-dependent:
 *     header/footer/admin always use the promotional
 *     townhall.software logo by default (a Styles upload may
 *     override the public header/footer), and the favicon is that
 *     same promo logo in every theme;
 *   - client-side (public/js/vertical-theme.js, injected only when
 *     a vertical theme is active, plus on the Admin Theme page so
 *     the selector cards work in every theme): rewrites
 *     branding/demo text and
 *     imagery in the rendered page, including API-hydrated lists via
 *     MutationObserver. The script reads the active theme from
 *     window.__TH__.verticalTheme, injected by the template route.
 */

export const VERTICAL_THEME_SETTING_KEY = "vertical_theme";
export const VERTICAL_THEMES = [
  "default", "civil-government", "non-profit", "credit-unions",
  "homeowners-associations", "healthcare", "education", "technology",
  "trade-associations",
] as const;
export type VerticalTheme = (typeof VERTICAL_THEMES)[number];
export type NonDefaultVerticalTheme = Exclude<VerticalTheme, "default">;

export const CIVIL_COMPANY_NAME = "City of Riverton";
export const NON_PROFIT_COMPANY_NAME = "Bright Futures Foundation";
/* Promo logo (every theme; kept here for callers/tests that name it). */
export const PROMO_LOGO_URL = "/images/app-logo.svg";
export const PROMO_FOOTER_LOGO_URL = "/images/app-logo-footer.svg";
export const CIVIL_OG_IMAGE_URL = "/images/civil/civil-audience-meeting.jpg";
export const NON_PROFIT_OG_IMAGE_URL = "/images/nonprofit/nonprofit-volunteers.jpg";
export const CIVIL_DESCRIPTION =
  "City of Riverton TownHall: petitions, public comment, city council meetings, " +
  "roads, parks, zoning, budget, public safety, utilities, library and transit — " +
  "residents deciding local government priorities together.";
export const NON_PROFIT_DESCRIPTION =
  "Bright Futures Foundation TownHall: petitions, supporter forums, community " +
  "meetings, after-school tutoring, the food pantry, volunteer mentors, programs " +
  "and grants — supporters deciding community priorities together.";

export function sanitizeVerticalTheme(raw: unknown): VerticalTheme {
  return (VERTICAL_THEMES as readonly unknown[]).includes(raw)
    ? (raw as VerticalTheme)
    : "default";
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

type TitleSpec = {
  companyName: string;
  /** Substring that means the title is already branded. */
  branded: string;
  replacements: [RegExp, string][];
};

function themedTitle(spec: TitleSpec, authored: string): string {
  let title = authored
    .replace(/&mdash;/g, "—").replace(/&amp;/g, "&");
  for (const [re, replacement] of spec.replacements) {
    title = title.replace(re, replacement);
  }
  title = title.trim();
  if (!title.includes(spec.branded)) {
    title = /TownHall/.test(title)
      ? title.replace(/TownHall/, () => `${spec.companyName} TownHall`)
      : `${title} — ${spec.companyName} TownHall`;
  }
  return title;
}

function titleSpec(
  companyName: string,
  branded: string,
  blog: string,
  boardMeetings: string,
  boardMeeting: string,
  directorsMeeting: string,
  cooperativeHosting: string,
  memberOwnedHosting: string,
  websiteStatistics: string,
  petition: string,
): TitleSpec {
  return {
    companyName,
    branded,
    replacements: [
      [/TownHall Blog/g, blog],
      [/Board Meetings/g, boardMeetings],
      [/Board Meeting/g, boardMeeting],
      [/Directors Meeting/g, directorsMeeting],
      [/Cooperative Web Hosting/g, cooperativeHosting],
      [/Member-Owned Hosting/g, memberOwnedHosting],
      [/Website Statistics/g, websiteStatistics],
      [/Petition: Code This Design in Next\.js/g, petition],
    ],
  };
}

/** Civil page title derived from the authored title. */
export function civilTitle(authored: string): string {
  return themedTitle(VERTICAL_THEME_BRANDING["civil-government"].titleSpec, authored);
}

/** Non-Profit page title derived from the authored title. */
export function nonProfitTitle(authored: string): string {
  return themedTitle(VERTICAL_THEME_BRANDING["non-profit"].titleSpec, authored);
}

/** Page title for any non-default vertical theme. */
export function verticalThemeTitle(
  theme: NonDefaultVerticalTheme,
  authored: string,
): string {
  return themedTitle(VERTICAL_THEME_BRANDING[theme].titleSpec, authored);
}

export type VerticalBranding = {
  theme: NonDefaultVerticalTheme;
  label: string;
  companyName: string;
  description: string;
  ogImageUrl: string;
  titleSpec: TitleSpec;
};

export const VERTICAL_THEME_BRANDING: Record<
  NonDefaultVerticalTheme,
  VerticalBranding
> = {
  "civil-government": {
    theme: "civil-government",
    label: "Civil & Local Government",
    companyName: CIVIL_COMPANY_NAME,
    description: CIVIL_DESCRIPTION,
    ogImageUrl: CIVIL_OG_IMAGE_URL,
    titleSpec: titleSpec(
      CIVIL_COMPANY_NAME, "Riverton", "City of Riverton Blog",
      "City Council Meetings", "City Council Meeting", "City Council Meeting",
      "City Services", "Resident-Led City Government", "City Budget Dashboard",
      "Petition: Build the Resident Portal",
    ),
  },
  "non-profit": {
    theme: "non-profit",
    label: "Non-Profit",
    companyName: NON_PROFIT_COMPANY_NAME,
    description: NON_PROFIT_DESCRIPTION,
    ogImageUrl: NON_PROFIT_OG_IMAGE_URL,
    titleSpec: titleSpec(
      NON_PROFIT_COMPANY_NAME, "Bright Futures", "Bright Futures Foundation Blog",
      "Board & Volunteer Meetings", "Board & Volunteer Meeting", "Board Meeting",
      "Our Programs", "Community-Powered Giving", "Impact Dashboard",
      "Petition: Launch the Volunteer Mentor Portal",
    ),
  },
  "credit-unions": {
    theme: "credit-unions",
    label: "Credit Unions",
    companyName: "Harbor Federal Credit Union",
    description:
      "Harbor Federal Credit Union TownHall: petitions, member forums, annual " +
      "meetings, checking and savings, auto and home loans, credit cards, " +
      "branches and financial education — members deciding their credit " +
      "union's priorities together.",
    ogImageUrl: "/images/credit-unions/credit-unions-meeting.jpg",
    titleSpec: titleSpec(
      "Harbor Federal Credit Union", "Harbor Federal",
      "Harbor Federal Credit Union Blog",
      "Member Meetings", "Member Meeting", "Board Meeting",
      "Member Services", "Member-Owned Banking", "Member Savings Dashboard",
      "Petition: Launch the Member Mobile App",
    ),
  },
  "homeowners-associations": {
    theme: "homeowners-associations",
    label: "Home Owners Associations",
    companyName: "Maple Grove Homeowners Association",
    description:
      "Maple Grove Homeowners Association TownHall: petitions, homeowner " +
      "forums, board meetings, landscaping, the clubhouse and pool, " +
      "architectural reviews, dues and neighborhood events — homeowners " +
      "deciding community priorities together.",
    ogImageUrl: "/images/homeowners-associations/homeowners-associations-meeting.jpg",
    titleSpec: titleSpec(
      "Maple Grove Homeowners Association", "Maple Grove",
      "Maple Grove Homeowners Association Blog",
      "HOA Board Meetings", "HOA Board Meeting", "Board Meeting",
      "Community Amenities", "Homeowner-Led Community",
      "Community Budget Dashboard",
      "Petition: Renovate the Clubhouse and Pool",
    ),
  },
  healthcare: {
    theme: "healthcare",
    label: "Healthcare",
    companyName: "Willow Creek Health Alliance",
    description:
      "Willow Creek Health Alliance TownHall: petitions, patient forums, " +
      "community health meetings, primary care, clinics, wellness programs, " +
      "health education and patient support — patients and families deciding " +
      "care priorities together.",
    ogImageUrl: "/images/healthcare/healthcare-meeting.jpg",
    titleSpec: titleSpec(
      "Willow Creek Health Alliance", "Willow Creek",
      "Willow Creek Health Alliance Blog",
      "Community Health Meetings", "Community Health Meeting", "Board Meeting",
      "Care & Clinics", "Patient-Centered Care", "Community Health Dashboard",
      "Petition: Launch the Patient Portal",
    ),
  },
  education: {
    theme: "education",
    label: "Education",
    companyName: "Riverbend School District",
    description:
      "Riverbend School District TownHall: petitions, parent forums, school " +
      "board meetings, classrooms, buses, school meals, sports, arts and " +
      "after-school programs — families and staff deciding school priorities " +
      "together.",
    ogImageUrl: "/images/education/education-meeting.jpg",
    titleSpec: titleSpec(
      "Riverbend School District", "Riverbend",
      "Riverbend School District Blog",
      "School Board Meetings", "School Board Meeting", "School Board Meeting",
      "Schools & Programs", "Community-Led Education", "District Dashboard",
      "Petition: Launch the Family Portal",
    ),
  },
  technology: {
    theme: "technology",
    label: "Technology",
    companyName: "Northstar Technology Collective",
    description:
      "Northstar Technology Collective TownHall: petitions, member forums, " +
      "guild meetings, open-source projects, mentorship, hack nights, " +
      "training and shared infrastructure — members deciding the collective's " +
      "priorities together.",
    ogImageUrl: "/images/technology/technology-meeting.jpg",
    titleSpec: titleSpec(
      "Northstar Technology Collective", "Northstar",
      "Northstar Technology Collective Blog",
      "Guild Meetings", "Guild Meeting", "Steering Meeting",
      "Member Projects", "Member-Owned Technology", "Collective Dashboard",
      "Petition: Build the Open-Source Member Portal",
    ),
  },
  "trade-associations": {
    theme: "trade-associations",
    label: "Trade Associations",
    companyName: "United Builders Trade Association",
    description:
      "United Builders Trade Association TownHall: petitions, member forums, " +
      "chapter meetings, apprenticeships, safety training, licensing, " +
      "workforce development and industry advocacy — member companies " +
      "deciding association priorities together.",
    ogImageUrl: "/images/trade-associations/trade-associations-meeting.jpg",
    titleSpec: titleSpec(
      "United Builders Trade Association", "United Builders",
      "United Builders Trade Association Blog",
      "Chapter Meetings", "Chapter Meeting", "Board Meeting",
      "Member Services", "Member-Led Advocacy", "Workforce Dashboard",
      "Petition: Launch the Apprenticeship Portal",
    ),
  },
};

function setMeta(html: string, attr: string, name: string, value: string): string {
  const re = new RegExp(
    `<meta\\b[^>]*\\b${attr}="${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`, "i");
  const tag = `<meta ${attr}="${name}" content="${escapeAttr(value)}">`;
  if (re.test(html)) return html.replace(re, tag);
  return /<\/head>/i.test(html)
    ? html.replace(/<\/head>/i, () => `  ${tag}\n</head>`)
    : tag + html;
}

/**
 * Apply the vertical branding that must be right in the served
 * HTML: title/meta/OG and footer copyright name. An explicitly
 * saved copyright name (Admin > Header & Footer > Copyright Name)
 * wins over the theme default; only an untouched copyright name
 * becomes the theme's fictional organisation. Logo and favicon are
 * deliberately untouched — the promo logo is permanent in every
 * theme (and in the admin panel, which never gets this pass).
 * Body/demo-content rewriting is the client overlay's job.
 */
export function applyVerticalThemeToHtml(
  html: string,
  theme: NonDefaultVerticalTheme,
  companyName?: string | null,
  companyNameExplicit = false,
): string {
  const branding = VERTICAL_THEME_BRANDING[theme];
  const ogImage = withBasePath(branding.ogImageUrl);

  let title = `${branding.companyName} TownHall`;
  let out = html.replace(/<title>([^<]*)<\/title>/i, (_m, inner: string) => {
    title = themedTitle(branding.titleSpec, inner);
    return `<title>${escapeAttr(title)}</title>`;
  });

  out = setMeta(out, "name", "description", branding.description);
  out = setMeta(out, "property", "og:title", title);
  out = setMeta(out, "property", "og:description", branding.description);
  out = setMeta(out, "property", "og:type", "website");
  out = setMeta(out, "property", "og:site_name", `${branding.companyName} TownHall`);
  out = setMeta(out, "property", "og:image", ogImage);
  out = setMeta(out, "name", "twitter:card", "summary_large_image");
  out = setMeta(out, "name", "twitter:title", title);
  out = setMeta(out, "name", "twitter:description", branding.description);
  out = setMeta(out, "name", "twitter:image", ogImage);

  /* Footer copyright name. Explicitly saved (Header & Footer >
     Copyright Name): that name wins in this theme too — it is
     already applied server-side wrapped in data-vertical-keep
     (lib/header-footer.ts); if the authored holder is still here
     (direct callers), put the saved name in, wrapped the same way.
     Untouched: the copyright holder is the theme's organisation. */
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
      `$1${branding.companyName}`,
    );
  }

  out = out.replace(
    /<html\b([^>]*)>/i,
    `<html$1 data-vertical-theme="${branding.theme}">`,
  );
  return out;
}

export function applyCivilThemeToHtml(
  html: string,
  companyName?: string | null,
  companyNameExplicit = false,
): string {
  return applyVerticalThemeToHtml(
    html, "civil-government", companyName, companyNameExplicit);
}

export function applyNonProfitThemeToHtml(
  html: string,
  companyName?: string | null,
  companyNameExplicit = false,
): string {
  return applyVerticalThemeToHtml(
    html, "non-profit", companyName, companyNameExplicit);
}
