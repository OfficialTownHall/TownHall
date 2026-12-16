import { handle, json } from "@/lib/api";
import { listForumCategories } from "@/lib/forum";

/**
 * Forums page listing.
 *   GET /api/forum -> { categories: [...] }
 * Categories are ordered by section ("announcements" then "services"),
 * then sortOrder. threadCount/postCount are the mockup base counts plus
 * actual ForumThread rows.
 *   POST /api/forum/categories  (auth) create a category
 *   POST /api/forum/threads     (auth) create a thread
 */
export const GET = handle(async () => {
  return json({ categories: await listForumCategories() });
});
