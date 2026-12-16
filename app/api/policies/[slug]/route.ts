import { prisma } from "@/lib/prisma";
import { handle, json, ApiError } from "@/lib/api";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const policy = await prisma.policyPage.findUnique({ where: { slug } });
  if (!policy || !policy.published) throw new ApiError(404, "Policy not found");
  return json({ policy: { slug: policy.slug, title: policy.title, body: policy.body, updatedAt: policy.updatedAt } });
});
