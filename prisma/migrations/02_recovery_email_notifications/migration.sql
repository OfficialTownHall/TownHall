-- security.html Account Recovery modal: "Recovery Email Notifications"
-- toggle gets its own persisted field instead of sharing loginAlerts
-- with the Login Notifications toggle.
ALTER TABLE `UserSettings`
  ADD COLUMN `recoveryEmailNotifications` BOOLEAN NOT NULL DEFAULT true;
