import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError, searchTerm } from "@/lib/api";
import { getSessionUser, requireActiveUser, notifyAdmins, ADMIN_ROLES, assertNotMaintenance, siteSetting, siteSettingOn } from "@/lib/auth";
import { cleanWindowMinutes, DEFAULT_VOTING_WINDOW_MINUTES, VOTING_WINDOW_SETTING } from "@/lib/voting";
import { petitionOut, petitionInclude } from "@/lib/serialize";

/**
 * Public petition list.
 *   ?category=<slug>|all  ?q=  ?featured=1 (the "Featured" tab)
 *   ?sort=new|top         newest first, or most votes first
 *   ?limit=&offset= (or ?page=&pageSize=)
 *     -> { petitions, total, page, pages, limit, offset }
 * Without paging params the legacy behaviour is kept (up to 200 rows),
 * plus the true `total` for the filtered set.
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const category = url.searchParams.get("category") ?? "all";
  const q = (url.searchParams.get("q") ?? "").trim();
  const sort = url.searchParams.get("sort") ?? "top";
  const featured = ["1", "true", "yes"].includes(
    (url.searchParams.get("featured") ?? "").toLowerCase(),
  );
  const me = await getSessionUser(req);
  const isAdmin = me && (ADMIN_ROLES as readonly string[]).includes(me.role);
  const where: Record<string, unknown> = {};
  // Public listings (index + townhall) show live petitions only; flagged,
  // closed, rejected or legacy pending petitions leave the listings.
  if (!isAdmin) where.status = { in: ["ACTIVE", "APPROVED"] };
  if (category && category !== "all") where.category = { slug: category };
  if (!isAdmin) where.category = { ...(where.category as object), enabled: true };
  if (featured) where.featured = true;
  if (q) where.OR = [{ title: { contains: searchTerm(q) } }, { description: { contains: searchTerm(q) } }];

  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("pageSize");
  const rawPage = url.searchParams.get("page");
  const paged = rawLimit !== null || rawPage !== null;
  const limit = Math.min(200, Math.max(1, Math.floor(Number(rawLimit)) || 10));
  const page = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const offset =
    url.searchParams.get("offset") !== null
      ? Math.max(0, Math.floor(Number(url.searchParams.get("offset"))) || 0)
      : (page - 1) * limit;

  const total = await prisma.petition.count({ where });
  // sort=new pages in the database. sort=top orders by the vote count,
  // which is computed from the votes relation, so the filtered set is
  // sorted first and then sliced — page boundaries stay correct either way.
  const rows = await prisma.petition.findMany({
    where,
    include: petitionInclude,
    // Relation-count ordering keeps sort=top in the database instead
    // of loading every petition (and vote) to sort in memory.
    orderBy: sort === "top"
      ? [{ votes: { _count: "desc" } }, { createdAt: "desc" }, { id: "desc" }] as never
      : [{ createdAt: "desc" }, { id: "desc" }],
    skip: paged ? offset : 0,
    take: paged ? limit : 200,
  });
  let petitions = rows.map((p) => petitionOut(p, me?.id));
  if (sort === "top") {
    petitions = petitions.sort(
      (a, b) => b.total - a.total || +new Date(b.createdAt) - +new Date(a.createdAt),
    );
  }
  return json({
    petitions,
    total,
    ...(paged
      ? {
          page: Math.floor(offset / limit) + 1,
          pages: Math.max(1, Math.ceil(total / limit)),
          limit,
          offset,
        }
      : {}),
  });
});

export const POST = handle(async (req: Request) => {
  const me = await requireActiveUser(req);
  rateLimitIp(req, "petition-create", 20, 60 * 60_000, String(me.id));
  await assertNotMaintenance(me);
  const body = await readBody(req);
  const title = str(body.title), description = str(body.description);
  const categorySlug = str(body.categorySlug || body.category);
  if (title.length > 300 || description.length > 20000) throw new ApiError(400, "Petition title must be 300 characters or fewer and description 20,000 or fewer");
  if (!title || !description) throw new ApiError(400, "Title and description are required");
  const category = categorySlug
    ? await prisma.category.findUnique({ where: { slug: categorySlug } })
    : await prisma.category.findFirst({ where: { enabled: true }, orderBy: { sortOrder: "asc" } });
  if (!category) throw new ApiError(400, "Unknown category");
  if (!category.enabled) throw new ApiError(400, "That category is currently disabled");
  let deadline: Date | null = null;
  if (body.deadline) {
    deadline = new Date(str(body.deadline));
    if (isNaN(deadline.getTime())) throw new ApiError(400, "Invalid deadline");
  }
  // Brian's requirement: a submitted petition is logged in the database and
  // placed on the index and townhall pages immediately, so it is created
  // ACTIVE (visible at once) — unless an admin has explicitly turned on
  // Admin Settings > Petition Review Required, in which case it is held
  // PENDING (hidden from public listings) until approved in the dashboard.
  // The seeded default is off, preserving the immediate-visibility rule.
  const votingWindowMinutes = cleanWindowMinutes(await siteSetting(VOTING_WINDOW_SETTING)) ?? DEFAULT_VOTING_WINDOW_MINUTES;
  const reviewRequired = await siteSettingOn("petition_review_required", false);
  const petition = await prisma.petition.create({
    data: { title, description, categoryId: category.id, authorId: me.id, status: reviewRequired ? "PENDING" : "ACTIVE", deadline, approvedAt: reviewRequired ? null : new Date(), votingWindowMinutes },
    include: petitionInclude,
  });
  await notifyAdmins("petition_submitted", "New petition submitted", title, "/admin/petitions.html");
  return json({ petition: petitionOut(petition, me.id) }, 201);
});
