-- Support ticket system (Admin > SUPPORT > Create Ticket / List
-- Tickets / Ticket System Settings, 2026-12-19). Tickets are created
-- from the admin panel and from the request/message forms on the
-- public site (support form, Report Abuse, account-deactivation /
-- deletion requests). Ticket settings (admin notification email,
-- departments, auto-reply + email templates, reference prefix,
-- defaults, SLA targets) live in SiteSetting
-- "ticket_system_settings" and are seeded with defaults by the app /
-- installer; no row is required for the defaults to apply.
CREATE TABLE `SupportTicket` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reference` VARCHAR(191) NOT NULL,
    `subject` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'WAITING_ON_REQUESTER', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `priority` ENUM('LOW', 'NORMAL', 'HIGH', 'URGENT') NOT NULL DEFAULT 'NORMAL',
    `department` VARCHAR(191) NOT NULL DEFAULT 'General Support',
    `category` VARCHAR(191) NOT NULL DEFAULT 'General Question',
    `source` VARCHAR(191) NOT NULL DEFAULT 'support-page',
    `requesterName` VARCHAR(191) NOT NULL,
    `requesterEmail` VARCHAR(191) NOT NULL,
    `requesterPhone` VARCHAR(191) NULL,
    `requesterUserId` INTEGER NULL,
    `assigneeId` INTEGER NULL,
    `createdById` INTEGER NULL,
    `formData` JSON NULL,
    `pageUrl` TEXT NULL,
    `ipAddress` VARCHAR(191) NULL,
    `firstResponseAt` DATETIME(3) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `closedAt` DATETIME(3) NULL,
    `lastReplyAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SupportTicket_reference_key`(`reference`),
    INDEX `SupportTicket_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `SupportTicket_priority_idx`(`priority`),
    INDEX `SupportTicket_department_idx`(`department`),
    INDEX `SupportTicket_assigneeId_idx`(`assigneeId`),
    INDEX `SupportTicket_requesterEmail_idx`(`requesterEmail`),
    INDEX `SupportTicket_source_idx`(`source`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `TicketMessage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ticketId` INTEGER NOT NULL,
    `authorId` INTEGER NULL,
    `authorName` VARCHAR(191) NOT NULL,
    `authorEmail` VARCHAR(191) NULL,
    `kind` ENUM('REQUESTER_MESSAGE', 'PUBLIC_REPLY', 'INTERNAL_NOTE', 'SYSTEM') NOT NULL DEFAULT 'PUBLIC_REPLY',
    `body` TEXT NOT NULL,
    `emailedToRequester` BOOLEAN NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TicketMessage_ticketId_createdAt_idx`(`ticketId`, `createdAt`),
    INDEX `TicketMessage_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SupportTicket` ADD CONSTRAINT `SupportTicket_requesterUserId_fkey` FOREIGN KEY (`requesterUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SupportTicket` ADD CONSTRAINT `SupportTicket_assigneeId_fkey` FOREIGN KEY (`assigneeId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SupportTicket` ADD CONSTRAINT `SupportTicket_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `TicketMessage` ADD CONSTRAINT `TicketMessage_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `SupportTicket`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `TicketMessage` ADD CONSTRAINT `TicketMessage_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- New role-permission matrix row: who may work tickets in the admin
-- panel (Admin > Roles & Permissions > "Manage tickets"). Existing
-- databases get the same defaults the seed creates; INSERT IGNORE
-- keeps any row an admin has already customised.
INSERT IGNORE INTO `RolePermission` (`role`, `permission`, `allowed`) VALUES
    ('ADMIN', 'manage_tickets', true),
    ('BOARD', 'manage_tickets', true),
    ('MODERATOR', 'manage_tickets', true),
    ('MEMBER', 'manage_tickets', false);
