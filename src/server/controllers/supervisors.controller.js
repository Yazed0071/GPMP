// Supervisors list and supervisor selection (FR-5, UC11 Choose Supervisor).
// Students request supervisors; only administrators assign them and manage
// each supervisor's availability, maximum number of groups and department.

import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/HttpError.js';
import { toInt, toBool, trimOrNull, checkMaxLength } from '../utils/validate.js';
import { studentSupervisorChoice, lockAllocation } from '../services/supervisorAllocation.js';

const SUPERVISOR_SELECT = `
  SELECT sp.SupervisorID AS id, sp.UserID AS userId, u.Name AS name, u.Email AS email,
         sp.SupervisorDepartment AS department, sp.NumberOfGroups AS numberOfGroups,
         sp.IsAvailable AS isAvailable, u.IsActive AS isActive,
         (SELECT COUNT(*) FROM project_group g WHERE g.SupervisorID = sp.SupervisorID) AS currentGroups
    FROM supervisor sp
    JOIN \`user\` u ON u.UserID = sp.UserID`;

// ---------------------------------------------------------------------
// Helpers (countSupervisorGroups is also used by the groups controller)
// ---------------------------------------------------------------------

// Turns a row into the API shape. currentSupervisorId marks the student's current choice.
function toSupervisor(row, currentSupervisorId = null) {
  const isAvailable = Boolean(row.isAvailable);
  const isActive = Boolean(row.isActive);
  const hasCapacity = row.currentGroups < row.numberOfGroups;
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    email: row.email,
    department: row.department,
    numberOfGroups: row.numberOfGroups, // the maximum number of groups
    currentGroups: row.currentGroups,
    isAvailable,
    isActive,
    hasCapacity,
    canBeChosen: isActive && isAvailable && hasCapacity,
    isCurrent: row.id === currentSupervisorId,
  };
}

async function findSupervisor(supervisorId) {
  const rows = await query(`${SUPERVISOR_SELECT} WHERE sp.SupervisorID = ?`, [supervisorId]);
  return rows[0] || null;
}

/**
 * How many groups a supervisor has. excludeGroupId leaves one group out of the count
 * (used when an existing group is edited and keeps its supervisor).
 */
export async function countSupervisorGroups(supervisorId, excludeGroupId = null) {
  const rows = await query(
    'SELECT COUNT(*) AS total FROM project_group WHERE SupervisorID = ? AND GroupID <> ?',
    [supervisorId, excludeGroupId || 0]
  );
  return rows[0].total;
}

// ---------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------

/**
 * GET /api/supervisors
 * Every supervisor with their capacity (e.g. 2 of 3 groups) and availability.
 * Administrators also see deactivated accounts; students see which one is their current choice.
 */
export async function listSupervisors(req, res) {
  const isAdmin = req.user.role === 'Administrator';
  const where = isAdmin ? '' : 'WHERE u.IsActive = 1';
  const rows = await query(`${SUPERVISOR_SELECT} ${where} ORDER BY u.Name`);

  let currentSupervisorId = null;
  let requestedSupervisorId = null;
  if (req.user.role === 'Student') {
    const choice = await studentSupervisorChoice(req.user);
    currentSupervisorId = choice.supervisorId;
    requestedSupervisorId = choice.request?.status === 'Pending' ? choice.request.supervisorId : null;
  }

  res.json(rows.map((row) => ({ ...toSupervisor(row, currentSupervisorId), isRequested: row.id === requestedSupervisorId })));
}

/**
 * GET /api/supervisors/my-choice   (Student)
 * { groupId, groupName, supervisorId, canChange, message } for the supervisor selection page.
 */
export async function getMyChoice(req, res) {
  res.json(await studentSupervisorChoice(req.user));
}

export { requestSupervisor as chooseSupervisor } from './supervisor-requests.controller.js';

/**
 * PATCH /api/supervisors/:id  { numberOfGroups?, isAvailable?, department? }   (Administrator)
 * FR-5: the administrator manages the list of available supervisors.
 */
export async function updateSupervisor(req, res) {
  const supervisorId = toInt(req.params.id, 'Supervisor id');
  const current = await findSupervisor(supervisorId);
  if (!current) throw new HttpError(404, 'Supervisor not found');

  // Only the fields that were sent are changed
  const changes = [];
  const params = [];

  if (req.body.numberOfGroups !== undefined) {
    const max = toInt(req.body.numberOfGroups, 'Maximum number of groups', { min: 1, max: 20 });
    if (max < current.currentGroups) {
      throw new HttpError(
        400,
        `${current.name} already supervises ${current.currentGroups} groups, so the maximum cannot be lower than ${current.currentGroups}.`
      );
    }
    changes.push('NumberOfGroups = ?');
    params.push(max);
  }

  if (req.body.isAvailable !== undefined) {
    changes.push('IsAvailable = ?');
    params.push(toBool(req.body.isAvailable) ? 1 : 0);
  }

  if (req.body.department !== undefined) {
    const department = trimOrNull(req.body.department);
    checkMaxLength(department, 100, 'Department');
    changes.push('SupervisorDepartment = ?');
    params.push(department);
  }

  if (changes.length === 0) throw new HttpError(400, 'Nothing to update.');

  // The column names come from the fixed list above, never from the user
  await withTransaction(async (conn) => {
    await lockAllocation(conn);
    if (req.body.numberOfGroups !== undefined) {
      const [[count]] = await conn.query('SELECT COUNT(*) AS total FROM project_group WHERE SupervisorID=?', [supervisorId]);
      if (Number(req.body.numberOfGroups) < count.total) throw new HttpError(409, 'The maximum cannot be lower than the number of assigned groups.');
    }
    await conn.query(`UPDATE supervisor SET ${changes.join(', ')} WHERE SupervisorID = ?`, [...params, supervisorId]);
  });

  res.json(toSupervisor(await findSupervisor(supervisorId)));
}
