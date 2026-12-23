-- Security audit 2026-12-22: email ownership verification + ticket
-- reply tokens. Existing accounts are grandfathered as verified so
-- nobody loses access to their existing tickets on upgrade; new
-- registrations and email changes must verify before the address
-- can claim guest tickets submitted under that email.
ALTER TABLE `User` ADD COLUMN `emailVerifiedAt` DATETIME(3) NULL;
UPDATE `User` SET `emailVerifiedAt` = NOW() WHERE `emailVerifiedAt` IS NULL;
CREATE TABLE `EmailVerificationToken` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `userId` INTEGER NOT NULL,
  `tokenHash` VARCHAR(191) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `usedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `EmailVerificationToken_tokenHash_key`(`tokenHash`),
  INDEX `EmailVerificationToken_userId_idx`(`userId`),
  INDEX `EmailVerificationToken_expiresAt_idx`(`expiresAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `EmailVerificationToken` ADD CONSTRAINT `EmailVerificationToken_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SupportTicket` ADD COLUMN `replyTokenHash` VARCHAR(191) NULL;
