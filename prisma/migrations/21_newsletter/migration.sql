-- Newsletter (Admin > NEWSLETTER > View Email List / Newsletter
-- Settings, 2026-12-19). Emails entered in the footer newsletter
-- form are stored here; each new signup also opens a support ticket
-- (source "newsletter") and emails the subscriber the reply from
-- Newsletter Settings plus the admin notification from Ticket System
-- Settings. Newsletter settings (reply subject/body, toggles) live
-- in SiteSetting "newsletter_settings" and are seeded with defaults
-- by the app / installer; no row is required for defaults to apply.
-- Only sha256(unsubscribe token) is stored.
CREATE TABLE `NewsletterSubscriber` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `email` VARCHAR(191) NOT NULL,
    `status` ENUM('SUBSCRIBED', 'UNSUBSCRIBED') NOT NULL DEFAULT 'SUBSCRIBED',
    `source` VARCHAR(191) NOT NULL DEFAULT 'footer',
    `pageUrl` TEXT NULL,
    `ipAddress` VARCHAR(191) NULL,
    `userId` INTEGER NULL,
    `ticketId` INTEGER NULL,
    `unsubscribeTokenHash` VARCHAR(191) NULL,
    `mailchimpStatus` VARCHAR(191) NULL,
    `mailchimpSyncedAt` DATETIME(3) NULL,
    `mailchimpError` TEXT NULL,
    `subscribedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `unsubscribedAt` DATETIME(3) NULL,
    `lastSignupAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `NewsletterSubscriber_email_key`(`email`),
    UNIQUE INDEX `NewsletterSubscriber_unsubscribeTokenHash_key`(`unsubscribeTokenHash`),
    INDEX `NewsletterSubscriber_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `NewsletterSubscriber_userId_idx`(`userId`),
    INDEX `NewsletterSubscriber_ticketId_idx`(`ticketId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `NewsletterSubscriber` ADD CONSTRAINT `NewsletterSubscriber_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `NewsletterSubscriber` ADD CONSTRAINT `NewsletterSubscriber_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `SupportTicket`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- New role-permission matrix row: who may view/export the newsletter
-- email list and edit Newsletter Settings (Admin > Roles &
-- Permissions > "Manage newsletter"). The list is email addresses
-- (personal data), so Moderators do not get it by default.
-- INSERT IGNORE keeps any row an admin has already customised.
INSERT IGNORE INTO `RolePermission` (`role`, `permission`, `allowed`) VALUES
    ('ADMIN', 'manage_newsletter', true),
    ('BOARD', 'manage_newsletter', true),
    ('MODERATOR', 'manage_newsletter', false),
    ('MEMBER', 'manage_newsletter', false);

-- Mailchimp integration (Admin > Newsletter > Newsletter Settings):
-- singleton config, API key AES-256-GCM encrypted at rest, never
-- returned by any API (masked status only).
CREATE TABLE `MailchimpConfig` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `apiKeyEncrypted` TEXT NULL,
    `audienceId` VARCHAR(191) NULL,
    `serverPrefix` VARCHAR(191) NULL,
    `doubleOptIn` BOOLEAN NOT NULL DEFAULT false,
    `tags` TEXT NULL,
    `lastTestAt` DATETIME(3) NULL,
    `lastTestStatus` VARCHAR(191) NULL,
    `lastTestError` TEXT NULL,
    `lastSyncAt` DATETIME(3) NULL,
    `lastSyncStatus` VARCHAR(191) NULL,
    `lastSyncError` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
