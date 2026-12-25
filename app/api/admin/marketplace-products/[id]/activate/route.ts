import { handle, json, readBody, ApiError, idParam } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { siteOrigin } from "@/lib/site-origin";
import {
  apiKeyLast4, hashApiKey, normalizeApiKey, normalizeKind,
  publicProduct, verifyApiKey,
} from "@/lib/marketplace-licensing";

/**
 * Activate an installed premium template/plugin with the API key
 * copied from the central Marketplace purchase.
 * POST { apiKey }
 *
 * The API key is verified with the Marketplace for this exact
 * product slug + kind, so a template API key cannot activate a
 * plugin (and vice versa), and an API key already bound to another
 * installed product is rejected locally before any network call.
 * Only sha256(API key) + last 4 characters are stored. If the
 * Marketplace is unreachable nothing is activated (502, honest
 * error) — activation is never faked. Demo mode is opt-in via
 * MARKETPLACE_LICENSE_MODE=demo and labelled on the row/UI.
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  rateLimitIp(req, "marketplace-api-key-activate", 30, 60 * 60_000, String(me.id));
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const apiKey = normalizeApiKey(body.apiKey);

  const product = await prisma.installedProduct.findUnique({ where: { id } });
  if (!product) throw new ApiError(404, "That installed product was not found");
  const kind = normalizeKind(product.kind);
  if (!kind) throw new ApiError(500, "Installed product has an unknown kind");
  // Always re-verify, even if already ACTIVE (demo->live, revocation).

  // One API key, one product: reject reuse across installed products
  // (including template API key -> plugin) without a network call.
  const boundElsewhere = await prisma.installedProduct.findUnique({
    where: { apiKeyHash: hashApiKey(apiKey) },
  }).catch(() => null);
  if (boundElsewhere && boundElsewhere.id !== product.id) {
    const otherKind = normalizeKind(boundElsewhere.kind) || "product";
    throw new ApiError(409,
      `That API key is already used by the ${otherKind} "${boundElsewhere.name}". ` +
      `An API key can only activate its own ${kind}; paste the API key shown ` +
      `for ${product.name} in your Marketplace purchase.`);
  }

  const result = await verifyApiKey({
    apiKey, slug: product.slug, kind, version: product.version,
    siteUrl: siteOrigin(req),
  });
  const now = new Date();
  if (result.outcome !== "verified") {
    await prisma.installedProduct.update({
      where: { id },
      data: {
        lastVerificationAt: now,
        lastVerificationError: result.message,
      },
    }).catch(() => {});
    await audit(me.id, "admin.marketplace_product.activate_failed",
      `${kind}:${product.slug}`, { outcome: result.outcome }, req);
    const status = result.outcome === "unreachable" ? 502
      : result.outcome === "kind_mismatch" ? 409 : 422;
    throw new ApiError(status, result.message);
  }

  const row = await prisma.installedProduct.update({
    where: { id },
    data: {
      status: "ACTIVE",
      apiKeyHash: hashApiKey(apiKey),
      apiKeyLast4: apiKeyLast4(apiKey),
      verificationSource: result.source,
      verifiedAt: now, activatedAt: now, deactivatedAt: null,
      lastVerificationAt: now, lastVerificationError: null,
    },
  });
  await audit(me.id, "admin.marketplace_product.activate",
    `${kind}:${product.slug}`,
    { version: product.version, source: result.source }, req);
  return json({
    product: publicProduct(row as unknown as Record<string, unknown>),
    message: result.source === "demo"
      ? `${product.name} is active (demo verification — no central Marketplace check).`
      : `${product.name} is active. API key verified with the Marketplace.`,
  });
});
