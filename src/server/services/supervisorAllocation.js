import { query } from '../config/db.js';
import { HttpError } from '../utils/HttpError.js';

export async function readAllocation(conn = null, lock = false) {
  const sql = `SELECT SemesterName AS semesterName, RequestsOpen AS requestsOpen
    FROM supervisor_allocation WHERE AllocationID = 1${lock ? ' FOR UPDATE' : ''}`;
  const rows = conn ? (await conn.query(sql))[0] : await query(sql);
  if (!rows[0]) throw new HttpError(503, 'Supervisor allocation has not been configured.');
  return { ...rows[0], requestsOpen: Boolean(rows[0].requestsOpen) };
}

// Shared by request reviews, period changes and direct administrator group assignments.
export const lockAllocation = (conn) => readAllocation(conn, true);

export async function studentSupervisorChoice(user) {
  const allocation = await readAllocation();
  const [group] = user.groupId ? await query(
    `SELECT g.GroupID, g.GroupName, g.SupervisorID, p.Status AS projectStatus
     FROM project_group g LEFT JOIN graduation_project p ON p.GroupID = g.GroupID WHERE g.GroupID = ?`, [user.groupId]
  ) : [];
  const [request] = group ? await query(
    `SELECT r.RequestID AS id, r.SupervisorID AS supervisorId, u.Name AS supervisorName,
      r.Status AS status, r.SemesterName AS semesterName FROM supervisor_request r
      JOIN supervisor sp ON sp.SupervisorID = r.SupervisorID JOIN \`user\` u ON u.UserID = sp.UserID
      WHERE r.GroupID = ? AND r.SemesterName = ?`, [group.GroupID, allocation.semesterName]
  ) : [];
  let message = null;
  if (!group) message = 'The administrator must add you to a group before you can request a supervisor.';
  else if (group.SupervisorID) message = 'The administrator has assigned your supervisor. Students cannot change this assignment.';
  else if (['Completed', 'Archived'].includes(group.projectStatus)) message = 'This project is finished. Contact the administrator about its assignment.';
  else if (!allocation.requestsOpen) message = 'Supervisor requests are closed. The administrator opens the request period at the beginning of the semester.';
  return { groupId: group?.GroupID ?? null, groupName: group?.GroupName ?? null,
    supervisorId: group?.SupervisorID ?? null, canChange: !message, message,
    request: request ?? null, allocation };
}

export async function resolveGroupRequest(conn, groupId, supervisorId, reviewerId) {
  if (!supervisorId) return;
  await conn.query(
    `UPDATE supervisor_request SET Status = CASE WHEN SupervisorID = ? THEN 'Approved' ELSE 'Rejected' END,
      ReviewedByUserID = ?, ReviewedAt = UTC_TIMESTAMP() WHERE GroupID = ? AND Status = 'Pending'`,
    [supervisorId, reviewerId, groupId]
  );
}
