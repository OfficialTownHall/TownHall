-- All petitions start at 0 votes / INCOMPLETE with the option to
-- vote (Brian, 2026-12-13). Existing votes are cleared and every
-- petition is reopened Active. There is no global voting close:
-- each member's hour countdown starts when they cast their vote
-- (Vote.createdAt), so legacy close overrides are cleared.
--
-- NOTE: Prisma applies migrations in lexicographic name order, so on a
-- FRESH database this file runs before 7_petition_voting_window (which
-- adds approvedAt/votingClosesAt). The conditional below keeps a fresh
-- `prisma migrate deploy` working; on an existing database (7 already
-- applied) it performs the original update. On a fresh database
-- migration 7 then stamps approvedAt=NOW(3) on the ACTIVE petitions,
-- giving the same end state.
DELETE FROM `Vote`;
SET @th_has_approved := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'Petition'
    AND COLUMN_NAME = 'approvedAt'
);
SET @th_sql := IF(
  @th_has_approved > 0,
  'UPDATE `Petition` SET `status` = ''ACTIVE'', `approvedAt` = NOW(3), `votingClosesAt` = NULL',
  'UPDATE `Petition` SET `status` = ''ACTIVE'''
);
PREPARE th_stmt FROM @th_sql;
EXECUTE th_stmt;
DEALLOCATE PREPARE th_stmt;
