-- Deleting a petition must remove the whole entry: votes/comments
-- already cascade; roadmap items that referenced it are unlinked
-- (the roadmap item itself is a separate entry and stays).
ALTER TABLE `RoadmapItem` DROP FOREIGN KEY `RoadmapItem_petitionId_fkey`;
ALTER TABLE `RoadmapItem` ADD CONSTRAINT `RoadmapItem_petitionId_fkey`
  FOREIGN KEY (`petitionId`) REFERENCES `Petition`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
