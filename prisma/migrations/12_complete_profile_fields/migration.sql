-- Complete Profile 10-step checklist (member-profile.html):
-- Select Profile URL, Upload Cover Photo, Upload About Video,
-- Write Experience Paragraph, Add Subject Matter Expert Tags,
-- Add Photos For Photo Gallery. Username/photo/about/occupation
-- reuse username/avatar/bio/title.
ALTER TABLE `User`
  ADD COLUMN `profileUrl` VARCHAR(191) NULL,
  ADD COLUMN `coverPhoto` VARCHAR(191) NULL,
  ADD COLUMN `aboutVideo` VARCHAR(191) NULL,
  ADD COLUMN `experienceParagraph` TEXT NULL,
  ADD COLUMN `expertTags` TEXT NULL,
  ADD COLUMN `galleryPhotos` JSON NULL;
CREATE UNIQUE INDEX `User_profileUrl_key` ON `User`(`profileUrl`);
