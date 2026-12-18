-- NOTE (2026-12-18): JSON_SET(`value`, ...) without CAST AS JSON:
-- CAST AS JSON is MySQL-8-only syntax and MariaDB rejects it, which
-- broke fresh installs on MariaDB hosts. JSON_SET accepts the TEXT
-- value on both MySQL 8 and MariaDB.
-- Default logos become the promotional townhall.software logos
-- (/images/app-logo.svg + /images/app-logo-footer.svg, shipped in
-- public/) in both themes; the admin panel logo is permanently
-- that logo. Existing installs: rewrite the style_settings row
-- only where a logo is unset/null or still holds a pre-promo
-- default path. Styles-uploaded logos (/uploads/logo/...) are
-- custom uploads and are never clobbered.

-- No style_settings row yet: insert the promo defaults.
INSERT INTO `SiteSetting` (`key`, `value`, `updatedAt`)
SELECT 'style_settings',
       '{"preset":"townhall-blue","primary":"#2e7cc0","accent":"#f59e0b","logoUrl":"/images/app-logo.svg","footerLogoUrl":"/images/app-logo-footer.svg","font":"poppins"}',
       NOW()
WHERE NOT EXISTS (SELECT 1 FROM `SiteSetting` WHERE `key` = 'style_settings');

-- Existing row: primary logo unset/null/old-default -> promo logo.
UPDATE `SiteSetting`
SET `value` = JSON_SET(`value`, '$.logoUrl', '/images/app-logo.svg'),
    `updatedAt` = NOW()
WHERE `key` = 'style_settings'
  AND JSON_VALID(`value`)
  AND (
    JSON_EXTRACT(`value`, '$.logoUrl') IS NULL
    OR JSON_UNQUOTE(JSON_EXTRACT(`value`, '$.logoUrl')) IN (
      '', 'null',
      '/images/logo-header.jpg', 'images/logo-header.jpg',
      '/images/uploaded/logo.svg', 'images/uploaded/logo.svg',
      '/images/civil/logo3.svg', 'images/civil/logo3.svg',
      '/uploads/logo/temp-logo.svg'
    )
  );

-- Existing row: footer logo unset/null/old-default -> promo footer logo.
UPDATE `SiteSetting`
SET `value` = JSON_SET(`value`, '$.footerLogoUrl', '/images/app-logo-footer.svg'),
    `updatedAt` = NOW()
WHERE `key` = 'style_settings'
  AND JSON_VALID(`value`)
  AND (
    JSON_EXTRACT(`value`, '$.footerLogoUrl') IS NULL
    OR JSON_UNQUOTE(JSON_EXTRACT(`value`, '$.footerLogoUrl')) IN (
      '', 'null',
      '/images/logo-footer.jpg', 'images/logo-footer.jpg',
      '/images/uploaded/Header-Footer/logo-footer.svg',
      'images/uploaded/Header-Footer/logo-footer.svg',
      '/images/civil/logo-footer.svg', 'images/civil/logo-footer.svg'
    )
  );
