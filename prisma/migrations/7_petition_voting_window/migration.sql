-- One-hour voting window (Brian, 2026-12-13): approvedAt records when
-- voting opened. Existing open petitions get a fresh one-hour window
-- from the upgrade so they do not all close instantly.
ALTER TABLE `Petition` ADD COLUMN `approvedAt` DATETIME(3) NULL;
UPDATE `Petition` SET `approvedAt` = NOW(3) WHERE `status` IN ('ACTIVE', 'APPROVED');
ALTER TABLE `Petition` ADD COLUMN `votingWindowMinutes` INTEGER NOT NULL DEFAULT 60;
ALTER TABLE `Petition` ADD COLUMN `votingClosesAt` DATETIME(3) NULL;
