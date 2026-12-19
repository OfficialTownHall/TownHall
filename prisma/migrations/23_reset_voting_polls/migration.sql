-- Brian 2026-12-19: reset all voting polls to 0.
-- Deletes every petition vote (counts derive from Vote rows, so all
-- polls read 0 / INCOMPLETE) and reactivates petitions so members
-- can vote again with a fresh change window.
DELETE FROM `Vote`;
UPDATE `Petition` SET `status` = 'ACTIVE', `approvedAt` = NOW(), `votingClosesAt` = NULL;
