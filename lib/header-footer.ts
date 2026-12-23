import { prisma } from "./prisma";

/**
 * Admin Template > Header & Footer: selectable information
 * architectures for the public header, primary navigation and footer.
 *
 * Persisted as one JSON row in the existing SiteSetting table
 * (key "header_footer_layout") — no schema change / migration needed.
 * The generic /api/admin/settings endpoint refuses header_footer* keys
 * so this can only be changed through the validated
 * /api/admin/header-footer route.
 *
 * Application: app/[...slug]/route.ts injects, server-side on every
 * public template page, a <style id="th-header-footer"> that restyles
 * the authored header/nav/footer structure in place (top bar, main-nav
 * bar, mobile menu, footer). The authored markup, custom logo/colours
 * (Styles) and custom nav/footer links (Navigation) are untouched and
 * compose with every layout: colours come from the --color-* theme
 * variables the Styles injection overrides. When all three choices are
 * the defaults, nothing is injected and pages are byte-identical to
 * the original templates. The standalone login page has its own
 * header/footer (no top bar / Main nav / footer-bg), so the selectors
 * below never match it and it keeps its authored design.
 */

export const HEADER_FOOTER_SETTING_KEY = "header_footer_layout";

export type HeaderLayout = "logo-left" | "centered-logo" | "stacked" | "logo-right";
export type NavLayout = "horizontal" | "centered" | "pills" | "spread";
export type FooterLayout = "standard" | "columns" | "centered" | "minimal";

export type HeaderFooterLayout = {
  header: HeaderLayout;
  navigation: NavLayout;
  footer: FooterLayout;
  // Storage/API field name kept for back-compat; the admin control is
  // labelled "Copyright Name" — this is only the footer copyright
  // holder, not a general company/site name.
  companyName: string;
  // True once an admin explicitly saves a copyright name (even
  // "TownHall" itself). Distinguishes "chosen on purpose" from
  // "never touched": an explicit name wins in BOTH vertical themes,
  // while untouched defaults show TownHall (Default theme) /
  // City of Riverton (Civil theme). Reset clears it. Mirrors
  // coloursExplicit in lib/styles.ts.
  companyNameExplicit: boolean;
};

export const DEFAULT_COMPANY_NAME = "TownHall";
export const MAX_COMPANY_NAME_LENGTH = 80;

/** Trim/collapse whitespace; "" when invalid (empty, too long, markup). */
export function cleanCompanyName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const name = /[<>]/.test(raw) ? "" : raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return name.length <= MAX_COMPANY_NAME_LENGTH ? name : "";
}

export const DEFAULT_HEADER_FOOTER: HeaderFooterLayout = {
  header: "logo-left",
  navigation: "horizontal",
  footer: "standard",
  companyName: DEFAULT_COMPANY_NAME,
  companyNameExplicit: false,
};

export type LayoutOption<T extends string = string> = {
  id: T;
  name: string;
  description: string;
};

export const HEADER_OPTIONS: LayoutOption<HeaderLayout>[] = [
  { id: "logo-left", name: "Logo Left + Nav Right (default)", description: "The authored header: logo on the left, primary navigation and Submit Petition on the right." },
  { id: "centered-logo", name: "Centered Logo", description: "Logo centred on its own row with the navigation centred beneath it; the top bar centres too." },
  { id: "stacked", name: "Stacked", description: "Top bar, then a logo row, then a full-width navigation bar in the brand colour with white links." },
  { id: "logo-right", name: "Logo Right + Nav Left", description: "Mirror of the default: navigation on the left, logo on the right (menu button moves left on mobile)." },
];

export const NAV_OPTIONS: LayoutOption<NavLayout>[] = [
  { id: "horizontal", name: "Horizontal (default)", description: "The authored horizontal link row beside the logo." },
  { id: "centered", name: "Centered", description: "Links centred in the header bar; mobile menu links centre too." },
  { id: "pills", name: "Pills", description: "Each link is a rounded pill; the current page is filled with the brand colour. Mobile links become pill rows." },
  { id: "spread", name: "Spread", description: "Links spread evenly across the available header width; mobile links get a trailing chevron." },
];

export const FOOTER_OPTIONS: LayoutOption<FooterLayout>[] = [
  { id: "standard", name: "Standard (default)", description: "The authored footer: logo left, footer links in a row, copyright and legal links below." },
  { id: "columns", name: "Columns", description: "Logo on the left with the footer links arranged in columns beside it." },
  { id: "centered", name: "Centered", description: "Logo, footer links, copyright and legal links all centred and stacked." },
  { id: "minimal", name: "Minimal", description: "Compact footer without the logo: one row of links over copyright and legal links." },
];

export function isDefaultHeaderFooter(s: HeaderFooterLayout): boolean {
  return (
    s.header === DEFAULT_HEADER_FOOTER.header &&
    s.navigation === DEFAULT_HEADER_FOOTER.navigation &&
    s.footer === DEFAULT_HEADER_FOOTER.footer &&
    s.companyName === DEFAULT_HEADER_FOOTER.companyName &&
    !s.companyNameExplicit
  );
}

function pick<T extends string>(options: LayoutOption<T>[], raw: unknown, fallback: T): T {
  const match = options.find((o) => o.id === raw);
  return match ? match.id : fallback;
}

/** Parse/validate an untrusted stored value; falls back to defaults. */
export function sanitizeHeaderFooter(raw: unknown): HeaderFooterLayout {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const companyName = cleanCompanyName(r.companyName);
  return {
    header: pick(HEADER_OPTIONS, r.header, DEFAULT_HEADER_FOOTER.header),
    navigation: pick(NAV_OPTIONS, r.navigation, DEFAULT_HEADER_FOOTER.navigation),
    footer: pick(FOOTER_OPTIONS, r.footer, DEFAULT_HEADER_FOOTER.footer),
    companyName: companyName || DEFAULT_COMPANY_NAME,
    // Legacy rows saved before the explicit flag existed: a stored
    // non-default name could only have got there by being saved
    // (admin control or installer), so it counts as explicit and
    // now wins in both themes. A stored default with no flag is
    // untouched. An invalid/empty name falls back to the untouched
    // default, flag included.
    companyNameExplicit:
      !!companyName &&
      (r.companyNameExplicit === true || companyName !== DEFAULT_COMPANY_NAME),
  };
}

/** True when a PATCH field value is one of the allowed option ids. */
export function isValidLayoutValue(
  field: "header" | "navigation" | "footer",
  raw: unknown,
): boolean {
  const options =
    field === "header" ? HEADER_OPTIONS : field === "navigation" ? NAV_OPTIONS : FOOTER_OPTIONS;
  return options.some((o) => o.id === raw);
}

export async function getHeaderFooterLayout(): Promise<HeaderFooterLayout> {
  const row = await prisma.siteSetting
    .findUnique({ where: { key: HEADER_FOOTER_SETTING_KEY } })
    .catch(() => null);
  if (!row) return { ...DEFAULT_HEADER_FOOTER };
  try {
    return sanitizeHeaderFooter(JSON.parse(row.value));
  } catch {
    return { ...DEFAULT_HEADER_FOOTER };
  }
}

export async function saveHeaderFooterLayout(
  s: HeaderFooterLayout,
): Promise<HeaderFooterLayout> {
  const clean = sanitizeHeaderFooter(s);
  await prisma.siteSetting.upsert({
    where: { key: HEADER_FOOTER_SETTING_KEY },
    create: { key: HEADER_FOOTER_SETTING_KEY, value: JSON.stringify(clean) },
    update: { value: JSON.stringify(clean) },
  });
  return clean;
}

export async function resetHeaderFooterLayout(): Promise<void> {
  await prisma.siteSetting
    .delete({ where: { key: HEADER_FOOTER_SETTING_KEY } })
    .catch(() => {});
}

/* ---------------- layout CSS ----------------
 * Structural selectors over the authored public chrome:
 *   .topbar-bg                 utility/account top bar
 *   .topbar-bg + div           main-nav bar (logo, #mobile-nav-btn,
 *                              nav[aria-label="Main"])
 *   #mobile-nav-menu           mobile menu (nav[aria-label="Mobile"])
 *   footer.footer-bg           footer (logo + nav[aria-label="Footer"],
 *                              hr, copyright + nav[aria-label="Legal"])
 * Unlayered author CSS beats Tailwind's layered utilities, so no
 * !important is needed. Colours use the --color-* variables so a
 * custom Styles scheme recolours every layout.
 */
const BAR = ".topbar-bg+div>div"; // main-nav bar inner container
const MAIN_NAV = `${BAR}>nav[aria-label="Main"]`;
const MOBILE_LINKS = '#mobile-nav-menu nav[aria-label="Mobile"]>a';
const FOOT = "footer.footer-bg";
const FOOT_INNER = `${FOOT}>div`;
const FOOT_TOP = `${FOOT_INNER}>div:first-child`;
const FOOT_NAV = `${FOOT_TOP}>nav[aria-label="Footer"]`;
const FOOT_BOTTOM = `${FOOT_INNER}>div:last-child`;

const HEADER_CSS: Record<Exclude<HeaderLayout, "logo-left">, string> = {
  "centered-logo": [
    `.topbar-bg>div{justify-content:center}`,
    `${BAR}{flex-direction:column;align-items:center;justify-content:center;position:relative;text-align:center}`,
    `${BAR}>a{margin-inline:auto}`,
    `${MAIN_NAV}{width:100%;justify-content:center}`,
    `@media (max-width:1023.98px){#mobile-nav-btn{position:absolute;right:1rem;top:1rem}}`,
    `${MOBILE_LINKS}{text-align:center}`,
  ].join("\n"),
  stacked: [
    `${BAR}{flex-direction:column;align-items:stretch;justify-content:flex-start;gap:0;padding-bottom:0;position:relative}`,
    `${BAR}>a{align-self:flex-start}`,
    // Full-bleed brand bar: the shadow + clip-path stretches the nav
    // background to the viewport edges while links stay in the container.
    `${MAIN_NAV}{width:auto;margin:1rem -1rem 0;padding:.8rem 1rem;` +
      `background:var(--color-brand-dark,#155282);` +
      `box-shadow:0 0 0 100vmax var(--color-brand-dark,#155282);` +
      `clip-path:inset(0 -100vmax)}`,
    `${MAIN_NAV}>a{color:#fff}`,
    `${MAIN_NAV}>a:hover{color:var(--color-accent,#f59e0b)}`,
    `${MAIN_NAV}>a[aria-current="page"]{border-color:var(--color-accent,#f59e0b)}`,
    `${MAIN_NAV}>button{background:var(--color-accent,#f59e0b);color:var(--color-navy,#0d1b2e)}`,
    `${MAIN_NAV}>button:hover{filter:brightness(1.08)}`,
    `@media (max-width:1023.98px){${BAR}{padding-bottom:1rem}` +
      `#mobile-nav-btn{position:absolute;right:1rem;top:1rem}}`,
  ].join("\n"),
  "logo-right": [
    `${BAR}{flex-direction:row-reverse}`,
    `${MAIN_NAV}{justify-content:flex-start}`,
  ].join("\n"),
};

const NAV_CSS: Record<Exclude<NavLayout, "horizontal">, string> = {
  centered: [
    `${MAIN_NAV}{flex:1 1 auto;justify-content:center}`,
    `${MOBILE_LINKS}{text-align:center}`,
  ].join("\n"),
  pills: [
    `${MAIN_NAV}{gap:.5rem}`,
    `${MAIN_NAV}>a{padding:.45rem 1rem;border-bottom:0;border-radius:999px;` +
      `background:color-mix(in srgb,var(--color-brand,#2e7cc0) 14%,#fff);` +
      `color:var(--color-brand-dark,#155282)}`,
    `${MAIN_NAV}>a:hover{background:var(--color-brand,#2e7cc0);color:#fff}`,
    `${MAIN_NAV}>a[aria-current="page"]{background:var(--color-brand,#2e7cc0);color:#fff;font-weight:400}`,
    `${MOBILE_LINKS}{border-bottom:0;border-radius:.75rem;margin-top:.35rem;text-align:center;` +
      `background:color-mix(in srgb,var(--color-brand,#2e7cc0) 14%,#fff)}`,
  ].join("\n"),
  spread: [
    `${MAIN_NAV}{flex:1 1 auto;justify-content:space-between;gap:1rem;margin-inline:1rem}`,
    `${MOBILE_LINKS}{display:flex;justify-content:space-between;align-items:center}`,
    `${MOBILE_LINKS}::after{content:"›";font-weight:700;color:var(--color-brand,#2e7cc0)}`,
  ].join("\n"),
};

const FOOTER_CSS: Record<Exclude<FooterLayout, "standard">, string> = {
  columns: [
    `${FOOT_TOP}{align-items:flex-start;justify-content:space-between}`,
    `${FOOT_NAV}{display:grid;grid-template-columns:repeat(3,minmax(8rem,1fr));` +
      `gap:.75rem 2.5rem;flex:1 1 auto;max-width:44rem;justify-content:start;text-align:left}`,
    `@media (max-width:767.98px){${FOOT_TOP}{flex-direction:column;align-items:flex-start}` +
      `${FOOT_NAV}{grid-template-columns:repeat(2,minmax(7rem,1fr));width:100%}}`,
  ].join("\n"),
  centered: [
    `${FOOT_TOP}{flex-direction:column;align-items:center;text-align:center}`,
    `${FOOT_TOP}>img{margin-inline:auto}`,
    `${FOOT_NAV}{justify-content:center}`,
    `${FOOT_BOTTOM}{flex-direction:column;align-items:center;text-align:center}`,
    `${FOOT_BOTTOM}>p{text-align:center}`,
    `${FOOT_BOTTOM}>nav[aria-label="Legal"]{justify-content:center}`,
  ].join("\n"),
  minimal: [
    `${FOOT_INNER}{padding-top:1.5rem;padding-bottom:1.5rem}`,
    `${FOOT_TOP}>img{display:none}`,
    `${FOOT_TOP}{justify-content:center}`,
    `${FOOT_NAV}{justify-content:center;gap:1.5rem;font-size:1rem}`,
    `${FOOT_INNER}>hr{margin-top:1rem}`,
    `${FOOT_BOTTOM}{margin-top:1rem;font-size:.875rem}`,
  ].join("\n"),
};

/**
 * CSS injected into public pages when any choice differs from the
 * default. Header rules come first, then navigation (so nav choices
 * compose over the header layout), then footer.
 */
export function headerFooterCss(s: HeaderFooterLayout): string {
  const parts: string[] = [];
  if (s.header !== "logo-left") parts.push(HEADER_CSS[s.header]);
  if (s.navigation !== "horizontal") parts.push(NAV_CSS[s.navigation]);
  if (s.footer !== "standard") parts.push(FOOTER_CSS[s.footer]);
  return parts.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Replace only the copyright holder name in footer copyright lines
 * (authored "Copyright © 2026 TownHall"). No-op for the untouched
 * default. An explicitly saved name — including "TownHall" itself —
 * is wrapped in data-vertical-keep so the Civil theme's client
 * overlay (public/js/vertical-theme.js) cannot rewrite it, exactly
 * as the server-side civil pass leaves it alone.
 */
export function applyCompanyNameToHtml(
  html: string,
  companyName: string,
  explicit = false,
): string {
  const name = cleanCompanyName(companyName);
  if (!name || (name === DEFAULT_COMPANY_NAME && !explicit)) return html;
  const holder = explicit
    ? `<span data-vertical-keep>${escapeHtml(name)}</span>`
    : escapeHtml(name);
  return html.replace(
    /(Copyright\s+(?:©|&copy;)\s+\d{4}\s+)TownHall/g,
    (_m, prefix: string) => `${prefix}${holder}`,
  );
}

/** Apply the layout to a public page's HTML (no-op for defaults). */
export function applyHeaderFooterToHtml(html: string, s: HeaderFooterLayout): string {
  html = applyCompanyNameToHtml(html, s.companyName, s.companyNameExplicit);
  if (
    s.header === DEFAULT_HEADER_FOOTER.header &&
    s.navigation === DEFAULT_HEADER_FOOTER.navigation &&
    s.footer === DEFAULT_HEADER_FOOTER.footer
  ) {
    return html;
  }
  const style = `<style id="th-header-footer">\n${headerFooterCss(s)}\n</style>`;
  let out = /<\/head>/i.test(html)
    ? html.replace(/<\/head>/i, () => `${style}</head>`)
    : style + html;
  // Machine-readable record of the active layout (debugging/tests).
  out = out.replace(
    /<html\b([^>]*)>/i,
    `<html$1 data-th-header="${s.header}" data-th-navigation="${s.navigation}" data-th-footer="${s.footer}">`,
  );
  return out;
}
