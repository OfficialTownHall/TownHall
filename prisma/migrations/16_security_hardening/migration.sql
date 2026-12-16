-- Security hardening round (2026-12-16):
-- real TOTP enrollment secret (encrypted at rest, see lib/totp.ts) and
-- email addresses hidden on public profiles by default.
ALTER TABLE `User` ADD COLUMN `twoFactorSecret` TEXT NULL;
ALTER TABLE `UserSettings` ALTER COLUMN `showEmail` SET DEFAULT false;
