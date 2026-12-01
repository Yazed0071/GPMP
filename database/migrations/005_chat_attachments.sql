-- Add attachments to existing chat messages without changing chat history.
CREATE TABLE IF NOT EXISTS chat_attachment (
  AttachmentID INT AUTO_INCREMENT PRIMARY KEY,
  ChatID INT NOT NULL,
  FileName VARCHAR(255) NOT NULL,
  FilePath VARCHAR(500) NOT NULL,
  FileSize INT UNSIGNED NOT NULL,
  MimeType VARCHAR(100) NOT NULL,
  INDEX idx_chat_attachment_message (ChatID),
  CONSTRAINT fk_chat_attachment_message FOREIGN KEY (ChatID) REFERENCES chat_message(ChatID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @chat_edited_at_ddl = IF(
  EXISTS(SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chat_message' AND COLUMN_NAME = 'EditedAt'),
  'SELECT 1',
  'ALTER TABLE chat_message ADD COLUMN EditedAt DATETIME(3) NULL'
);
PREPARE chat_edited_at_stmt FROM @chat_edited_at_ddl;
EXECUTE chat_edited_at_stmt;
DEALLOCATE PREPARE chat_edited_at_stmt;
