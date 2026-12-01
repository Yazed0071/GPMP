-- Adds durable delivery tracking for notification emails in an existing GPMP database.
CREATE TABLE IF NOT EXISTS notification_email_delivery (
  EmailDeliveryID BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  NotificationID  INT NULL UNIQUE,
  UserID          INT NOT NULL,
  Recipient       VARCHAR(150) NOT NULL,
  Subject         VARCHAR(220) NOT NULL,
  TextBody        TEXT NOT NULL,
  HtmlBody        TEXT NOT NULL,
  Status          ENUM('pending', 'sending', 'sent', 'failed', 'preview') NOT NULL DEFAULT 'pending',
  AttemptCount    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  LastError       VARCHAR(1000) NULL,
  MessageID       VARCHAR(255) NULL,
  CreatedAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  NextAttemptAt   DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
  LastAttemptAt   DATETIME NULL,
  CompletedAt     DATETIME NULL,
  ClaimToken      CHAR(36) NULL UNIQUE,
  ClaimExpiresAt  DATETIME NULL,
  INDEX idx_email_delivery_due (Status, NextAttemptAt, EmailDeliveryID),
  INDEX idx_email_delivery_expired (Status, ClaimExpiresAt),
  CONSTRAINT fk_email_delivery_notification FOREIGN KEY (NotificationID)
    REFERENCES notification(NotificationID) ON DELETE SET NULL,
  CONSTRAINT fk_email_delivery_user FOREIGN KEY (UserID)
    REFERENCES `user`(UserID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
