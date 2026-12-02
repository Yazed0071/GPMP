import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/HttpError.js';
import {
  requireFields,
  toInt,
  oneOf,
  isBlank,
  isValidDate,
  trimOrNull,
  checkMaxLength,
} from '../utils/validate.js';
import { getAccessibleGroupIds, assertGroupAccess, getGroupUserIds } from '../services/access.js';
import { getExaminersByGroup, getGroupExaminers } from '../services/groupExaminers.js';
import { notify } from '../services/notify.js';
import { readEmailOptions, sendOptionalUpdateEmail } from '../services/optionalUpdateEmail.js';
import { FINISHED_STATUSES, OPEN_PROPOSAL_STATUSES, findProjectById } from './projects.controller.js';

export const PROPOSAL_STATUSES = ['Pending Supervisor', 'Pending Examiner', 'Approved', 'Rejected'];

const PENDING_STATUSES = ['Pending Supervisor', 'Pending Examiner'];
const MAX_TEXT = 5000;
const FEEDBACK_REQUIRED = 'Please enter your feedback';

// Everything the proposal cards need, with the group's current supervisor and examiner
// and the people who actually reviewed each stage
const PROPOSAL_SELECT = `
  SELECT pr.ProposalID AS id, pr.Status AS status, pr.ProposalComments AS comments,
         pr.ProposalDeadline AS deadline, pr.ProposalTime AS submittedAt,
         pr.SupervisorFeedback AS supervisorFeedback, pr.ExaminerFeedback AS examinerFeedback,
         pr.SupervisorReviewedAt AS supervisorReviewedAt, pr.ExaminerReviewedAt AS examinerReviewedAt,
         pr.SupervisorReviewedByUserID AS supervisorReviewerId, sru.Name AS supervisorReviewerName,
         sru.Role AS supervisorReviewerRole,
         pr.ExaminerReviewedByUserID AS examinerReviewerId, eru.Name AS examinerReviewerName,
         eru.Role AS examinerReviewerRole,
         du.Name AS decidedByName,
         p.ProjectID AS projectId, p.ProjectTitle AS projectTitle,
         p.ProjectDescription AS projectDescription, p.Status AS projectStatus,
         g.GroupID AS groupId, g.GroupName AS groupName,
         g.SupervisorID AS supervisorId, su.Name AS supervisorName,
         g.ExaminerID AS examinerId, eu.Name AS examinerName
    FROM proposal pr
    JOIN graduation_project p ON p.ProjectID = pr.ProjectID
    JOIN project_group g      ON g.GroupID = p.GroupID
    LEFT JOIN supervisor sp   ON sp.SupervisorID = g.SupervisorID
    LEFT JOIN \`user\` su     ON su.UserID = sp.UserID
    LEFT JOIN examiner ex     ON ex.ExaminerID = g.ExaminerID
    LEFT JOIN \`user\` eu     ON eu.UserID = ex.UserID
    LEFT JOIN \`user\` du     ON du.UserID = pr.DecidedByUserID
    LEFT JOIN \`user\` sru    ON sru.UserID = pr.SupervisorReviewedByUserID
    LEFT JOIN \`user\` eru    ON eru.UserID = pr.ExaminerReviewedByUserID`;

function isGroupSupervisor(row, user) {
  return user.role === 'Supervisor' && user.supervisorId !== null && row.supervisorId === user.supervisorId;
}

function ownExaminer(assignments, user) {
  return user.role === 'Examiner' && assignments.find(
    (examiner) => examiner.id === user.examinerId && examiner.userId === user.id && examiner.isActive
  );
}

function canEditSupervisorFeedback(row, user) {
  return isGroupSupervisor(row, user) && Boolean(row.supervisorReviewedAt) && row.supervisorReviewerId === user.id;
}

function getReviewRights(row, user, examiner, review) {
  const canReview =
    (row.status === 'Pending Supervisor' && (user.role === 'Administrator' || isGroupSupervisor(row, user))) ||
    (row.status === 'Pending Examiner' && Boolean(examiner) && !review?.decision);

  let feedbackStage = null;
  if (canEditSupervisorFeedback(row, user)) feedbackStage = 'supervisor';
  if (examiner && review?.decision && review.reviewerId === user.id) feedbackStage = 'examiner';
  return { canReview, canEditFeedback: feedbackStage !== null, feedbackStage };
}

function toProposal(row, user, assignments, reviews) {
  const assignedIds = new Set(assignments.map(({ id }) => id));
  const currentExaminer = ownExaminer(assignments, user);
  const ownReview = currentExaminer ? reviews.get(currentExaminer.id) : null;
  const historical = [...reviews.values()].filter((review) => !assignedIds.has(review.id) && review.decision);
  const examiners = [...assignments, ...historical].map(({ id, name, userId }) => {
    const review = reviews.get(id);
    return {
      id, name, userId,
      decision: review?.decision ?? null,
      feedback: review?.feedback ?? null,
      reviewedAt: review?.reviewedAt ?? null,
      reviewerName: review?.reviewerName ?? null,
      isAssigned: assignedIds.has(id),
    };
  });
  return {
    id: row.id,
    status: row.status,
    comments: row.comments,
    deadline: row.deadline,
    submittedAt: row.submittedAt,
    supervisorFeedback: row.supervisorFeedback,
    examinerFeedback: row.examinerFeedback ?? (assignments.length === 1 ? examiners[0]?.feedback : null) ?? null,
    supervisorReviewedAt: row.supervisorReviewedAt,
    examinerReviewedAt: row.examinerReviewedAt,
    // Who wrote each stage's feedback (role 'Administrator' when the admin decided at that stage)
    supervisorReviewerName: row.supervisorReviewerName,
    supervisorReviewerRole: row.supervisorReviewerRole,
    examinerReviewerName: row.examinerReviewerName,
    examinerReviewerRole: row.examinerReviewerRole,
    decidedByName: row.decidedByName,
    project: {
      id: row.projectId,
      title: row.projectTitle,
      description: row.projectDescription,
      status: row.projectStatus,
    },
    group: { id: row.groupId, name: row.groupName },
    supervisorName: row.supervisorName,
    examinerName: row.examinerName ?? assignments[0]?.name ?? null,
    hasExaminer: assignments.length > 0,
    examiners,
    examinerApprovalCount: examiners.filter(({ decision, isAssigned }) => isAssigned && decision === 'approve').length,
    examinerRequiredCount: assignments.length,
    ownExaminerFeedback: ownReview?.feedback ?? null,
    ...getReviewRights(row, user, currentExaminer, ownReview),
  };
}

export async function findProposals(user, filters = {}) {
  const conditions = [];
  const params = [];

  if (Array.isArray(filters.groupIds)) {
    if (filters.groupIds.length === 0) return [];
    conditions.push('g.GroupID IN (?)');
    params.push(filters.groupIds);
  }
  if (filters.projectId) {
    conditions.push('pr.ProjectID = ?');
    params.push(filters.projectId);
  }
  if (filters.proposalId) {
    conditions.push('pr.ProposalID = ?');
    params.push(filters.proposalId);
  }
  if (filters.status) {
    conditions.push('pr.Status = ?');
    params.push(filters.status);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await query(
    `${PROPOSAL_SELECT} ${where} ORDER BY pr.ProposalTime DESC, pr.ProposalID DESC`,
    params
  );
  if (rows.length === 0) return [];

  const [assignments, reviews] = await Promise.all([
    getExaminersByGroup([...new Set(rows.map(({ groupId }) => groupId))]),
    query(
      `SELECT r.ProposalID AS proposalId, r.ExaminerID AS id, e.UserID AS userId, u.Name AS name,
              r.Decision AS decision, r.Feedback AS feedback, r.ReviewedAt AS reviewedAt,
              r.ReviewerUserID AS reviewerId, ru.Name AS reviewerName
         FROM proposal_examiner_review r
         JOIN examiner e ON e.ExaminerID = r.ExaminerID
         JOIN \`user\` u ON u.UserID = e.UserID
         LEFT JOIN \`user\` ru ON ru.UserID = r.ReviewerUserID
        WHERE r.ProposalID IN (?) ORDER BY r.ExaminerID`,
      [rows.map(({ id }) => id)]
    ),
  ]);
  const reviewsByProposal = new Map();
  for (const review of reviews) {
    if (!reviewsByProposal.has(review.proposalId)) reviewsByProposal.set(review.proposalId, new Map());
    reviewsByProposal.get(review.proposalId).set(review.id, review);
  }
  return rows.map((row) => toProposal(row, user, assignments.get(row.groupId) ?? [], reviewsByProposal.get(row.id) ?? new Map()));
}

// Resolves a proposal's group and checks access before any review transaction starts.
async function getProposalLocation(user, idParam) {
  const proposalId = toInt(idParam, 'Proposal id');
  const [location] = await query(
    `SELECT p.GroupID AS groupId, p.ProjectID AS projectId, p.ProjectTitle AS projectTitle FROM proposal pr
       JOIN graduation_project p ON p.ProjectID = pr.ProjectID
      WHERE pr.ProposalID = ?`,
    [proposalId]
  );
  if (!location) throw new HttpError(404, 'Proposal not found');
  await assertGroupAccess(user, location.groupId);
  return { ...location, proposalId };
}

async function getProposalForUser(user, idParam) {
  const { proposalId } = await getProposalLocation(user, idParam);
  const [proposal] = await findProposals(user, { proposalId });
  if (!proposal) throw new HttpError(404, 'Proposal not found');
  return proposal;
}

async function lockProposalForReview(conn, { groupId, projectId, projectTitle, proposalId }) {
  const [[group]] = await conn.query(
    'SELECT GroupName AS name, SupervisorID AS supervisorId FROM project_group WHERE GroupID = ? FOR UPDATE',
    [groupId]
  );
  if (!group) throw new HttpError(404, 'Group not found');

  const [[row]] = await conn.query(
    `SELECT ProposalID AS id, Status AS status, SupervisorFeedback AS supervisorFeedback,
            SupervisorReviewedAt AS supervisorReviewedAt, SupervisorReviewedByUserID AS supervisorReviewerId,
            ExaminerReviewedByUserID AS examinerReviewerId
       FROM proposal WHERE ProposalID = ? FOR UPDATE`,
    [proposalId]
  );
  if (!row) throw new HttpError(404, 'Proposal not found');
  return { ...row, supervisorId: group.supervisorId, group: { id: groupId, name: group.name }, project: { id: projectId, title: projectTitle } };
}

async function getExaminerVotes(conn, proposalId) {
  const [rows] = await conn.query(
    `SELECT ExaminerID AS id, Decision AS decision, Feedback AS feedback, ReviewedAt AS reviewedAt,
            ReviewerUserID AS reviewerId
       FROM proposal_examiner_review WHERE ProposalID = ?`,
    [proposalId]
  );
  return new Map(rows.map((row) => [row.id, row]));
}

function allExaminersApproved(assignments, votes) {
  return assignments.length > 0 && assignments.every(({ id }) => votes.get(id)?.decision === 'approve');
}

async function startApprovedProject(conn, projectId) {
  await conn.query("UPDATE graduation_project SET Status = 'In Progress' WHERE ProjectID = ? AND Status = 'Proposed'", [projectId]);
}

// Caller holds the group lock when changing examiner assignments.
export async function finalizeUnanimousExaminerProposal(conn, groupId, actorId) {
  const [[project]] = await conn.query(
    `SELECT p.ProjectID AS id, p.ProjectTitle AS title, g.GroupName AS groupName
       FROM graduation_project p JOIN project_group g ON g.GroupID = p.GroupID WHERE p.GroupID = ?`,
    [groupId]
  );
  if (!project) return null;
  const [[proposal]] = await conn.query(
    "SELECT ProposalID AS id, Status AS status FROM proposal WHERE ProjectID = ? AND Status = 'Pending Examiner' FOR UPDATE",
    [project.id]
  );
  if (!proposal) return null;

  const assignments = await getGroupExaminers(groupId, conn);
  const votes = await getExaminerVotes(conn, proposal.id);
  if (!allExaminersApproved(assignments, votes)) return null;

  const latestVote = assignments.map(({ id }) => votes.get(id)).sort((a, b) => b.reviewedAt - a.reviewedAt)[0];
  await conn.query(
    `UPDATE proposal SET Status = 'Approved', ExaminerFeedback = ?, ExaminerReviewedAt = ?,
            ExaminerReviewedByUserID = ?, DecidedByUserID = ? WHERE ProposalID = ?`,
    [latestVote.feedback, latestVote.reviewedAt, latestVote.reviewerId, latestVote.reviewerId ?? actorId, proposal.id]
  );
  await startApprovedProject(conn, project.id);
  return { ...proposal, group: { id: groupId, name: project.groupName }, project: { id: project.id, title: project.title } };
}

// UserIDs of every active administrator (they assign examiners)
async function getAdminUserIds() {
  const rows = await query(
    'SELECT a.UserID FROM admin a JOIN `user` u ON u.UserID = a.UserID WHERE u.IsActive = 1'
  );
  return rows.map((row) => row.UserID);
}

// The error to show when the user cannot review the proposal at its current stage
function notYourTurnError(proposal, user, ownReview) {
  if (!PENDING_STATUSES.includes(proposal.status)) {
    return new HttpError(409, 'This proposal has already been decided.');
  }
  if (user.role === 'Supervisor' && proposal.status === 'Pending Examiner') {
    return new HttpError(409, 'The supervisor stage is complete. The proposal is now waiting for examiner review.');
  }
  if (user.role === 'Examiner' && proposal.status === 'Pending Supervisor') {
    return new HttpError(409, 'The supervisor must approve this proposal before the examiner can review it.');
  }
  if (ownReview?.decision) return new HttpError(409, 'You already reviewed this proposal.');
  return new HttpError(403, 'You cannot review this proposal.');
}

// Checks the feedback text of the feedback forms
function readFeedback(value, { required }) {
  const feedback = trimOrNull(value);
  if (required && !feedback) throw new HttpError(400, FEEDBACK_REQUIRED, { field: 'feedback' });
  checkMaxLength(feedback, MAX_TEXT, 'Feedback');
  return feedback;
}

/* GET /api/proposals?status=&groupId=
 * Students see their group's proposals, supervisors and examiners the proposals of their
 * groups, administrators all of them. Each item says whether the user can review it now (canReview). */
export async function listProposals(req, res) {
  const filters = {};
  if (!isBlank(req.query.status)) {
    filters.status = oneOf(req.query.status, PROPOSAL_STATUSES, 'Status');
  }

  if (!isBlank(req.query.groupId)) {
    filters.groupIds = [await assertGroupAccess(req.user, req.query.groupId)];
  } else {
    filters.groupIds = await getAccessibleGroupIds(req.user); // null = all groups (admin)
  }

  res.json(await findProposals(req.user, filters));
}

/* GET /api/proposals/:id */
export async function getProposal(req, res) {
  res.json(await getProposalForUser(req.user, req.params.id));
}

/* POST /api/proposals  { projectId, comments?, deadline? }   (Student)
 * a student submits the proposal of their group's project for review. */
export async function submitProposal(req, res) {
  const emailChoice = readEmailOptions(req);
  requireFields(req.body, { projectId: 'Project' });
  const projectId = toInt(req.body.projectId, 'Project');

  const project = await findProjectById(projectId);
  if (!project) throw new HttpError(404, 'Project not found');
  if (project.groupId !== req.user.groupId) {
    throw new HttpError(403, "You can only submit a proposal for your own group's project.");
  }
  if (FINISHED_STATUSES.includes(project.status)) {
    throw new HttpError(400, 'This project is already completed.');
  }

  const comments = trimOrNull(req.body.comments);
  checkMaxLength(comments, MAX_TEXT, 'Comments');

  const deadline = trimOrNull(req.body.deadline);
  if (deadline && !isValidDate(deadline)) {
    throw new HttpError(400, 'Please choose a valid deadline date', { field: 'deadline' });
  }

  const groupRows = await query('SELECT SupervisorID FROM project_group WHERE GroupID = ?', [project.groupId]);
  if (!groupRows[0].SupervisorID) {
    throw new HttpError(400, 'Please choose a supervisor before submitting a proposal.');
  }

  const proposalId = await withTransaction(async (conn) => {
    // Lock the project row so two teammates cannot submit two proposals at the same moment
    await conn.query('SELECT ProjectID FROM graduation_project WHERE ProjectID = ? FOR UPDATE', [projectId]);

    const [openRows] = await conn.query(
      'SELECT Status FROM proposal WHERE ProjectID = ? AND Status IN (?) LIMIT 1',
      [projectId, OPEN_PROPOSAL_STATUSES]
    );
    if (openRows.length > 0) {
      throw new HttpError(
        409,
        openRows[0].Status === 'Approved'
          ? 'Your proposal has already been approved.'
          : 'Your group already has a proposal under review.'
      );
    }

    const [result] = await conn.query(
      `INSERT INTO proposal (ProjectID, ProposalDeadline, ProposalComments, Status)
       VALUES (?, ?, ?, 'Pending Supervisor')`,
      [projectId, deadline, comments]
    );
    return result.insertId;
  });

  // Tell the supervisor and the other students of the group.
  const supervisorIds = await getGroupUserIds(project.groupId, { students: false, supervisor: true });
  await notify(supervisorIds, {
    type: 'Proposal',
    title: `New proposal from ${project.groupName}`,
    message: `"${project.title}" is waiting for your review.`,
    link: '/proposals',
  });
  const studentIds = await getGroupUserIds(project.groupId, { students: true, supervisor: false });
  await notify(
    studentIds.filter((id) => id !== req.user.id),
    {
      type: 'Proposal',
      title: 'Your group submitted its proposal',
      message: `${req.user.name} submitted the proposal for "${project.title}". It is waiting for the supervisor.`,
      link: '/project',
    }
  );

  const [proposal] = await findProposals(req.user, { proposalId });
  const emailAnnouncement = await sendOptionalUpdateEmail({
    actor: req.user, choice: emailChoice, groupId: project.groupId,
    subject: 'GPMP proposal submitted', text: `The proposal for “${project.title}” was submitted for review.`,
    link: `/groups/${project.groupId}`,
  });
  res.status(201).json(emailAnnouncement ? { ...proposal, emailAnnouncement } : proposal);
}

/* PATCH /api/proposals/:id/review  { decision: 'approve' | 'reject', feedback }
 * (Supervisor, Examiner, Administrator) - , , . */
export async function reviewProposal(req, res) {
  const emailChoice = readEmailOptions(req);
  const decision = oneOf(req.body.decision, ['approve', 'reject'], 'Decision');
  const feedback = readFeedback(req.body.feedback, { required: false });

  const location = await getProposalLocation(req.user, req.params.id);
  const { proposal, newStatus } = await withTransaction(async (conn) => {
    const proposal = await lockProposalForReview(conn, location);
    const assignments = req.user.role === 'Examiner' ? await getGroupExaminers(location.groupId, conn) : [];
    const examiner = ownExaminer(assignments, req.user);
    if ((req.user.role === 'Examiner' && !examiner) || (req.user.role === 'Supervisor' && !isGroupSupervisor(proposal, req.user))) {
      throw new HttpError(403, 'You do not have access to this group');
    }
    const votes = examiner ? await getExaminerVotes(conn, proposal.id) : new Map();
    const ownReview = votes.get(examiner?.id);
    if (!getReviewRights(proposal, req.user, examiner, ownReview).canReview) {
      throw notYourTurnError(proposal, req.user, ownReview);
    }

    const savedFeedback = feedback ?? (examiner ? ownReview?.feedback : proposal.supervisorFeedback);
    if (!savedFeedback) throw new HttpError(400, FEEDBACK_REQUIRED, { field: 'feedback' });

    if (!examiner) {
      const newStatus = decision === 'reject' ? 'Rejected' : 'Pending Examiner';
      await conn.query(
        `UPDATE proposal SET Status = ?, SupervisorFeedback = ?, SupervisorReviewedAt = NOW(),
                SupervisorReviewedByUserID = ?, DecidedByUserID = ? WHERE ProposalID = ?`,
        [newStatus, savedFeedback, req.user.id, decision === 'reject' ? req.user.id : null, proposal.id]
      );
      return { proposal, newStatus };
    }

    await conn.query(
      `INSERT INTO proposal_examiner_review (ProposalID, ExaminerID, Decision, Feedback, ReviewedAt, ReviewerUserID)
       VALUES (?, ?, ?, ?, NOW(), ?)
       ON DUPLICATE KEY UPDATE Decision = VALUES(Decision), Feedback = VALUES(Feedback),
                               ReviewedAt = VALUES(ReviewedAt), ReviewerUserID = VALUES(ReviewerUserID)`,
      [proposal.id, examiner.id, decision, savedFeedback, req.user.id]
    );
    votes.set(examiner.id, { decision });
    let newStatus = 'Pending Examiner';
    if (decision === 'reject') newStatus = 'Rejected';
    else if (allExaminersApproved(assignments, votes)) newStatus = 'Approved';

    await conn.query(
      `UPDATE proposal pr JOIN proposal_examiner_review r ON r.ProposalID = pr.ProposalID AND r.ExaminerID = ?
          SET pr.Status = ?, pr.ExaminerFeedback = r.Feedback, pr.ExaminerReviewedAt = r.ReviewedAt,
              pr.ExaminerReviewedByUserID = r.ReviewerUserID, pr.DecidedByUserID = ? WHERE pr.ProposalID = ?`,
      [examiner.id, newStatus, newStatus === 'Pending Examiner' ? null : req.user.id, proposal.id]
    );
    if (newStatus === 'Approved') await startApprovedProject(conn, proposal.project.id);
    return { proposal, newStatus };
  });

  const recipientIds = await notifyReviewResult(req.user, proposal, newStatus);
  const [saved] = await findProposals(req.user, { proposalId: proposal.id });
  let statusText = `was ${newStatus.toLowerCase()}`;
  if (newStatus === 'Pending Examiner') {
    statusText = proposal.status === 'Pending Supervisor'
      ? 'completed the supervisor stage and is waiting for examiner review'
      : `received an approval from ${req.user.name} and is waiting for the remaining examiners`;
  }
  const emailAnnouncement = await sendOptionalUpdateEmail({
    actor: req.user, choice: emailChoice, groupId: proposal.group.id, recipientIds,
    subject: 'GPMP proposal review update', text: `The proposal for “${proposal.project.title}” ${statusText}.`,
    link: `/groups/${proposal.group.id}`,
  });
  res.json(emailAnnouncement ? { ...saved, emailAnnouncement } : saved);
}

export async function notifyReviewResult(user, proposal, newStatus) {
  const groupId = proposal.group.id;
  const title = proposal.project.title;
  const studentIds = await getGroupUserIds(groupId, { students: true, supervisor: false });
  const supervisorIds = await getGroupUserIds(groupId, { students: false, supervisor: true });
  const examinerIds = await getGroupUserIds(groupId, { students: false, supervisor: false, examiner: true });
  const reviewer = user.role === 'Administrator' ? 'the administrator' : user.name;

  if (newStatus === 'Pending Examiner') {
    if (proposal.status === 'Pending Examiner') {
      await notify(studentIds, {
        type: 'Proposal',
        title: 'An examiner approved your proposal',
        message: `${reviewer} approved "${title}". It is waiting for the remaining examiners.`,
        link: '/project',
      });
      return studentIds;
    }
    await notify(studentIds, {
      type: 'Proposal',
      title: user.role === 'Administrator' ? 'Your proposal passed the supervisor stage' : 'Your supervisor approved your proposal',
      message: `"${title}" is now waiting for examiner review.`,
      link: '/project',
    });

    if (examinerIds.length > 0) {
      await notify(examinerIds, {
        type: 'Proposal',
        title: `A proposal from ${proposal.group.name} is waiting for your review`,
        message: `"${title}" passed the supervisor stage.`,
        link: '/proposals',
      });
      return [...studentIds, ...examinerIds];
    } else {
      // No examiner yet: ask the administrators to assign one
      const adminIds = await getAdminUserIds();
      await notify(adminIds, {
        type: 'Proposal',
        title: `${proposal.group.name} needs an examiner`,
        message: `"${title}" passed the supervisor stage. Please assign an examiner so it can be reviewed.`,
        link: `/groups/${groupId}`,
      });
      return [...studentIds, ...adminIds];
    }
  }

  const approved = newStatus === 'Approved';
  await notify(studentIds, {
    type: 'Proposal',
    title: approved ? 'Your proposal was approved' : 'Your proposal was rejected',
    message: approved
      ? `"${title}" received all required examiner approvals. Your project is now in progress.`
      : `"${title}" was rejected by ${reviewer}. Please read the feedback and submit a new proposal.`,
    link: '/project',
  });

  // Keep the other reviewers informed: the supervisor always, the examiner only when
  // the proposal had already reached them
  const reachedExaminer = proposal.status === 'Pending Examiner';
  const others = [...supervisorIds, ...(reachedExaminer ? examinerIds : [])].filter((id) => id !== user.id);
  await notify(others, {
    type: 'Proposal',
    title: `Proposal of ${proposal.group.name} ${approved ? 'approved' : 'rejected'}`,
    message: approved ? `"${title}" received all required examiner approvals.` : `"${title}" was rejected by ${reviewer}.`,
    link: '/proposals',
  });
  return [...studentIds, ...others];
}

async function saveStageFeedback(req, res, stage) {
  const emailChoice = readEmailOptions(req);
  const feedback = readFeedback(req.body.feedback, { required: true });
  const location = await getProposalLocation(req.user, req.params.id);
  const proposal = await withTransaction(async (conn) => {
    const proposal = await lockProposalForReview(conn, location);
    if (stage === 'supervisor') {
      if (!isGroupSupervisor(proposal, req.user)) throw new HttpError(403, 'You do not have access to this group');
      if (proposal.status !== 'Pending Supervisor') {
        if (!proposal.supervisorReviewedAt) throw new HttpError(409, 'You have not reviewed this proposal yet.');
        if (!canEditSupervisorFeedback(proposal, req.user)) throw new HttpError(403, 'You can only edit the feedback you wrote.');
      }

      await conn.query('UPDATE proposal SET SupervisorFeedback = ? WHERE ProposalID = ?', [feedback, proposal.id]);
      return proposal;
    }

    const assignments = await getGroupExaminers(location.groupId, conn);
    const examiner = ownExaminer(assignments, req.user);
    if (!examiner) throw new HttpError(403, 'You do not have access to this group');
    const ownReview = (await getExaminerVotes(conn, proposal.id)).get(examiner.id);
    if (proposal.status === 'Pending Supervisor') throw new HttpError(409, 'This proposal has not reached the examiners yet.');
    if ((proposal.status !== 'Pending Examiner' && !ownReview?.decision) || (ownReview && ownReview.reviewerId !== req.user.id)) {
      throw new HttpError(403, 'You can only edit the feedback you wrote.');
    }

    await conn.query(
      `INSERT INTO proposal_examiner_review (ProposalID, ExaminerID, Feedback, ReviewerUserID)
       VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE Feedback = VALUES(Feedback)`,
      [proposal.id, examiner.id, feedback, req.user.id]
    );
    if (proposal.examinerReviewerId === req.user.id) {
      await conn.query('UPDATE proposal SET ExaminerFeedback = ? WHERE ProposalID = ?', [feedback, proposal.id]);
    }
    return proposal;
  });

  const studentIds = await getGroupUserIds(proposal.group.id, { students: true, supervisor: false });
  await notify(studentIds, {
    type: 'Feedback',
    title: `The ${stage} updated the feedback on your proposal`,
    message: `New feedback on "${proposal.project.title}".`,
    link: '/project',
  });

  const [saved] = await findProposals(req.user, { proposalId: proposal.id });
  const emailAnnouncement = await sendOptionalUpdateEmail({
    actor: req.user, choice: emailChoice, groupId: proposal.group.id, recipientIds: studentIds,
    subject: 'GPMP proposal feedback updated', text: `Feedback on “${proposal.project.title}” was updated.`,
    link: `/groups/${proposal.group.id}`,
  });
  res.json(emailAnnouncement ? { ...saved, emailAnnouncement } : saved);
}

/* PUT /api/proposals/:id/examiner-feedback  { feedback }   (Examiner of the group) - */
export async function updateExaminerFeedback(req, res) {
  await saveStageFeedback(req, res, 'examiner');
}

/* PUT /api/proposals/:id/supervisor-feedback  { feedback }   (Supervisor of the group) - */
export async function updateSupervisorFeedback(req, res) {
  await saveStageFeedback(req, res, 'supervisor');
}
