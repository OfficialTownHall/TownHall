/** Voting window tests. Run: npm run test:voting */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanWindowMinutes, isVotingOpen, voteStatus, votingClosesAt } from "../lib/voting";

const voted = new Date("2026-12-13T12:00:00Z");
const at = (min: number) => new Date(voted.getTime() + min * 60000);

test("countdown starts when the member votes, not at opening", () => {
  const p = { status: "ACTIVE", approvedAt: voted };
  assert.equal(votingClosesAt(p, null), null);
  assert.equal(isVotingOpen(p, null, at(10000)), true);
  assert.equal(voteStatus(p, null, null, at(10000)), "INCOMPLETE");
  assert.equal(votingClosesAt(p, voted)?.toISOString(), "2026-12-13T13:00:00.000Z");
  assert.equal(isVotingOpen(p, voted, at(59)), true);
  assert.equal(isVotingOpen(p, voted, at(60)), false);
  assert.equal(voteStatus(p, "YES", voted, at(30)), "COMPLETE");
  assert.equal(voteStatus(p, "YES", voted, at(61)), "CLOSED");
});

test("per-petition duration overrides the default", () => {
  const p = { status: "APPROVED", votingWindowMinutes: 15 };
  assert.equal(isVotingOpen(p, voted, at(14)), true);
  assert.equal(isVotingOpen(p, voted, at(15)), false);
  const long = { status: "ACTIVE", votingWindowMinutes: 1440 };
  assert.equal(isVotingOpen(long, voted, at(120)), true);
});

test("pending/flagged/closed petitions are not open", () => {
  for (const status of ["PENDING", "FLAGGED", "CLOSED", "REJECTED"])
    assert.equal(isVotingOpen({ status }, null, at(1)), false);
  assert.equal(voteStatus({ status: "CLOSED" }, "YES", voted, at(1)), "CLOSED");
});

test("duration validation", () => {
  assert.equal(cleanWindowMinutes(60), 60);
  assert.equal(cleanWindowMinutes("120"), 120);
  assert.equal(cleanWindowMinutes(0), null);
  assert.equal(cleanWindowMinutes(-5), null);
  assert.equal(cleanWindowMinutes("x"), null);
  assert.equal(cleanWindowMinutes(99999999), null);
});
