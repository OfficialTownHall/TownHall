import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  cleanCompanyName,
  DEFAULT_HEADER_FOOTER,
  FOOTER_OPTIONS,
  HEADER_OPTIONS,
  NAV_OPTIONS,
  getHeaderFooterLayout,
  isDefaultHeaderFooter,
  isValidLayoutValue,
  resetHeaderFooterLayout,
  saveHeaderFooterLayout,
  type HeaderFooterLayout,
} from "@/lib/header-footer";

/**
 * Admin Template > Header & Footer — header / navigation / footer
 * layout choices.
 * GET    current layout + defaults + selectable options.
 * PATCH  { header?, navigation?, footer?, companyName? } — layout
 *        values validated against the allowed option ids, companyName
 *        trimmed/non-empty/<=80 chars; partial updates merge.
 * DELETE reset all choices (incl. company name) to the defaults.
 * Role-gated with manage_settings, like Styles and Navigation.
 */

function payload(layout: HeaderFooterLayout) {
  return {
    layout,
    defaults: DEFAULT_HEADER_FOOTER,
    custom: !isDefaultHeaderFooter(layout),
    options: {
      header: HEADER_OPTIONS,
      navigation: NAV_OPTIONS,
      footer: FOOTER_OPTIONS,
    },
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(payload(await getHeaderFooterLayout()));
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const next: HeaderFooterLayout = { ...(await getHeaderFooterLayout()) };
  let changed = false;
  for (const field of ["header", "navigation", "footer"] as const) {
    if (body[field] === undefined) continue;
    if (!isValidLayoutValue(field, body[field])) {
      throw new ApiError(400, `Unknown ${field} layout: ${String(body[field])}`);
    }
    next[field] = body[field] as never;
    changed = true;
  }
  if (body.companyName !== undefined) {
    const companyName = cleanCompanyName(body.companyName);
    if (!companyName) {
      throw new ApiError(400, "Company name must be 1-80 characters without markup");
    }
    next.companyName = companyName;
    changed = true;
  }
  if (!changed) {
    throw new ApiError(400, "Provide header, navigation, footer and/or companyName");
  }
  const saved = await saveHeaderFooterLayout(next);
  await audit(me.id, "admin.header_footer.update", "header-footer", { ...saved }, req);
  return json(payload(saved));
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  await resetHeaderFooterLayout();
  await audit(me.id, "admin.header_footer.reset", "header-footer", {}, req);
  return json(payload({ ...DEFAULT_HEADER_FOOTER }));
});
