/**
 * DB-backed Zoom config + meeting-creation orchestration.
 * The client secret only ever moves: admin form -> encrypt -> DB, and
 * DB -> decrypt -> Zoom OAuth header. It is never returned by an API.
 */
import { prisma } from "./prisma";
import {
  createZoomMeeting, encryptZoomSecret, isValidTimezone, zoomConfigPublic,
  zoomCredentials, ZoomError, type FetchFn, type ZoomConfigRow,
} from "./zoom";

export async function getZoomConfigRow(): Promise<ZoomConfigRow | null> {
  return prisma.zoomConfig.findUnique({ where: { id: 1 } }).catch(() => null);
}

export async function getZoomConfigPublic() {
  return zoomConfigPublic(await getZoomConfigRow());
}

export type ZoomConfigInput = {
  enabled?: boolean;
  accountId?: string;
  clientId?: string;
  /** Non-empty = replace the stored secret; empty/omitted = keep it. */
  clientSecret?: string;
  clearClientSecret?: boolean;
  hostUserId?: string;
  defaultDuration?: number;
  defaultTimezone?: string;
};

export async function saveZoomConfig(input: ZoomConfigInput) {
  const data: Record<string, unknown> = {};
  if (input.enabled !== undefined) data.enabled = input.enabled;
  if (input.accountId !== undefined) data.accountId = input.accountId.trim() || null;
  if (input.clientId !== undefined) data.clientId = input.clientId.trim() || null;
  if (input.hostUserId !== undefined) data.hostUserId = input.hostUserId.trim() || null;
  if (input.clearClientSecret) data.clientSecretEncrypted = null;
  else if (input.clientSecret && input.clientSecret.trim())
    data.clientSecretEncrypted = encryptZoomSecret(input.clientSecret.trim());
  if (input.defaultDuration !== undefined) {
    const d = Math.round(input.defaultDuration);
    if (!Number.isFinite(d) || d < 5 || d > 1440)
      throw new ZoomError("Default duration must be between 5 and 1440 minutes.");
    data.defaultDuration = d;
  }
  if (input.defaultTimezone !== undefined) {
    const tz = input.defaultTimezone.trim() || "America/New_York";
    if (!isValidTimezone(tz))
      throw new ZoomError(`"${tz}" is not a valid IANA timezone (e.g. America/New_York).`);
    data.defaultTimezone = tz;
  }
  const row = await prisma.zoomConfig.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  return zoomConfigPublic(row);
}

export type ZoomAttempt = {
  status: "created" | "skipped" | "failed";
  message: string;
  zoomMeetingId?: string;
  zoomJoinUrl?: string;
  zoomStartUrl?: string | null;
};

/**
 * Try to create a Zoom meeting for a TownHall meeting. Never throws:
 * disabled / unconfigured / API failure all come back as a notice so the
 * TownHall meeting is still created (manual join link is the fallback).
 */
export async function attemptZoomMeeting(
  meeting: { title: string; startsAt: Date; endsAt?: Date | null; agenda?: string | null },
  fetchFn: FetchFn = fetch,
): Promise<ZoomAttempt> {
  const row = await getZoomConfigRow();
  if (!row?.enabled) {
    return {
      status: "skipped",
      message:
        "Zoom is disabled in Admin > Settings > Zoom, so no Zoom meeting was created. " +
        "The meeting was saved; add a manual Zoom join link or enable Zoom and edit the meeting to create one.",
    };
  }
  let creds;
  try {
    creds = zoomCredentials(row);
  } catch (e) {
    return {
      status: "skipped",
      message: (e as Error).message + " The meeting was saved without a Zoom link.",
    };
  }
  const duration = meeting.endsAt
    ? Math.round((meeting.endsAt.getTime() - meeting.startsAt.getTime()) / 60000)
    : undefined;
  try {
    const created = await createZoomMeeting(creds, {
      topic: meeting.title,
      startsAt: meeting.startsAt,
      duration: duration && duration > 0 ? duration : undefined,
      agenda: meeting.agenda || undefined,
    }, fetchFn);
    return {
      status: "created",
      message: "Zoom meeting created — members can use Launch Zoom Meeting to join.",
      ...created,
    };
  } catch (e) {
    return {
      status: "failed",
      message:
        (e as Error).message +
        " The TownHall meeting was still saved; paste a manual Zoom join link or fix Zoom settings and edit the meeting to retry.",
    };
  }
}
