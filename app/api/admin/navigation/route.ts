import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import {
  DEFAULT_FOOTER_LINKS,
  DEFAULT_NAV_LINKS,
  getFooterLinks,
  getNavLinks,
  resetFooterLinks,
  resetNavLinks,
  sanitizeNavLinks,
  saveFooterLinks,
  saveNavLinks,
} from "@/lib/navigation";

/**
 * Admin Styles > Navigation — primary navigation + footer links.
 * GET    current links (custom or defaults) + whether customised.
 * PATCH  { links: [...] } and/or { footerLinks: [...] } — validated.
 * DELETE ?target=primary|footer (default: both) reset to defaults.
 * Role-gated with manage_settings, like Styles.
 */

async function payload() {
  const [custom, customFooter] = await Promise.all([getNavLinks(), getFooterLinks()]);
  return {
    links: custom ?? DEFAULT_NAV_LINKS,
    custom: !!custom,
    defaults: DEFAULT_NAV_LINKS,
    footerLinks: customFooter ?? DEFAULT_FOOTER_LINKS,
    footerCustom: !!customFooter,
    footerDefaults: DEFAULT_FOOTER_LINKS,
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json(await payload());
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  let changed = false;
  if (body.links !== undefined) {
    const links = sanitizeNavLinks(body.links);
    if (!links) {
      throw new ApiError(400, "Provide 1–20 links, each with a label and a valid URL (a page like blog.html or a full https:// address)");
    }
    await saveNavLinks(links);
    await audit(me.id, "admin.navigation.update", "navigation", { count: links.length }, req);
    changed = true;
  }
  if (body.footerLinks !== undefined) {
    const links = sanitizeNavLinks(body.footerLinks);
    if (!links) {
      throw new ApiError(400, "Provide 1–20 footer links, each with a label and a valid URL (a page like blog.html or a full https:// address)");
    }
    await saveFooterLinks(links);
    await audit(me.id, "admin.navigation.footer.update", "navigation", { count: links.length }, req);
    changed = true;
  }
  if (!changed) throw new ApiError(400, "Provide links and/or footerLinks");
  return json(await payload());
});

export const DELETE = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const target = new URL(req.url).searchParams.get("target");
  if (target !== "footer") await resetNavLinks();
  if (target !== "primary") await resetFooterLinks();
  await audit(me.id, "admin.navigation.reset", "navigation", { target: target ?? "all" }, req);
  return json(await payload());
});
