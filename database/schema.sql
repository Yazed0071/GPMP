-- GPMP schema for MySQL and MariaDB.
-- Running this file drops and recreates all GPMP tables.

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS app_owner, chat_attachment, supervisor_request, supervisor_allocation, draft_file, draft, notification_email_delivery, poster, resource, notification, announcement, chat_message,
  attendance, important_date, calendar, feedback, `file`, submission, task,
  proposal_examiner_review, proposal, graduation_project, student, group_examiner, project_group, examiner, supervisor,
  admin, `user`;
SET FOREIGN_KEY_CHECKS = 1;

-- Users and roles

CREATE TABLE `user` (
  UserID              INT AUTO_INCREMENT PRIMARY KEY,
  Name                VARCHAR(100) NOT NULL,
  Email               VARCHAR(150) NOT NULL UNIQUE,
  Password            VARCHAR(255) NOT NULL,              -- bcrypt hash
  Role                VARCHAR(50)  NOT NULL,
  IsActive            TINYINT(1)   NOT NULL DEFAULT 1,
  FailedLoginAttempts INT          NOT NULL DEFAULT 0,
  LockedUntil         DATETIME     NULL,
  ResetTokenHash      VARCHAR(255) NULL,
  ResetTokenExpires   DATETIME     NULL,
  TokenVersion        INT          NOT NULL DEFAULT 0,    -- Incremented on password changes to invalidate old tokens
  CreatedAt           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_user_role CHECK (Role IN ('Student', 'Supervisor', 'Examiner', 'Administrator'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin (
  AdminID         INT AUTO_INCREMENT PRIMARY KEY,
  UserID          INT NOT NULL UNIQUE,
  AdminDepartment VARCHAR(100) NULL,
  CONSTRAINT fk_admin_user FOREIGN KEY (UserID) REFERENCES `user`(UserID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE supervisor (
  SupervisorID         INT AUTO_INCREMENT PRIMARY KEY,
  UserID               INT NOT NULL UNIQUE,
  SupervisorDepartment VARCHAR(100) NULL,
  NumberOfGroups       INT NOT NULL DEFAULT 3,   -- Maximum groups this supervisor can take
  IsAvailable          TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_supervisor_user FOREIGN KEY (UserID) REFERENCES `user`(UserID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE examiner (
  ExaminerID         INT AUTO_INCREMENT PRIMARY KEY,
  UserID             INT NOT NULL UNIQUE,
  ExaminerDepartment VARCHAR(100) NULL,
  CONSTRAINT fk_examiner_user FOREIGN KEY (UserID) REFERENCES `user`(UserID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Groups and projects

CREATE TABLE project_group (
  GroupID          INT AUTO_INCREMENT PRIMARY KEY,
  GroupName        VARCHAR(100) NOT NULL UNIQUE,
  ProjectStage     ENUM('GP1','GP2') NULL DEFAULT NULL,
  SupervisorID     INT NULL,
  ExaminerID       INT NULL,
  CreatedByAdminID INT NULL,
  CreatedAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_group_supervisor FOREIGN KEY (SupervisorID) REFERENCES supervisor(SupervisorID) ON DELETE SET NULL,
  CONSTRAINT fk_group_examiner   FOREIGN KEY (ExaminerID)   REFERENCES examiner(ExaminerID)     ON DELETE SET NULL,
  CONSTRAINT fk_group_admin      FOREIGN KEY (CreatedByAdminID) REFERENCES admin(AdminID)       ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE group_examiner (
  GroupID    INT NOT NULL,
  ExaminerID INT NOT NULL,
  AssignedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (GroupID, ExaminerID),
  CONSTRAINT fk_group_examiner_assignment_group FOREIGN KEY (GroupID) REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_group_examiner_assignment_examiner FOREIGN KEY (ExaminerID) REFERENCES examiner(ExaminerID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student (
  StudentID    INT AUTO_INCREMENT PRIMARY KEY,
  UserID       INT NOT NULL UNIQUE,
  GroupID      INT NULL,                         -- NULL until the student joins a group
  StudentMajor VARCHAR(100) NULL,
  GPA          DECIMAL(3,2) NULL,
  CONSTRAINT fk_student_user  FOREIGN KEY (UserID)  REFERENCES `user`(UserID)         ON DELETE CASCADE,
  CONSTRAINT fk_student_group FOREIGN KEY (GroupID) REFERENCES project_group(GroupID) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE graduation_project (
  ProjectID           INT AUTO_INCREMENT PRIMARY KEY,
  GroupID             INT NOT NULL UNIQUE,
  ProjectTitle        VARCHAR(200) NOT NULL,
  ProjectDescription  TEXT NULL,
  Status              VARCHAR(50) NOT NULL DEFAULT 'Proposed',
  AcademicYear        VARCHAR(20) NULL,
  ShowcaseDescription TEXT NULL,
  ShowcaseVideoPath   VARCHAR(500) NULL,
  CompletedAt         DATETIME NULL,
  ArchivedAt          DATETIME NULL,
  CreatedAt           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_group FOREIGN KEY (GroupID) REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT chk_project_status CHECK (Status IN ('Proposed', 'In Progress', 'Completed', 'Archived'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Proposals go to the supervisor first, then require approval from all assigned examiners.
-- Any reviewer can reject a proposal.
CREATE TABLE proposal (
  ProposalID            INT AUTO_INCREMENT PRIMARY KEY,
  ProjectID             INT NOT NULL,
  ProposalDeadline      DATE NULL,
  ProposalTime          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ProposalComments      TEXT NULL,
  Status                VARCHAR(50) NOT NULL DEFAULT 'Pending Supervisor',
  SupervisorFeedback    TEXT NULL,
  ExaminerFeedback      TEXT NULL,
  SupervisorReviewedAt  DATETIME NULL,
  ExaminerReviewedAt    DATETIME NULL,
  DecidedByUserID       INT NULL,
  SupervisorReviewedByUserID INT NULL,
  ExaminerReviewedByUserID   INT NULL,
  CONSTRAINT fk_proposal_project FOREIGN KEY (ProjectID) REFERENCES graduation_project(ProjectID) ON DELETE CASCADE,
  CONSTRAINT fk_proposal_decider FOREIGN KEY (DecidedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT fk_proposal_sup_reviewer FOREIGN KEY (SupervisorReviewedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT fk_proposal_ex_reviewer  FOREIGN KEY (ExaminerReviewedByUserID)   REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_proposal_status CHECK (Status IN ('Pending Supervisor', 'Pending Examiner', 'Approved', 'Rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE proposal_examiner_review (
  ProposalID     INT NOT NULL,
  ExaminerID     INT NOT NULL,
  Decision       VARCHAR(10) NULL,
  Feedback       TEXT NULL,
  ReviewedAt     DATETIME NULL,
  ReviewerUserID INT NULL,
  PRIMARY KEY (ProposalID, ExaminerID),
  CONSTRAINT fk_proposal_examiner_review_proposal FOREIGN KEY (ProposalID) REFERENCES proposal(ProposalID) ON DELETE CASCADE,
  CONSTRAINT fk_proposal_examiner_review_examiner FOREIGN KEY (ExaminerID) REFERENCES examiner(ExaminerID) ON DELETE CASCADE,
  CONSTRAINT fk_proposal_examiner_review_user FOREIGN KEY (ReviewerUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_proposal_examiner_review_decision CHECK (Decision IN ('approve', 'reject'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tasks, submissions, files and feedback

CREATE TABLE task (
  TaskID              INT AUTO_INCREMENT PRIMARY KEY,
  GroupID             INT NOT NULL,
  SupervisorID        INT NULL,
  Title               VARCHAR(200) NOT NULL,
  DueDate             DATE NULL,
  Status              VARCHAR(50) NOT NULL DEFAULT 'To Do',
  Description         TEXT NULL,
  IsMilestone         TINYINT(1) NOT NULL DEFAULT 0,
  AssignedToStudentID INT NULL,
  CreatedByUserID     INT NULL,
  CreatedAt           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  ReminderSentFor     DATE NULL,                  -- Due date already covered by a reminder
  CONSTRAINT fk_task_group      FOREIGN KEY (GroupID)             REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_task_supervisor FOREIGN KEY (SupervisorID)        REFERENCES supervisor(SupervisorID) ON DELETE SET NULL,
  CONSTRAINT fk_task_student    FOREIGN KEY (AssignedToStudentID) REFERENCES student(StudentID) ON DELETE SET NULL,
  CONSTRAINT fk_task_creator    FOREIGN KEY (CreatedByUserID)     REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_task_status CHECK (Status IN ('To Do', 'In Progress', 'Submitted', 'Completed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE submission (
  SubmissionID         INT AUTO_INCREMENT PRIMARY KEY,
  TaskID               INT NOT NULL,
  GroupID              INT NOT NULL,
  SubmittedByStudentID INT NULL,
  SubmissionDeadline   DATE NULL,                 -- Task deadline at submission time
  SubmissionDate       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  SubmissionSource     VARCHAR(255) NULL,         -- Optional link to the submitted work
  Status               VARCHAR(50) NOT NULL DEFAULT 'Submitted',
  Notes                TEXT NULL,
  CONSTRAINT fk_submission_task    FOREIGN KEY (TaskID)               REFERENCES task(TaskID) ON DELETE CASCADE,
  CONSTRAINT fk_submission_group   FOREIGN KEY (GroupID)              REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_submission_student FOREIGN KEY (SubmittedByStudentID) REFERENCES student(StudentID) ON DELETE SET NULL,
  CONSTRAINT chk_submission_status CHECK (Status IN ('Submitted', 'Approved', 'Needs Revision'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `file` (
  FileID           INT AUTO_INCREMENT PRIMARY KEY,
  SubmissionID     INT NULL,                      -- Set for submission attachments
  UploadedByUserID INT NULL,
  FileName         VARCHAR(255) NOT NULL,         -- Original file name
  FilePath         VARCHAR(500) NOT NULL,         -- Stored path under uploads/
  UploadDate       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  GroupID          INT NULL,
  FileSize         INT NULL,                      -- Bytes
  MimeType         VARCHAR(100) NULL,
  Category         VARCHAR(50) NOT NULL DEFAULT 'Document',
  Version          INT NOT NULL DEFAULT 1,        -- Increases when a file with the same name is uploaded again
  CONSTRAINT fk_file_submission FOREIGN KEY (SubmissionID)     REFERENCES submission(SubmissionID) ON DELETE CASCADE,
  CONSTRAINT fk_file_user       FOREIGN KEY (UploadedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT fk_file_group      FOREIGN KEY (GroupID)          REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT chk_file_category CHECK (Category IN ('Document', 'Submission', 'Showcase'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE feedback (
  FeedbackID     INT AUTO_INCREMENT PRIMARY KEY,
  SubmissionID   INT NOT NULL,
  GivenByUserID  INT NULL,
  Decision       VARCHAR(50) NOT NULL,
  Strengths      TEXT NULL,
  Improvements   TEXT NULL,
  Comments       TEXT NOT NULL,
  CreatedAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_feedback_reviewer (SubmissionID, GivenByUserID),
  CONSTRAINT fk_feedback_submission FOREIGN KEY (SubmissionID)  REFERENCES submission(SubmissionID) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_user       FOREIGN KEY (GivenByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_feedback_decision CHECK (Decision IN ('Approved', 'Needs Revision'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Calendar, events and attendance

-- A calendar with no group is shared by everyone.
CREATE TABLE calendar (
  CalendarID   INT AUTO_INCREMENT PRIMARY KEY,
  GroupID      INT NULL UNIQUE,
  CalendarDate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_calendar_group FOREIGN KEY (GroupID) REFERENCES project_group(GroupID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE important_date (
  DeadlineID         INT AUTO_INCREMENT PRIMARY KEY,
  CalendarID         INT NOT NULL,
  DeadlineType       VARCHAR(100) NOT NULL DEFAULT 'Deadline',
  DeadlinePriority   VARCHAR(50)  NOT NULL DEFAULT 'Medium',
  DeadlineSetDate    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- When the event was created
  DeadlineUpdateDate DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,    -- When the event was last edited
  Title              VARCHAR(200) NOT NULL,
  Description        TEXT NULL,
  EventDate          DATETIME NOT NULL,
  EndDate            DATETIME NULL,
  Location           VARCHAR(200) NULL,           -- Room or meeting link
  CreatedByUserID    INT NULL,
  ReminderSent       TINYINT(1) NOT NULL DEFAULT 0,
  IsGroupPrivate     TINYINT(1) NOT NULL DEFAULT 0, -- Hidden from administrators
  CONSTRAINT fk_date_calendar FOREIGN KEY (CalendarID)      REFERENCES calendar(CalendarID) ON DELETE CASCADE,
  CONSTRAINT fk_date_creator  FOREIGN KEY (CreatedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_date_type     CHECK (DeadlineType IN ('Deadline', 'Meeting', 'Presentation', 'Academic')),
  CONSTRAINT chk_date_priority CHECK (DeadlinePriority IN ('Low', 'Medium', 'High'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE attendance (
  AttendanceID     INT AUTO_INCREMENT PRIMARY KEY,
  DeadlineID       INT NOT NULL,
  StudentID        INT NOT NULL,
  Status           VARCHAR(50) NOT NULL,
  RecordedByUserID INT NULL,
  RecordedAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attendance (DeadlineID, StudentID),
  CONSTRAINT fk_attendance_event    FOREIGN KEY (DeadlineID)       REFERENCES important_date(DeadlineID) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_student  FOREIGN KEY (StudentID)        REFERENCES student(StudentID) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_recorder FOREIGN KEY (RecordedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_attendance_status CHECK (Status IN ('Present', 'Absent', 'Late', 'Excused'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Communication

-- Group chat includes students and their supervisor. Staff chat includes the supervisor and examiners.
CREATE TABLE chat_message (
  ChatID         INT AUTO_INCREMENT PRIMARY KEY,
  GroupID        INT NOT NULL,
  SenderUserID   INT NULL,
  ReceiverUserID INT NULL,
  MsgType        VARCHAR(50) NOT NULL DEFAULT 'Group',
  MsgDate        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  MessageText    TEXT NOT NULL,
  EditedAt       DATETIME(3) NULL,
  CONSTRAINT fk_chat_group    FOREIGN KEY (GroupID)        REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_chat_sender   FOREIGN KEY (SenderUserID)   REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT fk_chat_receiver FOREIGN KEY (ReceiverUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_chat_type CHECK (MsgType IN ('Group', 'Staff', 'Students'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Admins and supervisors can publish announcements.
CREATE TABLE announcement (
  AnnouncementID       INT AUTO_INCREMENT PRIMARY KEY,
  PublishedByUserID    INT NULL,
  AnnouncementDate     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  AnnouncementTitle    VARCHAR(200) NOT NULL,
  AnnouncementContent  TEXT NOT NULL,
  AnnouncementEditDate DATETIME NULL,
  TargetRole           VARCHAR(50) NOT NULL DEFAULT 'All',
  GroupID              INT NULL,
  CONSTRAINT fk_announcement_user  FOREIGN KEY (PublishedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT fk_announcement_group FOREIGN KEY (GroupID)           REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT chk_announcement_target CHECK (TargetRole IN ('All', 'Student', 'Supervisor', 'Examiner'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notification (
  NotificationID INT AUTO_INCREMENT PRIMARY KEY,
  UserID         INT NOT NULL,
  Type           VARCHAR(50)  NOT NULL,
  Title          VARCHAR(200) NOT NULL,
  Message        VARCHAR(500) NULL,
  Link           VARCHAR(255) NULL,
  IsRead         TINYINT(1) NOT NULL DEFAULT 0,
  CreatedAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_user FOREIGN KEY (UserID) REFERENCES `user`(UserID) ON DELETE CASCADE,
  CONSTRAINT chk_notification_type CHECK (Type IN ('Announcement', 'Deadline', 'Meeting', 'Message', 'Feedback', 'Task', 'Proposal', 'System'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE resource (
  ResourceID      INT AUTO_INCREMENT PRIMARY KEY,
  Title           VARCHAR(200) NOT NULL,
  Description     TEXT NULL,
  Url             VARCHAR(500) NOT NULL,
  Category        VARCHAR(50) NOT NULL DEFAULT 'Tutorial',
  CreatedByUserID INT NULL,
  CreatedAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_resource_user FOREIGN KEY (CreatedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL,
  CONSTRAINT chk_resource_category CHECK (Category IN ('Tutorial', 'Tool', 'Framework', 'Library', 'Guide'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Posters are public.
CREATE TABLE poster (
  PosterID         INT AUTO_INCREMENT PRIMARY KEY,
  GroupID          INT NOT NULL UNIQUE,           -- A new poster replaces the existing one
  Title            VARCHAR(200) NOT NULL,
  Summary          TEXT NULL,
  FileName         VARCHAR(255) NOT NULL,
  FilePath         VARCHAR(500) NOT NULL,         -- Stored path under uploads/
  MimeType         VARCHAR(100) NOT NULL,
  FileSize         INT NOT NULL,
  ImageWidth       INT NULL,
  ImageHeight      INT NULL,
  UploadedByUserID INT NULL,
  CreatedAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_poster_group FOREIGN KEY (GroupID)          REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_poster_user  FOREIGN KEY (UploadedByUserID) REFERENCES `user`(UserID) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Drafts leave published records intact.

CREATE TABLE draft (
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

CREATE TABLE draft_file (
  DraftFileID INT AUTO_INCREMENT PRIMARY KEY,
  DraftID     INT NOT NULL,
  FileName    VARCHAR(255) NOT NULL,
  FilePath    VARCHAR(500) NOT NULL,
  FileSize    INT NOT NULL,
  MimeType    VARCHAR(100) NULL,
  CONSTRAINT fk_draft_file_draft FOREIGN KEY (DraftID) REFERENCES draft(DraftID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notification_email_delivery (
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


-- Keeps existing assignments. Requests start closed.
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




-- Block legacy automatic emails. Password resets and requested calendar emails use separate paths.
DROP TRIGGER IF EXISTS suppress_notification_emails;
CREATE TRIGGER suppress_notification_emails BEFORE INSERT ON notification_email_delivery
FOR EACH ROW SET NEW.Status='preview', NEW.NextAttemptAt=NULL,
  NEW.LastError='Automatic notification emails disabled by administrator';
UPDATE notification_email_delivery SET Status='preview', NextAttemptAt=NULL,
  ClaimToken=NULL, ClaimExpiresAt=NULL, LastError='Automatic notification emails disabled by administrator'
WHERE Status IN ('pending','sending');


-- Set account ownership on the server only.
CREATE TABLE IF NOT EXISTS app_owner (
  OwnerID TINYINT PRIMARY KEY,
  UserID INT NOT NULL UNIQUE,
  CONSTRAINT chk_app_owner_singleton CHECK (OwnerID = 1),
  CONSTRAINT fk_app_owner_user FOREIGN KEY (UserID) REFERENCES `user`(UserID) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TRIGGER IF EXISTS protect_owner_account;
CREATE TRIGGER protect_owner_account BEFORE UPDATE ON `user`
FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM app_owner WHERE UserID = OLD.UserID)
     AND (NEW.IsActive <> 1 OR NEW.Role <> 'Administrator') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The owner account cannot be deactivated or demoted.';
  END IF;
END;
