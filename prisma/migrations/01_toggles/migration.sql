-- Per-toggle user preferences: every switch on notifications.html,
-- privacy-settings.html, account-deactivation.html and the member-profile
-- checklist gets its own persisted field.
ALTER TABLE `User` ADD COLUMN `website` VARCHAR(191) NULL;
ALTER TABLE `UserSettings`
  ADD COLUMN `notifyNewPetitions` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyPetitionComments` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyCommentReplies` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyNewVotes` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `notifyVotingDeadlines` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `notifyBoardDecisions` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyMeetingAnnouncements` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyRoadmapChanges` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyProjectUpdates` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `notifyMemberMentions` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `showRealName` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `showEmail` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `showLocation` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `showWebsite` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `showBiography` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `showOnlineStatus` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `allowProfileComments` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `profileVisibility` VARCHAR(191) NOT NULL DEFAULT 'public',
  ADD COLUMN `voteHistoryVisibility` VARCHAR(191) NOT NULL DEFAULT 'public',
  ADD COLUMN `memberMessages` VARCHAR(191) NOT NULL DEFAULT 'public',
  ADD COLUMN `retainContributions` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `completePhoto` BOOLEAN NULL,
  ADD COLUMN `completeAbout` BOOLEAN NULL,
  ADD COLUMN `completeTags` BOOLEAN NULL;
