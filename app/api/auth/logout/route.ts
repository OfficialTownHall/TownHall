import { handle, json } from "@/lib/api";
import { destroySession, clearCookieHeader, getSessionUser, audit } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const user = await getSessionUser(req);
  await destroySession(req);
  if (user) await audit(user.id, "auth.logout", `user:${user.id}`, undefined, req);
  return json({ ok: true }, 200, { "Set-Cookie": clearCookieHeader(req) });
});
