import { prisma } from "@/lib/prisma";
import { handle, json, readBody, ApiError } from "@/lib/api";
import { requireAdmin, audit, siteSetting } from "@/lib/auth";
import {
  cleanWindowMinutes,
  DEFAULT_VOTING_WINDOW_MINUTES,
  VOTING_WINDOW_SETTING,
} from "@/lib/voting";

/**
 * Admin default voting duration (Petitions & Voting > Voting close
 * time). Applies to petitions opened after it is changed; each
 * petition keeps its own votingWindowMinutes / explicit close time,
 * editable per petition. Default: 60 minutes.
 */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "approve_petitions");
  const minutes =
    cleanWindowMinutes(await siteSetting(VOTING_WINDOW_SETTING)) ??
    DEFAULT_VOTING_WINDOW_MINUTES;
  return json({ votingWindowMinutes: minutes, defaultMinutes: DEFAULT_VOTING_WINDOW_MINUTES });
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "approve_petitions");
  const body = await readBody(req);
  const minutes = cleanWindowMinutes(body.votingWindowMinutes ?? body.minutes);
  if (minutes === null)
    throw new ApiError(400, "Voting duration must be between 1 minute and 365 days");
  await prisma.siteSetting.upsert({
    where: { key: VOTING_WINDOW_SETTING },
    create: { key: VOTING_WINDOW_SETTING, value: String(minutes) },
    update: { value: String(minutes) },
  });
  await audit(me.id, "admin.petition.voting_window", "settings", { minutes }, req);
  return json({ votingWindowMinutes: minutes });
});
