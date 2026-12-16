import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { getZoomConfigRow } from "@/lib/zoom-db";
import { testZoomConnection } from "@/lib/zoom";

/**
 * Test the saved Zoom credentials: obtains a Server-to-Server OAuth token
 * (POST https://zoom.us/oauth/token, grant_type=account_credentials) and,
 * best-effort, GET /users/me. Always 200 with {ok, message} for Zoom-side
 * results (auth failures still 401/403); never leaks the secret.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  rateLimitIp(req, "zoom-test", 30, 60*60_000, String(me.id));
  const result = await testZoomConnection(await getZoomConfigRow());
  await audit(me.id, "admin.zoom_settings.test", "zoom-settings",
    { ok: result.ok }, req);
  return json(result);
});
