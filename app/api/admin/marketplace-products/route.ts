import { handle, json, ApiError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  marketplaceConfig, normalizeKind, publicProduct,
} from "@/lib/marketplace-licensing";

/**
 * Admin > Templates / Admin > Plugins — installed premium products.
 * GET ?kind=template|plugin
 * Upload: POST ./upload · Activate: POST ./[id]/activate ·
 * Deactivate: POST ./[id]/deactivate.
 * Admin-only (manage_settings, like Theme/Styles); mutations are
 * same-origin checked by handle() (CSRF backstop) + SameSite cookie.
 */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  const kindParam = new URL(req.url).searchParams.get("kind");
  const kind = kindParam ? normalizeKind(kindParam) : null;
  if (kindParam && !kind) throw new ApiError(400, "kind must be template or plugin");
  const config = marketplaceConfig();
  const rows = await prisma.installedProduct.findMany({
    where: kind ? { kind: kind.toUpperCase() as never } : undefined,
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });
  return json({
    products: rows.map((r) => publicProduct(r as unknown as Record<string, unknown>)),
    marketplaceUrl: config.baseUrl,
    // "live" = API keys verified with the central Marketplace.
    // "demo" = opt-in local demo verification, labelled in the UI.
    verificationMode: config.mode,
  });
});
