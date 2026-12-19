import { prisma } from "@/lib/prisma";
import {
  MailchimpError, encryptMailchimpKey, mailchimpConfigPublic,
  mailchimpCredentials, redactMailchimpError, sanitizeMailchimpTags,
  syncMailchimpMember, testMailchimpConnection,
  validateAudienceId, validateMailchimpApiKey, validateServerPrefix,
  type FetchFn, type MailchimpConfigRow,
} from "@/lib/mailchimp";

/**
 * DB-backed Mailchimp config + sync orchestration. The API key only
 * ever moves: admin form -> encrypt -> DB, and DB -> decrypt ->
 * Authorization header. It is never returned by an API, logged,
 * emailed or exported. Every sync failure is recorded on the
 * subscriber row (redacted) and returned — the local signup, ticket
 * and reply email are always preserved.
 */

export async function getMailchimpConfigRow(): Promise<MailchimpConfigRow | null> {
  return prisma.mailchimpConfig.findUnique({ where: { id: 1 } })
    .catch(() => null) as Promise<MailchimpConfigRow | null>;
}

export async function getMailchimpConfigPublic() {
  const [row, synced, pending, failed] = await Promise.all([
    getMailchimpConfigRow(),
    prisma.newsletterSubscriber.count({
      where: { mailchimpStatus: "synced" } }).catch(() => 0),
    prisma.newsletterSubscriber.count({
      where: { mailchimpStatus: "pending" } }).catch(() => 0),
    prisma.newsletterSubscriber.count({
      where: { mailchimpStatus: "failed" } }).catch(() => 0),
  ]);
  return {
    ...mailchimpConfigPublic(row),
    counts: { synced, pending, failed },
  };
}

export type MailchimpConfigInput = {
  enabled?: boolean;
  /** Non-empty = replace the stored key; empty/omitted = keep it.
   *  The stored key is never sent back to the browser. */
  apiKey?: string;
  clearApiKey?: boolean;
  audienceId?: string;
  serverPrefix?: string;
  doubleOptIn?: boolean;
  tags?: string | string[];
};

export async function saveMailchimpConfig(input: MailchimpConfigInput) {
  const data: Record<string, unknown> = {};
  if (input.enabled !== undefined) data.enabled = Boolean(input.enabled);
  if (input.audienceId !== undefined) {
    data.audienceId = validateAudienceId(input.audienceId) || null;
  }
  if (input.serverPrefix !== undefined) {
    data.serverPrefix = validateServerPrefix(input.serverPrefix) || null;
  }
  if (input.doubleOptIn !== undefined) {
    data.doubleOptIn = Boolean(input.doubleOptIn);
  }
  if (input.tags !== undefined) {
    data.tags = sanitizeMailchimpTags(input.tags).join(", ") || null;
  }
  if (input.clearApiKey) data.apiKeyEncrypted = null;
  else if (input.apiKey && input.apiKey.trim()) {
    data.apiKeyEncrypted = encryptMailchimpKey(
      validateMailchimpApiKey(input.apiKey));
  }
  // Enabling with nothing configured would silently fail every
  // signup sync — refuse and say what is missing instead.
  const current = await getMailchimpConfigRow();
  const merged = { ...(current ?? {}), ...data } as MailchimpConfigRow;
  if (merged.enabled) mailchimpCredentials(merged);
  await prisma.mailchimpConfig.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  return getMailchimpConfigPublic();
}

export interface MailchimpAttempt {
  status: "synced" | "pending" | "skipped" | "failed";
  message: string;
}

/**
 * Sync one local subscriber to Mailchimp. Never throws: disabled /
 * unconfigured / API failure all come back as a notice and are
 * recorded on the row, so the local record is always preserved.
 */
export async function attemptMailchimpSync(
  subscriber: { id: number; email: string; tags?: string | null },
  mode: "signup" | "sync" | "unsubscribe",
  fetchFn: FetchFn = fetch,
): Promise<MailchimpAttempt> {
  const row = await getMailchimpConfigRow();
  if (!row?.enabled) {
    return { status: "skipped",
      message: "Mailchimp sync is switched off in Newsletter Settings." };
  }
  let creds;
  try {
    creds = mailchimpCredentials(row);
  } catch (e) {
    const message = redactMailchimpError(
      e instanceof Error ? e.message : String(e));
    await recordSyncResult(subscriber.id, "failed", message);
    return { status: "failed", message };
  }
  try {
    const outcome = await syncMailchimpMember(
      creds, subscriber.email, mode, fetchFn, subscriber.tags ?? "");
    await recordSyncResult(subscriber.id, outcome.status, null);
    return {
      status: outcome.status,
      message: outcome.status === "pending"
        ? "Mailchimp double opt-in confirmation sent."
        : mode === "unsubscribe"
          ? "Unsubscribed in Mailchimp."
          : "Synced to Mailchimp.",
    };
  } catch (e) {
    const message = redactMailchimpError(
      e instanceof Error ? e.message : String(e),
      creds.apiKey, subscriber.email);
    console.error(`[mailchimp] sync failed for subscriber ` +
      `${subscriber.id}: ${message}`);
    await recordSyncResult(subscriber.id, "failed", message);
    return { status: "failed", message };
  }
}

async function recordSyncResult(
  id: number, status: string, error: string | null,
): Promise<void> {
  await prisma.newsletterSubscriber.update({
    where: { id },
    data: {
      mailchimpStatus: status,
      mailchimpSyncedAt: status === "failed" ? undefined : new Date(),
      mailchimpError: error,
    },
  }).catch(() => null);
}

/** Test connection button: ping + audience, status stored. */
export async function attemptMailchimpTest(
  fetchFn: FetchFn = fetch,
): Promise<{
  ok: boolean; message: string;
  audienceName?: string; memberCount?: number | null;
}> {
  const row = await getMailchimpConfigRow();
  try {
    const creds = mailchimpCredentials(row);
    const result = await testMailchimpConnection(creds, fetchFn);
    const message = `Connected to Mailchimp` +
      (result.audienceName ? ` — audience "${result.audienceName}"` : "") +
      (result.memberCount !== null
        ? ` (${result.memberCount} member${result.memberCount === 1 ? "" : "s"})`
        : "") + ".";
    await prisma.mailchimpConfig.update({
      where: { id: 1 },
      data: { lastTestAt: new Date(), lastTestStatus: "ok",
        lastTestError: null },
    }).catch(() => null);
    return { ok: true, message, ...result };
  } catch (e) {
    let apiKey: string | undefined;
    try { apiKey = row ? mailchimpCredentials(row).apiKey : undefined; }
    catch { /* unconfigured: nothing to redact */ }
    const message = redactMailchimpError(
      e instanceof Error ? e.message : String(e), apiKey);
    if (row) {
      await prisma.mailchimpConfig.update({
        where: { id: 1 },
        data: { lastTestAt: new Date(), lastTestStatus: "failed",
          lastTestError: message },
      }).catch(() => null);
    }
    return { ok: false, message };
  }
}

/**
 * "Sync Existing Subscribers": push every locally-subscribed
 * address (oldest first, capped) with status_if_new semantics.
 * Failures are recorded per row and never stop the batch.
 */
export async function syncExistingSubscribers(
  limit = 500,
  fetchFn: FetchFn = fetch,
  offset = 0,
): Promise<{
  ok: boolean; message: string;
  total: number; totalSubscribed: number; offset: number;
  synced: number; pending: number; failed: number;
  skipped: number;
}> {
  const row = await getMailchimpConfigRow();
  if (!row?.enabled) {
    throw new MailchimpError(
      "Mailchimp sync is switched off — enable it in Newsletter " +
      "Settings and save before syncing existing subscribers.");
  }
  mailchimpCredentials(row); // fail fast with the exact gap
  const capped = Math.min(Math.max(1, Math.round(limit) || 500), 500);
  const skip = Math.min(Math.max(0, Math.round(offset) || 0), 100000);
  const totalSubscribed = await prisma.newsletterSubscriber.count({
    where: { status: "SUBSCRIBED" } });
  const rows = await prisma.newsletterSubscriber.findMany({
    where: { status: "SUBSCRIBED" },
    select: { id: true, email: true, tags: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip, take: capped,
  });
  let synced = 0, pending = 0, failed = 0;
  let firstError = "";
  for (const sub of rows) {
    const attempt = await attemptMailchimpSync(sub, "sync", fetchFn);
    if (attempt.status === "synced") synced++;
    else if (attempt.status === "pending") pending++;
    else if (attempt.status === "failed") {
      failed++;
      if (!firstError) firstError = attempt.message;
    }
  }
  const message = rows.length === 0
    ? "No subscribed email addresses to sync yet."
    : `Synced ${synced + pending} of ${rows.length} existing ` +
      `subscriber${rows.length === 1 ? "" : "s"} to Mailchimp` +
      (pending ? ` (${pending} awaiting double opt-in confirmation)` : "") +
      (failed ? `; ${failed} failed — see the list for details.` : ".");
  await prisma.mailchimpConfig.update({
    where: { id: 1 },
    data: {
      lastSyncAt: new Date(),
      lastSyncStatus: failed ? "completed_with_errors" : "ok",
      lastSyncError: firstError || null,
    },
  }).catch(() => null);
  return {
    ok: failed === 0, message, total: rows.length,
    totalSubscribed, offset: skip,
    synced, pending, failed, skipped: 0,
  };
}
