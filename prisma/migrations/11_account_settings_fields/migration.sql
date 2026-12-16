-- Account settings made functional (2026-12-13): the username, phone,
-- country, language and GitHub URL fields on account-settings.html and
-- the recovery type/email/phone fields in the security.html Account
-- Recovery modal now persist. Username is unique (MySQL's
-- utf8mb4_unicode_ci collation makes the check case-insensitive) and
-- can be used to sign in instead of the email address. Backup
-- recovery codes are stored only as sha256 hashes in RecoveryCode;
-- regenerating deletes the previous set. Email/SMS recovery delivery
-- and TOTP sign-in verification are still not wired — these columns
-- record the member's saved preferences/contacts.
ALTER TABLE `User`
  ADD COLUMN `username` VARCHAR(191) NULL,
  ADD COLUMN `phone` VARCHAR(191) NULL,
  ADD COLUMN `country` VARCHAR(191) NULL,
  ADD COLUMN `language` VARCHAR(191) NULL,
  ADD COLUMN `githubUrl` VARCHAR(191) NULL;
CREATE UNIQUE INDEX `User_username_key` ON `User`(`username`);

ALTER TABLE `UserSettings`
  ADD COLUMN `recoveryType` VARCHAR(191) NULL,
  ADD COLUMN `recoveryEmail` VARCHAR(191) NULL,
  ADD COLUMN `recoveryPhone` VARCHAR(191) NULL;

CREATE TABLE `RecoveryCode` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `codeHash` VARCHAR(191) NOT NULL,
    `usedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `RecoveryCode_codeHash_key`(`codeHash`),
    INDEX `RecoveryCode_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `RecoveryCode` ADD CONSTRAINT `RecoveryCode_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
