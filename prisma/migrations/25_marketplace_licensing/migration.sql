-- Premium Marketplace template/plugin licensing (2026-12-25):
-- package ZIP uploaded in the TownHall admin, API key copied from
-- marketplace.townhall.software and pasted here, then Activate.
-- Only sha256(API key) + last 4 characters are stored.
CREATE TABLE `InstalledProduct` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(191) NOT NULL,
  `kind` ENUM('TEMPLATE', 'PLUGIN') NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `version` VARCHAR(191) NOT NULL,
  `description` TEXT NULL,
  `author` VARCHAR(191) NULL,
  `status` ENUM('INSTALLED', 'ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'INSTALLED',
  `packageFile` VARCHAR(191) NOT NULL,
  `packageSha256` VARCHAR(191) NOT NULL,
  `packageSize` INTEGER NOT NULL,
  `entryCount` INTEGER NOT NULL DEFAULT 0,
  `manifest` JSON NULL,
  `apiKeyHash` VARCHAR(191) NULL,
  `apiKeyLast4` VARCHAR(191) NULL,
  `verificationSource` VARCHAR(191) NULL,
  `verifiedAt` DATETIME(3) NULL,
  `activatedAt` DATETIME(3) NULL,
  `deactivatedAt` DATETIME(3) NULL,
  `lastVerificationAt` DATETIME(3) NULL,
  `lastVerificationError` TEXT NULL,
  `installedById` INTEGER NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `InstalledProduct_apiKeyHash_key`(`apiKeyHash`),
  UNIQUE INDEX `InstalledProduct_kind_slug_key`(`kind`, `slug`),
  INDEX `InstalledProduct_kind_status_idx`(`kind`, `status`),
  INDEX `InstalledProduct_installedById_idx`(`installedById`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `InstalledProduct` ADD CONSTRAINT `InstalledProduct_installedById_fkey` FOREIGN KEY (`installedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
