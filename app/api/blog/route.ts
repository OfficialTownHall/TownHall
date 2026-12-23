import { prisma } from "@/lib/prisma";
import { handle, json, searchTerm } from "@/lib/api";
import { blogOut } from "@/lib/serialize";
import { siteSetting } from "@/lib/auth";

/** Admin Settings > Blog Posts Per Page (default 5, clamped 1-50). */
async function blogPerPage(): Promise<number> {
  const n = Number(await siteSetting("blog_posts_per_page").catch(() => null));
  return Number.isFinite(n) && n >= 1 ? Math.min(50, Math.floor(n)) : 5;
}

/** limit/offset (or page/pageSize) paging; null = legacy unpaginated list. */
function paging(url: URL) {
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("pageSize");
  const rawPage = url.searchParams.get("page");
  if (rawLimit === null && rawPage === null) return null;
  const limit = Math.min(200, Math.max(1, Math.floor(Number(rawLimit)) || 10));
  const page = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const offset =
    url.searchParams.get("offset") !== null
      ? Math.max(0, Math.floor(Number(url.searchParams.get("offset"))) || 0)
      : (page - 1) * limit;
  return { limit, offset, page: Math.floor(offset / limit) + 1 };
}

/**
 * Public blog list. Published posts only, so drafts/scheduled posts never
 * reach the listing or the featured slider.
 *   ?featured=1  only featured posts (home/blog hero slider)
 *   ?q=          title/excerpt/category search
 *   ?limit=&offset= (or ?page=&pageSize=) -> { posts, total, page, pages, limit, offset }
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const featured = ["1", "true", "yes"].includes(
    (url.searchParams.get("featured") ?? "").toLowerCase(),
  );
  const q = (url.searchParams.get("q") ?? "").trim();
  const where: Record<string, unknown> = { status: "PUBLISHED", OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] };
  if (featured) where.featured = true;
  if (q) {
    where.AND = [{ OR: [
      { title: { contains: searchTerm(q) } },
      { excerpt: { contains: searchTerm(q) } },
      { category: { contains: searchTerm(q) } },
    ] }];
  }
  // Descending order everywhere (newest first): listings, sidebars,
  // related posts and the featured slider.
  const orderBy = [
    { publishedAt: "desc" as const },
    { createdAt: "desc" as const },
    { id: "desc" as const },
  ];
  const include = { author: { select: { id: true, name: true, avatar: true, username: true, profileUrl: true, settings: { select: { showRealName: true } } } }, _count: { select: { comments: { where: { status: "APPROVED" as const } } } } };
  const perPage = await blogPerPage();
  // limit=setting: the blog listing asks the server for the admin-set
  // page size so the first paint already uses it.
  let pg = paging(url);
  if (url.searchParams.get("limit") === "setting") {
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page"))) || 1);
    const offset = url.searchParams.get("offset") !== null
      ? Math.max(0, Math.floor(Number(url.searchParams.get("offset"))) || 0)
      : (page - 1) * perPage;
    pg = { limit: perPage, offset, page: Math.floor(offset / perPage) + 1 };
  }
  if (!pg) {
    const [posts, total] = await Promise.all([
      prisma.blogPost.findMany({ where, include, orderBy, take: 500 }),
      prisma.blogPost.count({ where }),
    ]);
    return json({ posts: posts.map((p) => blogOut(p)), total, perPage });
  }
  const [total, posts] = await Promise.all([
    prisma.blogPost.count({ where }),
    prisma.blogPost.findMany({ where, include, orderBy, skip: pg.offset, take: pg.limit }),
  ]);
  return json({
    posts: posts.map((p) => blogOut(p)),
    total,
    page: pg.page,
    pages: Math.max(1, Math.ceil(total / pg.limit)),
    limit: pg.limit,
    offset: pg.offset,
    perPage,
  });
});
