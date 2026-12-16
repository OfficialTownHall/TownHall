import { handle, json, readBody, str, num, bool, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { getZoomConfigPublic, saveZoomConfig } from "@/lib/zoom-db";
import { ZoomError } from "@/lib/zoom";

/**
 * Admin Zoom settings (Server-to-Server OAuth). The client secret is
 * write-only: GET returns enabled/accountId/clientId/host/defaults plus
 * clientSecretSet + a fixed mask — never the secret or its ciphertext.
 */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_settings");
  return json({ zoom: await getZoomConfigPublic() });
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  const body = await readBody(req);
  const src = (body.zoom && typeof body.zoom === "object"
    ? body.zoom : body) as Record<string, unknown>;
  try {
    const zoom = await saveZoomConfig({
      enabled: bool(src.enabled),
      accountId: src.accountId !== undefined ? str(src.accountId) : undefined,
      clientId: src.clientId !== undefined ? str(src.clientId) : undefined,
      // Empty secret = keep the stored one (the form never shows it).
      clientSecret: src.clientSecret !== undefined ? str(src.clientSecret) : undefined,
      clearClientSecret: bool(src.clearClientSecret),
      hostUserId: src.hostUserId !== undefined ? str(src.hostUserId)
        : src.host !== undefined ? str(src.host) : undefined,
      defaultDuration: src.defaultDuration !== undefined ? num(src.defaultDuration) : undefined,
      defaultTimezone: src.defaultTimezone !== undefined ? str(src.defaultTimezone) : undefined,
    });
    // Audit field names only — never values, never the secret.
    await audit(me.id, "admin.zoom_settings.update", "zoom-settings",
      Object.keys(src).filter((k) => k !== "clientSecret"), req);
    return json({ zoom });
  } catch (e) {
    if (e instanceof ZoomError) throw new ApiError(400, e.message);
    throw e;
  }
});
