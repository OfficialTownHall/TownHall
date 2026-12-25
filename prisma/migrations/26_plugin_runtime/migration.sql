-- Declarative plugin runtime: records + settings for activated
-- premium plugins (plugin.json definition; no package code runs).
CREATE TABLE `PluginRecord` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `installedProductId` INTEGER NOT NULL,
    `data` JSON NOT NULL,
    `source` VARCHAR(191) NOT NULL DEFAULT 'admin',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `PluginRecord_installedProductId_createdAt_idx`(`installedProductId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `PluginSetting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `installedProductId` INTEGER NOT NULL,
    `values` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `PluginSetting_installedProductId_key`(`installedProductId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `PluginRecord` ADD CONSTRAINT `PluginRecord_installedProductId_fkey` FOREIGN KEY (`installedProductId`) REFERENCES `InstalledProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `PluginSetting` ADD CONSTRAINT `PluginSetting_installedProductId_fkey` FOREIGN KEY (`installedProductId`) REFERENCES `InstalledProduct`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
