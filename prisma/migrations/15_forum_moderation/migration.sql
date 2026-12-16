-- Forum moderation (admin Forums page): pin / lock / hide threads.
ALTER TABLE `ForumThread` ADD COLUMN `pinned` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `ForumThread` ADD COLUMN `locked` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `ForumThread` ADD COLUMN `hidden` BOOLEAN NOT NULL DEFAULT false;
