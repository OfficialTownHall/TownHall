-- Add Email Contact (Admin > Newsletter > View Email List,
-- 2026-12-19): admins can add a contact by hand with a name and
-- per-contact tags (comma-separated, merged with the global
-- Mailchimp tags on sync/export). Existing rows keep NULLs; the
-- footer signup is unchanged.
ALTER TABLE `NewsletterSubscriber` ADD COLUMN `name` VARCHAR(191) NULL;
ALTER TABLE `NewsletterSubscriber` ADD COLUMN `tags` TEXT NULL;
