-- Forum thread page (forum-thread.html): comments/replies on a thread
-- (nested via parentId), per-member 1-5 star ratings, per-member
-- "Helpful" votes, and Report Abuse submissions for the admin
-- moderation queue. ForumThread.baseHelpfulCount is the helpful count
-- drawn in the mockup; display = base + ForumHelpfulVote rows.
ALTER TABLE `ForumThread` ADD COLUMN `baseHelpfulCount` INTEGER NOT NULL DEFAULT 0;

CREATE TABLE `ForumReply` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `body` TEXT NOT NULL,
    `status` ENUM('APPROVED', 'PENDING', 'FLAGGED', 'REJECTED') NOT NULL DEFAULT 'APPROVED',
    `threadId` INTEGER NOT NULL,
    `authorId` INTEGER NULL,
    `authorName` VARCHAR(191) NULL,
    `parentId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ForumReply_threadId_createdAt_idx`(`threadId`, `createdAt`),
    INDEX `ForumReply_parentId_idx`(`parentId`),
    INDEX `ForumReply_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ForumThreadRating` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `threadId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `value` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ForumThreadRating_threadId_userId_key`(`threadId`, `userId`),
    INDEX `ForumThreadRating_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ForumHelpfulVote` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `threadId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ForumHelpfulVote_threadId_userId_key`(`threadId`, `userId`),
    INDEX `ForumHelpfulVote_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ForumReport` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reporterId` INTEGER NOT NULL,
    `threadId` INTEGER NULL,
    `replyId` INTEGER NULL,
    `reason` TEXT NOT NULL,
    `status` ENUM('OPEN', 'REVIEWED', 'DISMISSED') NOT NULL DEFAULT 'OPEN',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ForumReport_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `ForumReport_threadId_idx`(`threadId`),
    INDEX `ForumReport_replyId_idx`(`replyId`),
    INDEX `ForumReport_reporterId_idx`(`reporterId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ForumReply` ADD CONSTRAINT `ForumReply_threadId_fkey` FOREIGN KEY (`threadId`) REFERENCES `ForumThread`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumReply` ADD CONSTRAINT `ForumReply_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ForumReply` ADD CONSTRAINT `ForumReply_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `ForumReply`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumThreadRating` ADD CONSTRAINT `ForumThreadRating_threadId_fkey` FOREIGN KEY (`threadId`) REFERENCES `ForumThread`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumThreadRating` ADD CONSTRAINT `ForumThreadRating_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumHelpfulVote` ADD CONSTRAINT `ForumHelpfulVote_threadId_fkey` FOREIGN KEY (`threadId`) REFERENCES `ForumThread`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumHelpfulVote` ADD CONSTRAINT `ForumHelpfulVote_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumReport` ADD CONSTRAINT `ForumReport_reporterId_fkey` FOREIGN KEY (`reporterId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumReport` ADD CONSTRAINT `ForumReport_threadId_fkey` FOREIGN KEY (`threadId`) REFERENCES `ForumThread`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ForumReport` ADD CONSTRAINT `ForumReport_replyId_fkey` FOREIGN KEY (`replyId`) REFERENCES `ForumReply`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
