/**
 * Per-member voting countdown (Brian, 2026-12-13).
 *
 * Every petition starts at 0 votes with status INCOMPLETE and stays
 * open to vote. The hour countdown starts per user once they vote:
 * within the configured window (default one hour) from their own
 * first vote they may change it; after that their vote is CLOSED
 * and locked. Members who have not voted can still cast a first
 * vote at any time — there is no global close from petition opening.
 * The first-vote moment is Vote.createdAt (changing sides updates
 * choice/updatedAt only, so the countdown never restarts).
 */
export const DEFAULT_VOTING_WINDOW_MINUTES = 60;
export const VOTING_WINDOW_MS = DEFAULT_VOTING_WINDOW_MINUTES * 60 * 1000;
/** SiteSetting key for the admin-configured default duration. */
export const VOTING_WINDOW_SETTING = "voting_window_minutes";

/** Clamp an admin-entered duration to 1 minute .. 365 days. */
export function cleanWindowMinutes(value: unknown): number | null {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1 || n > 365 * 24 * 60) return null;
  return n;
}

type PetitionTiming = {
  status?: string | null;
  approvedAt?: Date | string | null;
  createdAt?: Date | string | null;
  votingWindowMinutes?: number | null;
  votingClosesAt?: Date | string | null;
  deadline?: Date | string | null;
};

function toDate(raw?: Date | string | null): Date | null {
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

/** When this member's personal countdown ends; null until they vote. */
export function userVotingClosesAt(
  p: PetitionTiming,
  myVoteAt?: Date | string | null,
): Date | null {
  const votedAt = toDate(myVoteAt);
  if (!votedAt) return null;
  const minutes = cleanWindowMinutes(p.votingWindowMinutes) ?? DEFAULT_VOTING_WINDOW_MINUTES;
  return new Date(votedAt.getTime() + minutes * 60 * 1000);
}

/** Back-compat alias: the close time is per member, from their vote. */
export function votingClosesAt(
  p: PetitionTiming,
  myVoteAt?: Date | string | null,
): Date | null {
  return userVotingClosesAt(p, myVoteAt);
}

/**
 * True when this member may vote: petition open, and either they
 * have not voted yet (countdown not started) or they are still
 * inside their personal window to change their vote.
 */
export function isVotingOpen(
  p: PetitionTiming,
  myVoteAt?: Date | string | null,
  now = new Date(),
): boolean {
  if (p.status !== "ACTIVE" && p.status !== "APPROVED") return false;
  // An admin-set close override or petition deadline closes voting for
  // everyone, including members who have not voted yet.
  const hardClose = toDate(p.votingClosesAt) ?? toDate(p.deadline);
  if (hardClose && now.getTime() >= hardClose.getTime()) return false;
  const closes = userVotingClosesAt(p, myVoteAt);
  return closes === null || now.getTime() < closes.getTime();
}

/** Display status for this member: INCOMPLETE until they vote,
 *  COMPLETE inside their countdown, CLOSED once it ends. */
export function voteStatus(
  p: PetitionTiming,
  myVote?: string | null,
  myVoteAt?: Date | string | null,
  now = new Date(),
): string {
  if (p.status === "CLOSED") return "CLOSED";
  if (!myVote) return "INCOMPLETE";
  return isVotingOpen(p, myVoteAt, now) ? "COMPLETE" : "CLOSED";
}
