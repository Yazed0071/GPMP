-- Block legacy automatic notification emails, including code still awaiting restart.
-- Password resets and explicitly requested calendar emails use their own direct mail paths.
DROP TRIGGER IF EXISTS suppress_notification_emails;
CREATE TRIGGER suppress_notification_emails BEFORE INSERT ON notification_email_delivery
FOR EACH ROW SET NEW.Status='preview', NEW.NextAttemptAt=NULL,
  NEW.LastError='Automatic notification emails disabled by administrator';
UPDATE notification_email_delivery SET Status='preview', NextAttemptAt=NULL,
  ClaimToken=NULL, ClaimExpiresAt=NULL, LastError='Automatic notification emails disabled by administrator'
WHERE Status IN ('pending','sending');
