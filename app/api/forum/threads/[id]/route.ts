import { handle, json, idParam, ApiError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { forumThreadDetail } from "@/lib/forum";

/** GET /api/forum/threads/:id — thread page detail (public; the
 * member's own rating/helpful values are included when signed in). */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const user = await getSessionUser(req).catch(() => null);
  const detail = await forumThreadDetail(idParam(id), user?.id ?? null);
  if (!detail) throw new ApiError(404, "Thread not found");
  return json(detail);
});
