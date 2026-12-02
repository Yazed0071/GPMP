import { query } from '../config/db.js';

// The legacy column remains a primary examiner during rolling upgrades. Unioning it
// with the assignment table also keeps older seed data usable without duplicates.
export const GROUP_EXAMINER_MEMBERSHIP = `(SELECT GroupID, ExaminerID FROM group_examiner
  UNION SELECT GroupID, ExaminerID FROM project_group WHERE ExaminerID IS NOT NULL)`;

export async function getExaminersByGroup(groupIds, conn = null) {
  const result = new Map();
  if (!groupIds.length) return result;
  const sql = `SELECT ge.GroupID AS groupId, e.ExaminerID AS id, e.UserID AS userId,
    u.Name AS name, u.Email AS email, e.ExaminerDepartment AS department, u.IsActive AS isActive
    FROM ${GROUP_EXAMINER_MEMBERSHIP} ge
    JOIN examiner e ON e.ExaminerID = ge.ExaminerID
    JOIN \`user\` u ON u.UserID = e.UserID
    WHERE ge.GroupID IN (?) ORDER BY u.Name, e.ExaminerID`;
  const rows = conn ? (await conn.query(sql, [groupIds]))[0] : await query(sql, [groupIds]);
  for (const { groupId, ...person } of rows) {
    if (!result.has(groupId)) result.set(groupId, []);
    result.get(groupId).push({ ...person, isActive: Boolean(person.isActive) });
  }
  return result;
}

export async function getGroupExaminers(groupId, conn = null) {
  return (await getExaminersByGroup([groupId], conn)).get(groupId) || [];
}

export async function withGroupExaminers(rows) {
  const byGroup = await getExaminersByGroup(rows.map(row => row.id));
  return rows.map(row => {
    const examiners = byGroup.get(row.id) || [];
    return { ...row, examiners, examinerName: examiners.map(e => e.name).join(', ') || null };
  });
}
