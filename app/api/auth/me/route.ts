import { handle, json } from "@/lib/api";
import { getSessionUser, publicUser } from "@/lib/auth";

export const GET = handle(async (req: Request) => {
  const user = await getSessionUser(req);
  return json({ user: user ? publicUser(user) : null });
});
