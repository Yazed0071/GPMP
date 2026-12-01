import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/HttpError.js';
import { requireFields, toInt, checkMaxLength } from '../utils/validate.js';
import { lockAllocation, readAllocation, studentSupervisorChoice } from '../services/supervisorAllocation.js';
import { getGroupUserIds } from '../services/access.js';
import { notify } from '../services/notify.js';
import { refreshUserRooms } from '../socket.js';

const REQUEST_SELECT = `SELECT r.RequestID AS id, r.GroupID AS groupId, g.GroupName AS groupName,
 r.SupervisorID AS supervisorId, u.Name AS supervisorName, r.Status AS status,
 r.SemesterName AS semesterName, r.RequestedAt AS requestedAt, g.SupervisorID AS assignedSupervisorId,
 sp.NumberOfGroups AS numberOfGroups,
 (SELECT COUNT(*) FROM project_group x WHERE x.SupervisorID = r.SupervisorID) AS currentGroups,
 (SELECT COUNT(*) FROM student s JOIN \`user\` su ON su.UserID=s.UserID WHERE s.GroupID=r.GroupID AND su.IsActive=1) AS memberCount,
 (SELECT MAX(s.GPA) FROM student s JOIN \`user\` su ON su.UserID=s.UserID WHERE s.GroupID=r.GroupID AND su.IsActive=1 AND s.GPA BETWEEN 0 AND 4) AS highestGpa,
 (SELECT COUNT(*) FROM student s JOIN \`user\` su ON su.UserID=s.UserID WHERE s.GroupID=r.GroupID AND su.IsActive=1 AND (s.GPA IS NULL OR s.GPA<0 OR s.GPA>4)) AS missingGpaCount
 FROM supervisor_request r JOIN project_group g ON g.GroupID=r.GroupID
 JOIN supervisor sp ON sp.SupervisorID=r.SupervisorID JOIN \`user\` u ON u.UserID=sp.UserID`;

export async function getAllocation(req, res) { res.json(await readAllocation()); }

export async function updateAllocation(req, res) {
  requireFields(req.body, { semesterName: 'Semester name' });
  const semesterName = checkMaxLength(String(req.body.semesterName).trim(), 80, 'Semester name');
  if (typeof req.body.requestsOpen !== 'boolean') throw new HttpError(400, 'Request period must be open or closed.');
  const allocation = await withTransaction(async (conn) => {
    const current = await lockAllocation(conn);
    if (current.semesterName !== semesterName) {
      const [[pending]] = await conn.query("SELECT COUNT(*) AS total FROM supervisor_request WHERE Status='Pending'");
      if (pending.total) throw new HttpError(409, 'Review all pending requests before starting another semester.');
    }
    await conn.query('UPDATE supervisor_allocation SET SemesterName=?, RequestsOpen=? WHERE AllocationID=1', [semesterName, req.body.requestsOpen ? 1 : 0]);
    return { semesterName, requestsOpen: req.body.requestsOpen };
  });
  res.json(allocation);
}

export async function listRequests(req, res) {
  res.json(await query(`${REQUEST_SELECT} ORDER BY FIELD(r.Status,'Pending','Approved','Rejected'), u.Name,
    highestGpa IS NULL, highestGpa DESC, r.RequestedAt, r.RequestID`));
}

async function assertUnfinished(conn, groupId) {
  const [[project]] = await conn.query('SELECT Status FROM graduation_project WHERE GroupID=? LOCK IN SHARE MODE', [groupId]);
  if (['Completed', 'Archived'].includes(project?.Status)) throw new HttpError(409, 'This project is finished. Contact the administrator.');
}

export async function requestSupervisor(req, res) {
  requireFields(req.body, { supervisorId: 'Supervisor' });
  const supervisorId = toInt(req.body.supervisorId, 'Supervisor', { min: 1 });
  const result = await withTransaction(async (conn) => {
    const allocation = await lockAllocation(conn);
    const [[member]] = await conn.query('SELECT GroupID FROM student WHERE StudentID=? AND UserID=? FOR UPDATE', [req.user.studentId, req.user.id]);
    if (!member?.GroupID) throw new HttpError(400, 'The administrator must add you to a group first.');
    const [[group]] = await conn.query('SELECT GroupID,GroupName,SupervisorID FROM project_group WHERE GroupID=? FOR UPDATE', [member.GroupID]);
    if (!group) throw new HttpError(404, 'Group not found');
    if (group.SupervisorID) throw new HttpError(409, 'Your supervisor was assigned by the administrator. Students cannot change it.');
    if (!allocation.requestsOpen) throw new HttpError(409, 'Supervisor requests are closed.');
    await assertUnfinished(conn, group.GroupID);
    const [[supervisor]] = await conn.query(
      `SELECT sp.SupervisorID,sp.NumberOfGroups,sp.IsAvailable,u.IsActive FROM supervisor sp
       JOIN \`user\` u ON u.UserID=sp.UserID WHERE sp.SupervisorID=? FOR UPDATE`, [supervisorId]);
    if (!supervisor || !supervisor.IsActive) throw new HttpError(404, 'Supervisor not found');
    if (!supervisor.IsAvailable) throw new HttpError(409, 'This supervisor is not accepting requests.');
    const [[count]] = await conn.query('SELECT COUNT(*) AS total FROM project_group WHERE SupervisorID=?', [supervisorId]);
    if (count.total >= supervisor.NumberOfGroups) throw new HttpError(409, 'This supervisor has no free places.');
    const [[existing]] = await conn.query('SELECT SupervisorID,Status,SemesterName FROM supervisor_request WHERE GroupID=?', [group.GroupID]);
    if (existing?.SupervisorID === supervisorId && existing.Status === 'Pending' && existing.SemesterName === allocation.semesterName) return { group, changed: false };
    // A changed choice gets a new identity, so a stale admin review cannot approve a
    // different supervisor or semester than the request the administrator inspected.
    await conn.query('DELETE FROM supervisor_request WHERE GroupID=?', [group.GroupID]);
    await conn.query(
      'INSERT INTO supervisor_request (GroupID,SupervisorID,RequestedByUserID,SemesterName) VALUES (?,?,?,?)',
      [group.GroupID, supervisorId, req.user.id, allocation.semesterName]);
    return { group, changed: true };
  });
  if (result.changed) {
    const admins = await query("SELECT UserID FROM `user` WHERE Role='Administrator' AND IsActive=1");
    await notify(admins.map(a => a.UserID), { type:'System', title:`Supervisor request from ${result.group.GroupName}`, message:'Review the request after closing the semester request period.', link:'/supervisors' });
  }
  const choice = await studentSupervisorChoice({ ...req.user, groupId: result.group.GroupID });
  res.json({ message:'Your group’s request has been sent to the administrator. No supervisor has been assigned yet.', request: choice.request });
}

export async function approveRequest(req, res) {
  const id = toInt(req.params.id, 'Request id', { min: 1 });
  const approved = await withTransaction(async (conn) => {
    const allocation = await lockAllocation(conn);
    if (allocation.requestsOpen) throw new HttpError(409, 'Close the request period before assigning supervisors.');
    const [[request]] = await conn.query('SELECT * FROM supervisor_request WHERE RequestID=? FOR UPDATE', [id]);
    if (!request) throw new HttpError(404, 'Request not found');
    if (request.Status !== 'Pending') throw new HttpError(409, 'This request has already been reviewed.');
    if (request.SemesterName !== allocation.semesterName) throw new HttpError(409, 'This request belongs to a different semester.');
    const [[group]] = await conn.query('SELECT GroupID,GroupName,SupervisorID FROM project_group WHERE GroupID=? FOR UPDATE', [request.GroupID]);
    if (!group || group.SupervisorID) throw new HttpError(409, 'This group already has a supervisor.');
    await assertUnfinished(conn, group.GroupID);
    const [[supervisor]] = await conn.query(
      `SELECT sp.*,u.Name,u.IsActive FROM supervisor sp JOIN \`user\` u ON u.UserID=sp.UserID WHERE sp.SupervisorID=? FOR UPDATE`, [request.SupervisorID]);
    if (!supervisor || !supervisor.IsActive || !supervisor.IsAvailable) throw new HttpError(409, 'This supervisor is not available.');
    // Keep the GPA comparison stable through assignment, including concurrent GPA edits.
    // Acquire these locks before the first snapshot read in this transaction.
    await conn.query(`SELECT s.StudentID FROM student s JOIN \`user\` u ON u.UserID=s.UserID
      JOIN supervisor_request r ON r.GroupID=s.GroupID WHERE r.SupervisorID=? AND r.Status='Pending' FOR UPDATE`, [request.SupervisorID]);
    const [[count]] = await conn.query('SELECT COUNT(*) AS total FROM project_group WHERE SupervisorID=?', [request.SupervisorID]);
    if (count.total >= supervisor.NumberOfGroups) throw new HttpError(409, 'This supervisor has no free places.');
    const [contenders] = await conn.query(`${REQUEST_SELECT} WHERE r.SupervisorID=? AND r.Status='Pending' AND g.SupervisorID IS NULL`, [request.SupervisorID]);
    if (contenders.some(r => !r.memberCount || r.missingGpaCount || r.highestGpa === null)) {
      throw new HttpError(409, 'Set a valid GPA out of 4 for every active member of the competing groups before approval.');
    }
    const selected = contenders.find(r => r.id === id);
    if (!selected || contenders.some(r => r.highestGpa > selected.highestGpa)) {
      throw new HttpError(409, 'A competing group has a higher member GPA. Review the highest-ranked group first.');
    }
    await conn.query('UPDATE project_group SET SupervisorID=? WHERE GroupID=?', [request.SupervisorID, group.GroupID]);
    await conn.query("UPDATE supervisor_request SET Status='Approved',ReviewedByUserID=?,ReviewedAt=UTC_TIMESTAMP() WHERE RequestID=?", [req.user.id, id]);
    return { group, supervisor };
  });
  const students = await getGroupUserIds(approved.group.GroupID, { supervisor:false });
  await notify([...students, approved.supervisor.UserID], { type:'System', title:`Supervisor assigned to ${approved.group.GroupName}`, message:`The administrator assigned ${approved.supervisor.Name}.`, link:`/groups/${approved.group.GroupID}` });
  await refreshUserRooms(approved.supervisor.UserID);
  // An examiner's Staff channel becomes available once a supervisor is assigned.
  const examiners = await getGroupUserIds(approved.group.GroupID, { students:false, supervisor:false, examiner:true });
  for (const userId of examiners) await refreshUserRooms(userId);
  res.json({ message:'The supervisor request was approved and the assignment is now final for students.' });
}

export async function rejectRequest(req, res) {
  const id = toInt(req.params.id, 'Request id', { min: 1 });
  const groupId = await withTransaction(async (conn) => {
    await lockAllocation(conn);
    const [[request]] = await conn.query('SELECT GroupID,Status FROM supervisor_request WHERE RequestID=? FOR UPDATE', [id]);
    if (!request) throw new HttpError(404, 'Request not found');
    if (request.Status !== 'Pending') throw new HttpError(409, 'This request has already been reviewed.');
    await conn.query("UPDATE supervisor_request SET Status='Rejected',ReviewedByUserID=?,ReviewedAt=UTC_TIMESTAMP() WHERE RequestID=?", [req.user.id,id]);
    return request.GroupID;
  });
  await notify(await getGroupUserIds(groupId, { supervisor:false }), { type:'System', title:'Supervisor request was not approved', message:'Contact the administrator about your group’s assignment.', link:'/supervisors' });
  res.json({ message:'The request was rejected. The group’s assignment was not changed.' });
}
