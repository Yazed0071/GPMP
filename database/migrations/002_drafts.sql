-- Adds private drafts to an existing GPMP database without changing published records.

CREATE TABLE IF NOT EXISTS draft (
  DraftID    INT AUTO_INCREMENT PRIMARY KEY,
  OwnerID    INT NOT NULL,
  Kind       VARCHAR(20) NOT NULL,
  ContextID  INT NOT NULL,
  GroupID    INT NULL,
  TaskID     INT NULL,
  Data       JSON NOT NULL,
  Version    INT NOT NULL DEFAULT 1,
  CreatedAt  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UpdatedAt  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT uq_draft_owner_context UNIQUE (OwnerID, Kind, ContextID),
  CONSTRAINT fk_draft_owner FOREIGN KEY (OwnerID) REFERENCES `user`(UserID) ON DELETE CASCADE,
  CONSTRAINT fk_draft_group FOREIGN KEY (GroupID) REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_draft_task FOREIGN KEY (TaskID) REFERENCES task(TaskID) ON DELETE CASCADE,
  CONSTRAINT chk_draft_version CHECK (Version > 0),
  CONSTRAINT chk_draft_context CHECK (
    (Kind = 'task' AND GroupID IS NOT NULL AND GroupID = ContextID AND TaskID IS NULL) OR
    (Kind = 'submission' AND TaskID IS NOT NULL AND TaskID = ContextID AND GroupID IS NULL) OR
    (Kind = 'announcement' AND ContextID = 0 AND GroupID IS NULL AND TaskID IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS draft_file (
  DraftFileID INT AUTO_INCREMENT PRIMARY KEY,
  DraftID     INT NOT NULL,
  FileName    VARCHAR(255) NOT NULL,
  FilePath    VARCHAR(500) NOT NULL,
  FileSize    INT NOT NULL,
  MimeType    VARCHAR(100) NULL,
  CONSTRAINT fk_draft_file_draft FOREIGN KEY (DraftID) REFERENCES draft(DraftID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
