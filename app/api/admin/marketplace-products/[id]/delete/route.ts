import { handle, json, ApiError, idParam } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeKind } from "@/lib/marketplace-licensing";

/**
 * Delete an installed premium template/plugin altogether.
 * POST {} — removes the installed product, its plugin records and
 * settings (cascade), and its bound API key hash. The purchase and
 * API key remain valid on the Marketplace; upload the package ZIP
 * and paste the API key again to reinstall.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const product = await prisma.installedProduct.findUnique({ where: { id } });
  if (!product) throw new ApiError(404, "That installed product was not found");
  await prisma.installedProduct.delete({ where: { id } });
  const kind = normalizeKind(product.kind) || "product";
  await audit(me.id, "admin.marketplace_product.delete",
    `${kind}:${product.slug}`, { version: product.version }, req);
  return json({
    message: `${product.name} deleted. Your Marketplace purchase and API key ` +
      "remain valid — upload the package ZIP and paste your API key to reinstall.",
  });
});
