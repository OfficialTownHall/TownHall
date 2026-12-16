import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { sanitizeBlogHtml } from "@/lib/sanitize-html";

export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  await requireAdmin(req, "manage_settings");
  const { slug } = await ctx.params;
  const policy = await prisma.policyPage.findUnique({ where: { slug } });
  if (!policy) throw new ApiError(404, "Policy not found");
  return json({ policy });
});

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const { slug } = await ctx.params;
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) data.title = str(body.title);
  if (body.body !== undefined) data.body = sanitizeBlogHtml(str(body.body));
  if (body.published !== undefined) data.published = body.published === true;
  const policy = await prisma.policyPage.upsert({
    where: { slug },
    create: { slug, title: str(body.title) || slug, body: sanitizeBlogHtml(str(body.body)), published: body.published !== false },
    update: data,
  });
  await audit(me.id, "admin.policy.update", `policy:${slug}`, Object.keys(data), req);
  return json({ policy });
});
