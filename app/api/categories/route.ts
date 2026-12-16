import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";

export const GET = handle(async () => {
  // Category enable toggles (admin/categories.html): disabled categories
  // are hidden from the public site.
  const rows = await prisma.category.findMany({
    where: { enabled: true },
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { petitions: true } } },
  });
  return json({
    categories: rows.map((c) => ({
      id: c.id, name: c.name, slug: c.slug, description: c.description,
      sortOrder: c.sortOrder, enabled: c.enabled, petitionCount: c._count.petitions,
    })),
  });
});
