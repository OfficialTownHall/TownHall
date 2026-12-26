import {
  createCipheriv, createDecipheriv, createHash, randomBytes,
} from "crypto";
import { isValidEmail } from "@/lib/mail";
import { readTextCapped } from "@/lib/fetch-body";

/**
 * Mailchimp integration (Admin > Newsletter > Newsletter Settings).
 *
 * Security model (same pattern as Zoom, lib/zoom.ts):
 * - The API key is entered by an admin, stored AES-256-GCM encrypted
 *   in the MailchimpConfig table (kept out of SiteSetting so the
 *   generic settings API can never return it), and is NEVER returned
 *   by any API — responses carry only `apiKeySet` + a fixed mask.
 *   It is never logged, emailed, or included in CSV exports.
 * - Encryption key: MAILCHIMP_CONFIG_ENCRYPTION_KEY, else the
 *   existing ZOOM_CONFIG_ENCRYPTION_KEY / TOTP_ENCRYPTION_KEY the
 *   installer already generates (base64/hex 32 bytes, or any
 *   passphrase, SHA-256 hashed). Production requires one of them.
 * - SSRF-safe by construction: the only host ever contacted is
 *   https://<dc>.api.mailchimp.com where <dc> must match
 *   /^[a-z]{2}\d{1,2}$/ (derived from the API key suffix, or a
 *   validated override). No user-supplied URL is ever fetched, and
 *   redirects are refused so the Authorization header cannot be
 *   forwarded elsewhere.
 *
 * Official Marketing API calls used:
 * - PUT  /3.0/lists/{audience_id}/members/{subscriber_hash}
 *        (subscriber_hash = MD5 of the lowercased email) with
 *        status/status_if_new "subscribed" or "pending"
 *        (double opt-in), then tags via
 *        POST /3.0/lists/{audience_id}/members/{hash}/tags
 * - GET  /3.0/ping and GET /3.0/lists/{audience_id} (test)
 * Auth: HTTP Basic, any username, password = API key.
 */

export type MailchimpConfigRow = {
  enabled: boolean;
  apiKeyEncrypted: string | null;
  audienceId: string | null;
  serverPrefix: string | null;
  doubleOptIn: boolean;
  tags: string | null;
  lastTestAt: Date | null;
  lastTestStatus: string | null;
  lastTestError: string | null;
  lastSyncAt: Date | null;
  lastSyncStatus: string | null;
  lastSyncError: string | null;
};

export class MailchimpError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/* ---------------- secret encryption (AES-256-GCM) ---------------- */

function encryptionKey(): Buffer {
  const raw = (process.env.MAILCHIMP_CONFIG_ENCRYPTION_KEY ||
    process.env.ZOOM_CONFIG_ENCRYPTION_KEY ||
    process.env.TOTP_ENCRYPTION_KEY || "").trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    const b64 = Buffer.from(raw, "base64");
    if (b64.length === 32 &&
        b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) {
      return b64;
    }
    return createHash("sha256").update(raw).digest();
  }
  if (process.env.NODE_ENV === "production") {
    throw new MailchimpError(
      "MAILCHIMP_CONFIG_ENCRYPTION_KEY (or ZOOM_CONFIG_ENCRYPTION_KEY) " +
      "must be set in production before storing a Mailchimp API key.");
  }
  // Local/dev fallback (same documented weakness as Zoom): derived
  // from DATABASE_URL so restarts can still decrypt.
  return createHash("sha256")
    .update("townhall-mailchimp-config:" +
      (process.env.DATABASE_URL || "townhall-local-dev"))
    .digest();
}

/** Returns `v1:<iv>:<authTag>:<ciphertext>` (base64url parts). */
export function encryptMailchimpKey(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(":");
}

export function decryptMailchimpKey(stored: string): string {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new MailchimpError(
      "Stored Mailchimp API key is unreadable — re-enter it in " +
      "Admin > Newsletter > Newsletter Settings.");
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm", encryptionKey(), Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "base64url")), decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new MailchimpError(
      "Stored Mailchimp API key could not be decrypted (encryption " +
      "key changed?) — re-enter it in Admin > Newsletter > " +
      "Newsletter Settings.");
  }
}

/* ---------------- validation / shaping ---------------- */

export const MAILCHIMP_KEY_MASK = "••••••••";
export const MAILCHIMP_DC_RE = /^[a-z]{2}\d{1,2}$/;

/** API keys look like "<hex>-us21". Accept the general shape, reject
 *  whitespace/control characters; the dc suffix is checked separately
 *  when deriving the server prefix. */
export function validateMailchimpApiKey(v: unknown): string {
  const key = typeof v === "string" ? v.trim() : "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{9,127}$/.test(key)) {
    throw new MailchimpError(
      "That does not look like a Mailchimp API key. Copy the full " +
      "key from Mailchimp (it ends with a suffix like -us21).");
  }
  return key;
}

export function validateAudienceId(v: unknown): string {
  const id = typeof v === "string" ? v.trim() : "";
  if (!id) return "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    throw new MailchimpError(
      "Audience ID must be the ID from Mailchimp Audience settings " +
      "(letters, numbers, dashes and underscores only).");
  }
  return id;
}

/** Data-centre prefix from the key suffix ("…-us21" -> "us21"). */
export function deriveServerPrefix(apiKey: string): string {
  const suffix = apiKey.trim().split("-").pop()?.toLowerCase() || "";
  return MAILCHIMP_DC_RE.test(suffix) ? suffix : "";
}

/** Validated dc override; "" = derive from the key. Anything else
 *  is rejected, so the API host can never be steered off
 *  *.api.mailchimp.com. */
export function validateServerPrefix(v: unknown): string {
  const dc = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!dc) return "";
  if (!MAILCHIMP_DC_RE.test(dc)) {
    throw new MailchimpError(
      "Server prefix must look like us21 (the suffix of your API " +
      "key), or be left blank to derive it from the key.");
  }
  return dc;
}

/** Comma/newline-separated tags -> clean list (max 20, 100 chars). */
export function sanitizeMailchimpTags(v: unknown): string[] {
  const raw = Array.isArray(v) ? v
    : typeof v === "string" ? v.split(/[,\n]/) : [];
  const out: string[] = [];
  for (const item of raw) {
    const tag = (typeof item === "string" ? item : "")
      .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ")
      .trim().slice(0, 100);
    if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      out.push(tag);
    }
    if (out.length >= 20) break;
  }
  return out;
}

export function mailchimpConfigPublic(row: MailchimpConfigRow | null) {
  const keySet = Boolean(row?.apiKeyEncrypted);
  let derived = "";
  if (keySet) {
    try { derived = deriveServerPrefix(decryptMailchimpKey(row!.apiKeyEncrypted!)); }
    catch { derived = ""; }
  }
  const override = row?.serverPrefix || "";
  return {
    enabled: Boolean(row?.enabled),
    apiKeySet: keySet,
    apiKeyMasked: keySet ? MAILCHIMP_KEY_MASK : "",
    audienceId: row?.audienceId ?? "",
    serverPrefix: override,
    derivedServerPrefix: derived,
    effectiveServerPrefix: override || derived,
    doubleOptIn: Boolean(row?.doubleOptIn),
    tags: sanitizeMailchimpTags(row?.tags ?? ""),
    configured: Boolean(keySet && row?.audienceId && (override || derived)),
    lastTestAt: row?.lastTestAt ?? null,
    lastTestStatus: row?.lastTestStatus ?? null,
    lastTestError: row?.lastTestError ?? null,
    lastSyncAt: row?.lastSyncAt ?? null,
    lastSyncStatus: row?.lastSyncStatus ?? null,
    lastSyncError: row?.lastSyncError ?? null,
  };
}

export interface MailchimpCredentials {
  apiKey: string;
  audienceId: string;
  serverPrefix: string;
  doubleOptIn: boolean;
  tags: string[];
}

/** Decrypted credentials, or a MailchimpError explaining the gap.
 *  The key in the returned object must only ever go into the
 *  Authorization header — never into logs, errors or responses. */
export function mailchimpCredentials(
  row: MailchimpConfigRow | null,
): MailchimpCredentials {
  if (!row?.apiKeyEncrypted) {
    throw new MailchimpError(
      "Mailchimp is not configured — enter an API key in Admin > " +
      "Newsletter > Newsletter Settings.");
  }
  const apiKey = decryptMailchimpKey(row.apiKeyEncrypted);
  const audienceId = validateAudienceId(row.audienceId ?? "");
  if (!audienceId) {
    throw new MailchimpError(
      "Mailchimp Audience ID is not set in Admin > Newsletter > " +
      "Newsletter Settings.");
  }
  const serverPrefix = validateServerPrefix(row.serverPrefix ?? "") ||
    deriveServerPrefix(apiKey);
  if (!serverPrefix) {
    throw new MailchimpError(
      "Could not derive the Mailchimp server prefix from the API " +
      "key — enter it (for example us21) in Newsletter Settings.");
  }
  return {
    apiKey, audienceId, serverPrefix,
    doubleOptIn: Boolean(row.doubleOptIn),
    tags: sanitizeMailchimpTags(row.tags ?? ""),
  };
}

/** MD5 of the lowercased email — Mailchimp's subscriber_hash. */
export function subscriberHash(email: string): string {
  return createHash("md5").update(email.trim().toLowerCase()).digest("hex");
}

/* ---------------- API client ---------------- */

function apiBase(serverPrefix: string): string {
  // serverPrefix is regex-validated before it can reach here; check
  // again so no caller can ever steer the host elsewhere.
  if (!MAILCHIMP_DC_RE.test(serverPrefix)) {
    throw new MailchimpError("Invalid Mailchimp server prefix.");
  }
  return `https://${serverPrefix}.api.mailchimp.com/3.0`;
}

/** Strip anything secret/personal from an error string before it is
 *  stored, logged or shown. */
export function redactMailchimpError(
  message: string, apiKey?: string, email?: string,
): string {
  let out = String(message || "Mailchimp request failed");
  if (apiKey) out = out.split(apiKey).join("[redacted]");
  if (email) out = out.split(email).join("[email]");
  out = out.replace(/Basic\s+[A-Za-z0-9+/=]+/gi, "Basic [redacted]")
    .replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return out.slice(0, 500) || "Mailchimp request failed";
}

async function mailchimpFetch(
  creds: MailchimpCredentials,
  method: string,
  path: string,
  body: unknown,
  fetchFn: FetchFn,
): Promise<Record<string, unknown>> {
  const url = `${apiBase(creds.serverPrefix)}${path}`;
  let res: Response;
  try {
    res = await fetchFn(url, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Basic " +
          Buffer.from(`townhall:${creds.apiKey}`).toString("base64"),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (e) {
    throw new MailchimpError(redactMailchimpError(
      `Could not reach Mailchimp: ${e instanceof Error ? e.message : String(e)}`,
      creds.apiKey));
  }
  const data = await readTextCapped(res, 256 * 1024)
    .then((t) => { try { return JSON.parse(t); } catch { return {}; } })
    .catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) {
    const title = typeof data.title === "string" ? data.title : "";
    const detail = typeof data.detail === "string" ? data.detail : "";
    throw new MailchimpError(
      redactMailchimpError(
        `Mailchimp ${res.status}${title ? ` ${title}` : ""}` +
        `${detail ? `: ${detail}` : ""}`, creds.apiKey),
      res.status);
  }
  return data;
}

export interface MailchimpSyncOutcome {
  status: "synced" | "pending";
  memberStatus: string;
}

/**
 * Add/update one member (official upsert):
 * PUT /lists/{audience_id}/members/{subscriber_hash}
 * - mode "signup": explicit status subscribed/pending (a fresh or
 *   returning signup; pending = double opt-in confirmation email).
 * - mode "sync": status_if_new only, so syncing the existing list
 *   never downgrades an already-subscribed member to pending or
 *   resurrects someone who unsubscribed inside Mailchimp.
 * - mode "unsubscribe": status unsubscribed.
 * Tags are applied afterwards via the member tags endpoint.
 */
export async function syncMailchimpMember(
  creds: MailchimpCredentials,
  email: string,
  mode: "signup" | "sync" | "unsubscribe",
  fetchFn: FetchFn = fetch,
  /** Per-contact tags (Add Email Contact), merged with global tags. */
  extraTags: string | string[] = "",
): Promise<MailchimpSyncOutcome> {
  const cleanEmail = email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw new MailchimpError("Invalid email address for Mailchimp sync.");
  }
  const hash = subscriberHash(cleanEmail);
  const memberPath =
    `/lists/${encodeURIComponent(creds.audienceId)}/members/${hash}`;
  const wanted = mode === "unsubscribe" ? "unsubscribed"
    : creds.doubleOptIn ? "pending" : "subscribed";
  const body: Record<string, unknown> = mode === "sync"
    ? { email_address: cleanEmail, status_if_new: wanted }
    : { email_address: cleanEmail, status: wanted, status_if_new: wanted };
  let member: Record<string, unknown>;
  try {
    member = await mailchimpFetch(creds, "PUT", memberPath, body, fetchFn);
  } catch (e) {
    if (e instanceof MailchimpError) {
      throw new MailchimpError(
        redactMailchimpError(e.message, creds.apiKey, cleanEmail), e.status);
    }
    throw e;
  }
  const allTags = sanitizeMailchimpTags(
    [...creds.tags, ...sanitizeMailchimpTags(extraTags)]);
  if (mode !== "unsubscribe" && allTags.length) {
    await mailchimpFetch(creds, "POST", `${memberPath}/tags`, {
      tags: allTags.map((name) => ({ name, status: "active" })),
    }, fetchFn).catch((e: unknown) => {
      throw new MailchimpError(redactMailchimpError(
        `Member saved in Mailchimp but tags failed: ` +
        `${e instanceof Error ? e.message : String(e)}`,
        creds.apiKey, cleanEmail));
    });
  }
  const memberStatus = typeof member.status === "string"
    ? member.status : wanted;
  return {
    status: memberStatus === "pending" ? "pending" : "synced",
    memberStatus,
  };
}

/** Test connection: ping + audience lookup (no member changes). */
export async function testMailchimpConnection(
  creds: MailchimpCredentials,
  fetchFn: FetchFn = fetch,
): Promise<{ healthStatus: string; audienceName: string; memberCount: number | null }> {
  const ping = await mailchimpFetch(creds, "GET", "/ping", undefined, fetchFn);
  const list = await mailchimpFetch(
    creds, "GET",
    `/lists/${encodeURIComponent(creds.audienceId)}`, undefined, fetchFn);
  const stats = (list.stats && typeof list.stats === "object")
    ? list.stats as Record<string, unknown> : {};
  return {
    healthStatus: typeof ping.health_status === "string"
      ? ping.health_status : "ok",
    audienceName: typeof list.name === "string" ? list.name : "",
    memberCount: typeof stats.member_count === "number"
      ? stats.member_count : null,
  };
}
