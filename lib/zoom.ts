/**
 * Zoom integration — Server-to-Server OAuth (Zoom Marketplace app).
 *
 * Security model:
 * - Account ID / Client ID / Client Secret are entered by an admin and stored
 *   server-side only (ZoomConfig table, see lib/zoom-db.ts). They are kept
 *   out of SiteSetting so the generic settings API can never return them.
 * - The client secret is encrypted at rest with AES-256-GCM. The key comes
 *   from ZOOM_CONFIG_ENCRYPTION_KEY (base64/hex 32 bytes, or any passphrase,
 *   which is SHA-256 hashed). If that env var is unset, a fallback key is
 *   derived from DATABASE_URL — that keeps local/dev working but is weaker
 *   (anyone with the database URL + a DB dump could decrypt), so set
 *   ZOOM_CONFIG_ENCRYPTION_KEY in production. Changing the key makes a
 *   stored secret undecryptable; re-enter the secret in Admin > Settings.
 * - The secret is NEVER returned by any API: admin responses carry only
 *   `clientSecretSet` + a fixed mask. It is never logged.
 * - zoomStartUrl (host link) is admin-only; see lib/serialize.ts.
 *
 * Endpoints (defaults; ZOOM_OAUTH_BASE_URL / ZOOM_API_BASE_URL env overrides
 * exist only so tests can point at a mock Zoom server — leave unset in
 * production):
 * - POST https://zoom.us/oauth/token?grant_type=account_credentials&account_id=…
 *   with HTTP Basic base64(clientId:clientSecret)
 * - POST https://api.zoom.us/v2/users/{host}/meetings  (Bearer token)
 * - GET  https://api.zoom.us/v2/users/me               (best-effort check)
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { readTextCapped } from "./fetch-body";

export type ZoomConfigRow = {
  enabled: boolean;
  accountId: string | null;
  clientId: string | null;
  clientSecretEncrypted: string | null;
  hostUserId: string | null;
  defaultDuration: number;
  defaultTimezone: string;
};

export type ZoomCredentials = {
  accountId: string;
  clientId: string;
  clientSecret: string;
  hostUserId: string;
  defaultDuration: number;
  defaultTimezone: string;
};

export class ZoomError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/* ---------------- secret encryption (AES-256-GCM) ---------------- */

function encryptionKey(): Buffer {
  const raw = process.env.ZOOM_CONFIG_ENCRYPTION_KEY?.trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    const b64 = Buffer.from(raw, "base64");
    if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, ""))
      return b64;
    return createHash("sha256").update(raw).digest();
  }
  if (process.env.NODE_ENV === "production") {
    throw new ZoomError("ZOOM_CONFIG_ENCRYPTION_KEY must be set in production before storing a Zoom secret.");
  }
  // Fallback (documented above): derived, not random, so restarts can still
  // decrypt in local development only.
  return createHash("sha256")
    .update("townhall-zoom-config:" + (process.env.DATABASE_URL || "townhall-local-dev"))
    .digest();
}

/** Returns `v1:<iv>:<authTag>:<ciphertext>` (base64url parts). */
export function encryptZoomSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(":");
}

export function decryptZoomSecret(stored: string): string {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "v1")
    throw new ZoomError("Stored Zoom client secret is unreadable — re-enter it in Admin > Settings > Zoom.");
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm", encryptionKey(), Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "base64url")), decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new ZoomError(
      "Stored Zoom client secret could not be decrypted (encryption key changed?) — re-enter it in Admin > Settings > Zoom.");
  }
}

/* ---------------- config shaping ---------------- */

export const ZOOM_SECRET_MASK = "••••••••";

export function zoomConfigPublic(row: ZoomConfigRow | null) {
  const secretSet = Boolean(row?.clientSecretEncrypted);
  return {
    enabled: Boolean(row?.enabled),
    accountId: row?.accountId ?? "",
    clientId: row?.clientId ?? "",
    clientSecretSet: secretSet,
    clientSecretMasked: secretSet ? ZOOM_SECRET_MASK : "",
    hostUserId: row?.hostUserId ?? "",
    defaultDuration: row?.defaultDuration ?? 60,
    defaultTimezone: row?.defaultTimezone ?? "America/New_York",
    configured: Boolean(row?.accountId && row?.clientId && secretSet),
  };
}

/** Decrypted credentials, or a ZoomError explaining what is missing. */
export function zoomCredentials(row: ZoomConfigRow | null): ZoomCredentials {
  if (!row || !row.accountId || !row.clientId || !row.clientSecretEncrypted) {
    throw new ZoomError(
      "Zoom is not configured — enter the Account ID, Client ID and Client Secret in Admin > Settings > Zoom.");
  }
  return {
    accountId: row.accountId,
    clientId: row.clientId,
    clientSecret: decryptZoomSecret(row.clientSecretEncrypted),
    hostUserId: row.hostUserId?.trim() || "me",
    defaultDuration: row.defaultDuration || 60,
    defaultTimezone: row.defaultTimezone || "America/New_York",
  };
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Manual fallback join link: https URL only (blocks javascript: etc.). */
export function validateManualZoomUrl(v: string): string {
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    throw new ZoomError("Manual Zoom join link must be a valid https:// URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password)
    throw new ZoomError("Manual Zoom join link must start with https://.");
  return url.toString();
}

/* ---------------- Zoom API client ---------------- */

function zoomBase(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const url = new URL(raw);
  const loopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (process.env.NODE_ENV === "production") {
    // Overrides are a test hook. In production credentials/tokens
    // may only ever go to Zoom itself, whatever the env says.
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" ||
        !(host === "zoom.us" || host.endsWith(".zoom.us"))) {
      throw new ZoomError(
        "Zoom endpoint overrides must be https://*.zoom.us in production.");
    }
  } else if (url.protocol !== "https:" && !loopback) {
    throw new ZoomError("Zoom endpoint overrides must use https://.");
  }
  if (url.username || url.password) {
    throw new ZoomError("Zoom endpoint overrides must not contain credentials.");
  }
  return raw.replace(/\/+$/, "");
}
function oauthBase(): string {
  return zoomBase(process.env.ZOOM_OAUTH_BASE_URL, "https://zoom.us");
}
function apiBase(): string {
  return zoomBase(process.env.ZOOM_API_BASE_URL, "https://api.zoom.us/v2");
}

async function zoomFetch(fetchFn: FetchFn, url: string, init: RequestInit): Promise<Response> {
  try {
    // AbortSignal.timeout stays armed while the body is consumed,
    // so a slow-drip body cannot hang past 10 seconds.
    return await fetchFn(url, { ...init, signal: AbortSignal.timeout(10_000), redirect: "error" });
  } catch (e) {
    if (["AbortError", "TimeoutError"].includes((e as Error)?.name))
      throw new ZoomError("Zoom API request timed out after 10 seconds.");
    throw new ZoomError("Could not reach Zoom: " + ((e as Error)?.message || "network error"));
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const text = await readTextCapped(res, 256 * 1024);
    const data = JSON.parse(text);
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function zoomApiError(action: string, status: number, body: Record<string, unknown>): ZoomError {
  const detail =
    (typeof body.message === "string" && body.message) ||
    (typeof body.error_description === "string" && body.error_description) ||
    (typeof body.error === "string" && body.error) ||
    "";
  const code = body.code !== undefined ? ` (Zoom code ${body.code})` : "";
  return new ZoomError(
    `${action} failed: Zoom returned ${status}${detail ? ` — ${detail}` : ""}${code}. ` +
    "Check the Account ID, Client ID/Secret, host, and that the Zoom app has the meeting scopes.",
    status,
  );
}

export async function getZoomAccessToken(
  creds: ZoomCredentials, fetchFn: FetchFn = fetch,
): Promise<string> {
  const url =
    `${oauthBase()}/oauth/token?grant_type=account_credentials` +
    `&account_id=${encodeURIComponent(creds.accountId)}`;
  const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64");
  const res = await zoomFetch(fetchFn, url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "account_credentials",
      account_id: creds.accountId,
    }).toString(),
  });
  const body = await readJson(res);
  if (!res.ok || typeof body.access_token !== "string" || !body.access_token)
    throw zoomApiError("Zoom OAuth token request", res.status, body);
  return body.access_token;
}

export type ZoomTestResult = {
  ok: boolean;
  message: string;
  host?: string;
};

/**
 * Test connection: obtaining an OAuth token proves the credentials; a
 * best-effort GET /users/me adds host info when the app's scopes allow it
 * (meeting-only scopes still pass — token success is the criterion).
 */
export async function testZoomConnection(
  row: ZoomConfigRow | null, fetchFn: FetchFn = fetch,
): Promise<ZoomTestResult> {
  let creds: ZoomCredentials;
  try {
    creds = zoomCredentials(row);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  let token: string;
  try {
    token = await getZoomAccessToken(creds, fetchFn);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  let hostNote = "";
  let host: string | undefined;
  try {
    const res = await zoomFetch(fetchFn, `${apiBase()}/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await readJson(res);
    if (res.ok) {
      host = (typeof body.email === "string" && body.email) ||
        (typeof body.id === "string" && body.id) || undefined;
      if (host) hostNote = ` Zoom account user: ${host}.`;
    } else {
      hostNote =
        " (Token OK; /users/me was not readable with this app's scopes — " +
        "that is fine if meeting creation works.)";
    }
  } catch {
    hostNote = " (Token OK; /users/me check could not be completed.)";
  }
  return {
    ok: true,
    message: `Zoom connection successful — OAuth token obtained for host "${creds.hostUserId}".${hostNote}`,
    host,
  };
}

export type CreatedZoomMeeting = {
  zoomMeetingId: string;
  zoomJoinUrl: string;
  zoomStartUrl: string | null;
};

export async function createZoomMeeting(
  creds: ZoomCredentials,
  input: { topic: string; startsAt: Date; duration?: number; timezone?: string; agenda?: string },
  fetchFn: FetchFn = fetch,
): Promise<CreatedZoomMeeting> {
  const token = await getZoomAccessToken(creds, fetchFn);
  const duration = Math.min(1440, Math.max(5, Math.round(input.duration || creds.defaultDuration || 60)));
  const res = await zoomFetch(
    fetchFn,
    `${apiBase()}/users/${encodeURIComponent(creds.hostUserId)}/meetings`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        topic: input.topic,
        type: 2, // scheduled meeting
        start_time: input.startsAt.toISOString(),
        duration,
        timezone: input.timezone || creds.defaultTimezone,
        agenda: input.agenda || undefined,
        settings: { join_before_host: false, waiting_room: true },
      }),
    },
  );
  const body = await readJson(res);
  if (!res.ok) throw zoomApiError("Creating the Zoom meeting", res.status, body);
  const joinUrl = typeof body.join_url === "string" &&
    /^https:\/\//i.test(body.join_url) ? body.join_url : "";
  if (!joinUrl)
    throw new ZoomError("Zoom created a meeting but returned no join_url — check the meeting in Zoom and paste its join link manually.");
  return {
    zoomMeetingId: body.id !== undefined && body.id !== null ? String(body.id) : "",
    zoomJoinUrl: joinUrl,
    zoomStartUrl: typeof body.start_url === "string" &&
      /^https:\/\//i.test(body.start_url) ? body.start_url : null,
  };
}
