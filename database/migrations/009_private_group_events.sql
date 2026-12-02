-- Keep events created by group members or their supervisor private from administrators.
SET @private_event_exists = EXISTS(
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'important_date' AND COLUMN_NAME = 'IsGroupPrivate'
);
SET @private_event_ddl = IF(@private_event_exists, 'SELECT 1',
  'ALTER TABLE important_date ADD COLUMN IsGroupPrivate TINYINT(1) NOT NULL DEFAULT 0 AFTER ReminderSent');
PREPARE private_event_stmt FROM @private_event_ddl;
EXECUTE private_event_stmt;
DEALLOCATE PREPARE private_event_stmt;

UPDATE important_date d
JOIN calendar c ON c.CalendarID = d.CalendarID
LEFT JOIN `user` u ON u.UserID = d.CreatedByUserID
SET d.IsGroupPrivate = 1
WHERE c.GroupID IS NOT NULL AND (u.UserID IS NULL OR u.Role IN ('Student', 'Supervisor')) AND d.IsGroupPrivate = 0;
