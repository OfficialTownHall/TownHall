import { prisma } from "@/lib/prisma";
import { handle, json, ApiError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { forumThreadDetail } from "@/lib/forum";

/** GET /api/forum/threads/latest?category=<slug> — the category's most
 * recent thread, so forum-thread.html?category=<slug> always lands on a
 * populated thread page. Categories created in the app get the PDF
 * thread; if a category somehow has none, the newest thread overall is
 * returned rather than an empty page. */
export const GET = handle(async (req: Request) => {
  const slug = new URL(req.url).searchParams.get("category")?.trim();
  const user = await getSessionUser(req).catch(() => null);
  let thread = slug
    ? await prisma.forumThread.findFirst({
        where: { category: { slug }, hidden: false },
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        select: { id: true },
      })
    : null;
  if (!thread) {
    thread = await prisma.forumThread.findFirst({
      where: { hidden: false },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { id: true },
    });
  }
  if (!thread) throw new ApiError(404, "No forum threads yet");
  const detail = await forumThreadDetail(thread.id, user?.id ?? null);
  if (!detail) throw new ApiError(404, "Thread not found");
  return json(detail);
});
