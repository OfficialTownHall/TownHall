import { handle, json, ApiError, idParam } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeKind, publicProduct } from "@/lib/marketplace-licensing";

/**
 * Deactivate an installed premium template/plugin.
 * POST {} — status becomes INACTIVE. The bound API key hash is kept
 * (masked in the UI) so the same API key cannot be bound elsewhere
 * while deactivated; paste the API key again to re-activate, which
 * re-verifies it with the Marketplace.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const product = await prisma.installedProduct.findUnique({ where: { id } });
  if (!product) throw new ApiError(404, "That installed product was not found");
  if (product.status !== "ACTIVE") {
    return json({
      product: publicProduct(product as unknown as Record<string, unknown>),
      message: `${product.name} is not active.`,
    });
  }
  const row = await prisma.installedProduct.update({
    where: { id },
    data: { status: "INACTIVE", deactivatedAt: new Date() },
  });
  const kind = normalizeKind(product.kind) || "product";
  await audit(me.id, "admin.marketplace_product.deactivate",
    `${kind}:${product.slug}`, { version: product.version }, req);
  return json({
    product: publicProduct(row as unknown as Record<string, unknown>),
    message: `${product.name} deactivated. Paste your API key and click ` +
      "Activate to switch it back on.",
  });
});
