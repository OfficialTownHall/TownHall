-- Complete Profile step 11 (Add Portfolio Link): portfolio URL,
-- hidden on the profile until entered there.
ALTER TABLE `User` ADD COLUMN `portfolioUrl` VARCHAR(191) NULL;
