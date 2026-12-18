import { prisma } from "@/lib/prisma";
import { handle, json, readBody, bool, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  EMAIL_RE, isValidPhone, RECOVERY_TYPES,
} from "@/lib/account-settings";

const BOOL_FIELDS = [
  "emailNotifications", "petitionAlerts", "commentAlerts", "voteAlerts",
  "meetingReminders", "weeklyDigest", "profilePublic", "showVotingHistory",
  "showExperience", "twoFactorEnabled", "loginAlerts", "trustedDevices",
  // notifications.html — one field per toggle
  "notifyNewPetitions", "notifyPetitionComments", "notifyCommentReplies",
  "notifyNewVotes", "notifyVotingDeadlines", "notifyBoardDecisions",
  "notifyMeetingAnnouncements", "notifyRoadmapChanges", "notifyProjectUpdates",
  "notifyMemberMentions",
  // privacy-settings.html — one field per toggle
  "showRealName", "showEmail", "showLocation", "showWebsite", "showBiography",
  "showOnlineStatus", "allowProfileComments",
  // account-deactivation.html
  "retainContributions",
  // security.html Account Recovery modal
  "recoveryEmailNotifications",
  // member-profile.html checklist (nullable manual overrides)
  "completePhoto", "completeAbout", "completeTags",
] as const;

const VISIBILITY_FIELDS = [
  "profileVisibility", "voteHistoryVisibility", "memberMessages",
] as const;
const VISIBILITY_VALUES = ["public", "members-only", "private"];

export const GET = handle(async (req: Request) => {
  const me = await requireUser(req);
  const settings = await prisma.userSettings.upsert({
    where: { userId: me.id }, create: { userId: me.id }, update: {},
  });
  return json({ settings });
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "settings-update", 240, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const data: Record<string, boolean | string | null> = {};
  for (const f of BOOL_FIELDS) {
    if (body[f] === null && f.startsWith("complete")) { data[f] = null; continue; }
    const v = bool(body[f]);
    if (v !== undefined) data[f] = v;
  }
  // security.html Account Recovery modal: recovery method + contacts.
  // Saved preferences only — email/SMS recovery delivery is not wired
  // until mail/messaging are connected (the modal copy says so).
  if (body.recoveryType !== undefined) {
    const v = body.recoveryType === null ? "" : String(body.recoveryType).trim();
    if (v && !(RECOVERY_TYPES as readonly string[]).includes(v))
      throw new ApiError(400, "Choose a recovery type: email, SMS or backup codes.");
    data.recoveryType = v || null;
  }
  if (body.recoveryEmail !== undefined) {
    const v = body.recoveryEmail === null ? "" : String(body.recoveryEmail).trim().toLowerCase();
    if (v && !EMAIL_RE.test(v))
      throw new ApiError(400, "Enter a valid recovery email address.");
    data.recoveryEmail = v || null;
  }
  if (body.recoveryPhone !== undefined) {
    const v = body.recoveryPhone === null ? "" : String(body.recoveryPhone).trim();
    if (v && !isValidPhone(v))
      throw new ApiError(400, "Enter a valid recovery phone number.");
    data.recoveryPhone = v || null;
  }
  for (const f of VISIBILITY_FIELDS) {
    if (body[f] === undefined) continue;
    const v = String(body[f]);
    if (!VISIBILITY_VALUES.includes(v)) throw new ApiError(400, `Invalid ${f}`);
    data[f] = v;
  }
  if (data.twoFactorEnabled === true) {
    throw new ApiError(400, "Two-factor authentication is enabled by enrolling an authenticator app on the Security page, not by this toggle.");
  }
  if (data.twoFactorEnabled === false && me.twoFactorEnabled && me.twoFactorSecret) {
    throw new ApiError(400, "Disable two-factor authentication on the Security page with your password and a current code.");
  }
  if (!Object.keys(data).length) throw new ApiError(400, "No recognised settings provided");
  // Keep the legacy summary booleans in step with the per-toggle fields and
  // the visibility radios so older readers stay correct.
  if (data.profileVisibility !== undefined && data.profilePublic === undefined)
    data.profilePublic = data.profileVisibility !== "private";
  if (data.profilePublic !== undefined && data.profileVisibility === undefined)
    data.profileVisibility = data.profilePublic ? "public" : "private";
  if (data.voteHistoryVisibility !== undefined && data.showVotingHistory === undefined)
    data.showVotingHistory = data.voteHistoryVisibility !== "private";
  if (data.showVotingHistory !== undefined && data.voteHistoryVisibility === undefined)
    data.voteHistoryVisibility = data.showVotingHistory ? "public" : "private";
  if (data.showBiography !== undefined && data.showExperience === undefined)
    data.showExperience = data.showBiography;
  const settings = await prisma.userSettings.upsert({
    where: { userId: me.id }, create: { userId: me.id, ...data }, update: data,
  });
  if (data.twoFactorEnabled !== undefined) {
    await prisma.user.update({ where: { id: me.id }, data: { twoFactorEnabled: data.twoFactorEnabled as boolean } });
  }
  return json({ settings });
});
