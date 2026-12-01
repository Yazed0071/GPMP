-- Additive and repeatable: existing assignments are retained and requests start closed.
CREATE TABLE IF NOT EXISTS supervisor_allocation (
  AllocationID TINYINT PRIMARY KEY,
  SemesterName VARCHAR(80) NOT NULL,
  RequestsOpen TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT chk_allocation_singleton CHECK (AllocationID = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO supervisor_allocation (AllocationID, SemesterName, RequestsOpen)
VALUES (1, 'Current semester', 0);

CREATE TABLE IF NOT EXISTS supervisor_request (
  RequestID INT AUTO_INCREMENT PRIMARY KEY,
  GroupID INT NOT NULL UNIQUE,
  SupervisorID INT NOT NULL,
  RequestedByUserID INT NULL,
  ReviewedByUserID INT NULL,
  SemesterName VARCHAR(80) NOT NULL,
  Status VARCHAR(20) NOT NULL DEFAULT 'Pending',
  RequestedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ReviewedAt DATETIME NULL,
  INDEX idx_supervisor_request_status (SupervisorID, Status),
  CONSTRAINT fk_supervisor_request_group FOREIGN KEY (GroupID) REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_supervisor_request_supervisor FOREIGN KEY (SupervisorID) REFERENCES supervisor(SupervisorID) ON DELETE CASCADE,
  CONSTRAINT fk_supervisor_request_author FOREIGN KEY (RequestedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT fk_supervisor_request_reviewer FOREIGN KEY (ReviewedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_supervisor_request_status CHECK (Status IN ('Pending', 'Approved', 'Rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
