-- Zoom integration: Server-to-Server OAuth config (singleton) + per-meeting
-- Zoom fields. clientSecretEncrypted holds AES-256-GCM ciphertext
-- (lib/zoom.ts); the plaintext secret is never stored or returned by an API.
-- zoomStartUrl is the host link (admin API only); manualZoomJoinUrl is the
-- admin-pasted fallback join link used when Zoom is not configured.

CREATE TABLE `ZoomConfig` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `accountId` VARCHAR(191) NULL,
    `clientId` VARCHAR(191) NULL,
    `clientSecretEncrypted` TEXT NULL,
    `hostUserId` VARCHAR(191) NULL,
    `defaultDuration` INTEGER NOT NULL DEFAULT 60,
    `defaultTimezone` VARCHAR(191) NOT NULL DEFAULT 'America/New_York',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Meeting` ADD COLUMN `zoomMeetingId` VARCHAR(191) NULL;
ALTER TABLE `Meeting` ADD COLUMN `zoomJoinUrl` TEXT NULL;
ALTER TABLE `Meeting` ADD COLUMN `zoomStartUrl` TEXT NULL;
ALTER TABLE `Meeting` ADD COLUMN `manualZoomJoinUrl` TEXT NULL;
