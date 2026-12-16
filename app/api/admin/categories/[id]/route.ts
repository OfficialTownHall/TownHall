import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = str(body.name);
  if (body.description !== undefined) data.description = str(body.description) || null;
  if (body.enabled !== undefined) data.enabled = body.enabled === true;
  if (body.sortOrder !== undefined) data.sortOrder = num(body.sortOrder);
  const category = await prisma.category.update({ where: { id }, data })
    .catch(() => { throw new ApiError(404, "Category not found"); });
  await audit(me.id, "admin.category.update", `category:${id}`, data, req);
  return json({ category });
});

/**
 * Delete a voting category. Petitions in it are never deleted with
 * it: they move to the fallback category (the first other enabled
 * category in sort order, or ?reassignTo=<id> when given). The last
 * remaining category cannot be deleted.
 */
export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const id = idParam((await ctx.params).id);
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) throw new ApiError(404, "Category not found");
  const count = await prisma.petition.count({ where: { categoryId: id } });
  const reassignParam = new URL(req.url).searchParams.get("reassignTo");
  let fallback = null;
  if (count > 0) {
    fallback = reassignParam
      ? await prisma.category.findUnique({ where: { id: idParam(reassignParam) } })
      : await prisma.category.findFirst({
          // Prefer a real topic category over the curated Featured one.
          where: { id: { not: id }, enabled: true, slug: { not: "featured" } },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        }) ?? await prisma.category.findFirst({
          where: { id: { not: id }, enabled: true },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        }) ?? await prisma.category.findFirst({
          where: { id: { not: id } },
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        });
    if (!fallback || fallback.id === id)
      throw new ApiError(409, "This is the last category; its petitions have nowhere to move. Create another category first.");
  }
  await prisma.$transaction(async (tx) => {
    if (count > 0 && fallback)
      await tx.petition.updateMany({ where: { categoryId: id }, data: { categoryId: fallback.id } });
    await tx.category.delete({ where: { id } });
  });
  await audit(me.id, "admin.category.delete", `category:${id}`,
    { name: category.name, petitionsMoved: count, movedTo: fallback?.name ?? null }, req);
  return json({ ok: true, deleted: category.name, petitionsMoved: count,
    movedTo: fallback ? { id: fallback.id, name: fallback.name } : null });
});
