-- Keep examiner assignments and migrate reviews with known authors.
CREATE TABLE IF NOT EXISTS group_examiner (
  GroupID    INT NOT NULL,
  ExaminerID INT NOT NULL,
  AssignedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (GroupID, ExaminerID),
  CONSTRAINT fk_group_examiner_assignment_group FOREIGN KEY (GroupID) REFERENCES project_group(GroupID) ON DELETE CASCADE,
  CONSTRAINT fk_group_examiner_assignment_examiner FOREIGN KEY (ExaminerID) REFERENCES examiner(ExaminerID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS proposal_examiner_review (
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

INSERT IGNORE INTO group_examiner (GroupID, ExaminerID)
SELECT GroupID, ExaminerID FROM project_group WHERE ExaminerID IS NOT NULL;

INSERT IGNORE INTO proposal_examiner_review (ProposalID, ExaminerID, Decision, Feedback, ReviewedAt, ReviewerUserID)
SELECT pr.ProposalID, e.ExaminerID,
       CASE pr.Status WHEN 'Approved' THEN 'approve' WHEN 'Rejected' THEN 'reject' END,
       pr.ExaminerFeedback, pr.ExaminerReviewedAt, e.UserID
FROM proposal pr
JOIN examiner e ON e.UserID = COALESCE(pr.ExaminerReviewedByUserID, pr.DecidedByUserID)
WHERE pr.ExaminerReviewedAt IS NOT NULL;

-- The old feedback endpoint saved pre-decision text without an author.
INSERT IGNORE INTO proposal_examiner_review (ProposalID, ExaminerID, Feedback, ReviewerUserID)
SELECT pr.ProposalID, g.ExaminerID, pr.ExaminerFeedback, e.UserID
FROM proposal pr
JOIN graduation_project p ON p.ProjectID = pr.ProjectID
JOIN project_group g ON g.GroupID = p.GroupID
JOIN examiner e ON e.ExaminerID = g.ExaminerID
WHERE pr.Status = 'Pending Examiner' AND pr.ExaminerFeedback IS NOT NULL
  AND pr.ExaminerReviewedAt IS NULL AND pr.ExaminerReviewedByUserID IS NULL
  AND NOT EXISTS (SELECT 1 FROM proposal_examiner_review r WHERE r.ProposalID = pr.ProposalID);
