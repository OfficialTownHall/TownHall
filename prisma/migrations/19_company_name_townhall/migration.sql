-- NOTE (2026-12-18): JSON_SET(`value`, ...) without CAST AS JSON:
-- CAST AS JSON is MySQL-8-only syntax and MariaDB rejects it, which
-- broke fresh installs on MariaDB hosts. JSON_SET accepts the TEXT
-- value on both MySQL 8 and MariaDB.
-- Original/default theme company name becomes TownHall (was
-- WebHosting.coop). Existing installs: rewrite the stored
-- header_footer_layout companyName and tagline only where they still
-- hold the old defaults; custom company names are never clobbered.
UPDATE `SiteSetting`
SET `value` = JSON_SET(`value`, '$.companyName', 'TownHall'),
    `updatedAt` = NOW()
WHERE `key` = 'header_footer_layout'
  AND JSON_VALID(`value`)
  AND JSON_UNQUOTE(JSON_EXTRACT(`value`, '$.companyName')) = 'WebHosting.coop';

UPDATE `SiteSetting`
SET `value` = 'Your Voice, Your Vote — Shape TownHall Together.',
    `updatedAt` = NOW()
WHERE `key` = 'tagline'
  AND `value` = 'Your Voice, Your Vote — Shape WebHosting.coop Through Townhall.';
