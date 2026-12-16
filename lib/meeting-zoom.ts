/** Shared Zoom handling for the admin meeting create/edit endpoints. */
import { prisma } from "./prisma";
import { str, bool, ApiError } from "./api";
import { validateManualZoomUrl, ZoomError } from "./zoom";
import type { ZoomAttempt } from "./zoom-db";

/** Manual fallback join link from the form (several accepted field names). */
export function manualZoomFrom(body: Record<string, unknown>): string | null | undefined {
  const raw = body.manualZoomJoinUrl ?? body.manualZoomUrl ?? body.zoomJoinUrlManual;
  if (raw === undefined) return undefined;
  const v = str(raw);
  if (!v) return null;
  try {
    return validateManualZoomUrl(v);
  } catch (e) {
    throw new ApiError(400, (e as ZoomError).message);
  }
}

export function wantsZoom(body: Record<string, unknown>): boolean {
  const direct = bool(body.createZoom);
  if (direct !== undefined) return direct;
  const zoom = body.zoom as Record<string, unknown> | undefined;
  return Boolean(zoom && bool(zoom.create));
}

/** Persist a successful Zoom creation onto the meeting row. */
export async function applyZoomAttempt(meetingId: number, attempt: ZoomAttempt) {
  if (attempt.status !== "created") return null;
  return prisma.meeting.update({
    where: { id: meetingId },
    data: {
      zoomMeetingId: attempt.zoomMeetingId || null,
      zoomJoinUrl: attempt.zoomJoinUrl || null,
      zoomStartUrl: attempt.zoomStartUrl || null,
    },
    include: { rsvps: true },
  });
}
