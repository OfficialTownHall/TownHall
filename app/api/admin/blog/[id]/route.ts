import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { blogOut } from "@/lib/serialize";
import { sanitizeBlogHtml } from "@/lib/sanitize-html";

const include = { author: { select: { id: true, name: true, avatar: true } }, _count: { select: { comments: true } } } as const;

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "publish_blog_posts");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  for (const k of ["title", "excerpt", "body", "category", "image", "slug"] as const) {
    if (body[k] !== undefined) data[k] = str(body[k]) || null;
  }
  // Same allowlist sanitization as create (see lib/sanitize-html.ts).
  if (body.body !== undefined)
    data.body = sanitizeBlogHtml(str(body.body)) || null;
  if (body.title !== undefined && !data.title) throw new ApiError(400, "Title is required");
  if (body.body !== undefined && !data.body) throw new ApiError(400, "Body is required");
  if (body.slug !== undefined && !data.slug) throw new ApiError(400, "Slug is required");
  if (body.featured !== undefined) data.featured = body.featured === true;
  // Convenience actions used by the admin UI: publish / unpublish / feature.
  const action = str(body.action);
  if (action === "publish") data.status = "PUBLISHED";
  if (action === "unpublish") data.status = "DRAFT";
  if (action === "feature") data.featured = true;
  if (action === "unfeature") data.featured = false;
  if (body.status !== undefined) {
    data.status = str(body.status).toUpperCase();
    if (!["DRAFT", "PUBLISHED", "SCHEDULED"].includes(data.status as string))
      throw new ApiError(400, "Status must be DRAFT, PUBLISHED or SCHEDULED");
  }
  if (data.status === "PUBLISHED") data.publishedAt = new Date();
  const post = await prisma.blogPost.update({ where: { id }, data, include })
    .catch(() => { throw new ApiError(404, "Blog post not found"); });
  await audit(me.id, "admin.blog.update", `blog:${id}`, { ...data, body: undefined }, req);
  return json({ post: blogOut(post, true) });
});

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "publish_blog_posts");
  const id = idParam((await ctx.params).id);
  await prisma.blogPost.delete({ where: { id } }).catch(() => { throw new ApiError(404, "Blog post not found"); });
  await audit(me.id, "admin.blog.delete", `blog:${id}`, undefined, req);
  return json({ ok: true });
});
