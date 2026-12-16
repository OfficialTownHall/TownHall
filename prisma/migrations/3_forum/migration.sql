-- Forums page (forum.html): forum categories (two sections,
-- "announcements" | "services") and member threads. Display counts are
-- baseThreadCount/basePostCount (mockup counts for seeded categories)
-- plus the actual ForumThread rows.
CREATE TABLE `ForumCategory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `section` VARCHAR(191) NOT NULL DEFAULT 'announcements',
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `baseThreadCount` INTEGER NOT NULL DEFAULT 0,
    `basePostCount` INTEGER NOT NULL DEFAULT 0,
    `lastPostAuthorName` VARCHAR(191) NULL,
    `lastPostAt` DATETIME(3) NULL,
    `createdById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ForumCategory_slug_key`(`slug`),
    INDEX `ForumCategory_section_sortOrder_idx`(`section`, `sortOrder`),
    INDEX `ForumCategory_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ForumThread` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(191) NOT NULL,
    `body` TEXT NOT NULL,
    `categoryId` INTEGER NOT NULL,
    `authorId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ForumThread_categoryId_createdAt_idx`(`categoryId`, `createdAt`),
    INDEX `ForumThread_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ForumCategory` ADD CONSTRAINT `ForumCategory_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ForumThread` ADD CONSTRAINT `ForumThread_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `ForumCategory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumThread` ADD CONSTRAINT `ForumThread_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
