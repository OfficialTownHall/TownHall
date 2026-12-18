import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, num, slugify, ApiError, searchTerm } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { blogOut } from "@/lib/serialize";
import { sanitizeBlogHtml, blogHtmlToText } from "@/lib/sanitize-html";

const include = { author: { select: { id: true, name: true, avatar: true } }, _count: { select: { comments: true } } } as const;

/** ?limit=&offset= (aliases perPage/pageSize, or ?page= with limit). No limit = all rows. */
function pageParams(req: Request) {
  const url = new URL(req.url);
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("perPage") ?? url.searchParams.get("pageSize");
  const limitNum = rawLimit === null ? null : Number(rawLimit);
  const limit = limitNum !== null && Number.isFinite(limitNum)
    ? Math.min(500, Math.max(1, Math.floor(limitNum))) : null;
  const rawOffset = url.searchParams.get("offset");
  const rawPage = url.searchParams.get("page");
  let offset = rawOffset !== null && Number.isFinite(Number(rawOffset))
    ? Math.max(0, Math.floor(Number(rawOffset))) : 0;
  if (rawOffset === null && rawPage !== null && limit && Number.isFinite(Number(rawPage)))
    offset = Math.max(0, Math.floor(Number(rawPage)) - 1) * limit;
  return { url, limit, offset };
}
function pageArgs(limit: number | null, offset: number) {
  return { skip: offset, take: limit ?? 500 };
}
function pageMeta(total: number, limit: number | null, offset: number) {
  return {
    total, limit: limit ?? total, offset,
    page: limit ? Math.floor(offset / limit) + 1 : 1,
    totalPages: limit ? Math.max(1, Math.ceil(total / limit)) : 1,
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "publish_blog_posts");
  const { url, limit, offset } = pageParams(req);
  const q = url.searchParams.get("q")?.trim();
  const status = url.searchParams.get("status")?.trim().toUpperCase();
  const featured = url.searchParams.get("featured");
  const where: Record<string, unknown> = {};
  if (q) where.OR = [{ title: { contains: searchTerm(q) } }, { excerpt: { contains: searchTerm(q) } }, { body: { contains: searchTerm(q) } }];
  if (status && status !== "ALL") where.status = status;
  if (featured === "true" || featured === "1") where.featured = true;
  if (featured === "false" || featured === "0") where.featured = false;
  const [rows, total] = await Promise.all([
    prisma.blogPost.findMany({ where, include, orderBy: { createdAt: "desc" }, ...pageArgs(limit, offset) }),
    prisma.blogPost.count({ where }),
  ]);
  return json({ posts: rows.map((p) => blogOut(p, true)), total, pagination: pageMeta(total, limit, offset) });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "publish_blog_posts");
  const body = await readBody(req);
  const title = str(body.title);
  // WYSIWYG editor sends HTML; allowlist-sanitize before storage
  // (plain text is normalized to paragraph HTML). A body that is
  // only stripped markup (e.g. a script) counts as missing.
  const text = sanitizeBlogHtml(str(body.body));
  if (!title || !text) throw new ApiError(400, "Title and body are required");
  const status = (str(body.status) || "PUBLISHED").toUpperCase();
  if (!["DRAFT", "PUBLISHED", "SCHEDULED"].includes(status))
    throw new ApiError(400, "Status must be DRAFT, PUBLISHED or SCHEDULED");
  const baseSlug = slugify(str(body.slug) || title) || "blog-post";
  let slug = baseSlug;
  for (let i = 2; await prisma.blogPost.findUnique({ where: { slug } }); i++)
    slug = `${baseSlug}-${i}`;
  const post = await prisma.blogPost.create({
    data: {
      slug, title, body: text, excerpt: str(body.excerpt) || blogHtmlToText(text).slice(0, 180),
      category: str(body.category) || undefined, image: str(body.image) || undefined,
      status: status as never, featured: body.featured === true,
      authorId: num(body.authorId) ?? me.id,
      publishedAt: status === "PUBLISHED" ? new Date() : undefined,
    },
    include,
  });
  await audit(me.id, "admin.blog.create", `blog:${post.id}`, { title, status }, req);
  return json({ post: blogOut(post, true) }, 201);
});
