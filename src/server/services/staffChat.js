import { query } from '../config/db.js';
import { GROUP_EXAMINER_MEMBERSHIP } from './groupExaminers.js';

export const STAFF_CHAT_MEMBERSHIP = `(SELECT assignments.GroupID, u.UserID, u.Name, u.Role
  FROM (
    SELECT g.GroupID, s.UserID, 'Supervisor' AS Role
    FROM project_group g JOIN supervisor s ON s.SupervisorID = g.SupervisorID
    UNION ALL
    SELECT ge.GroupID, e.UserID, 'Examiner' AS Role
    FROM ${GROUP_EXAMINER_MEMBERSHIP} ge JOIN examiner e ON e.ExaminerID = ge.ExaminerID
  ) assignments
  JOIN \`user\` u ON u.UserID = assignments.UserID AND u.Role = assignments.Role AND u.IsActive = 1
  LEFT JOIN app_owner o ON o.UserID = u.UserID
  WHERE o.UserID IS NULL)`;

export function getStaffChatChannels(user, read = query) {
  if (user.isOwner || !['Supervisor', 'Examiner'].includes(user.role)) return [];
  return read(
    `SELECT g.GroupID AS groupId, g.GroupName AS groupName, 'Staff' AS channel
       FROM ${STAFF_CHAT_MEMBERSHIP} staff JOIN project_group g ON g.GroupID = staff.GroupID
      WHERE staff.UserID = ? ORDER BY g.GroupName`,
    [user.id]
  );
}

export function getStaffChatMembers(groupIds, read = query) {
  if (groupIds.length === 0) return [];
  return read(
    `SELECT GroupID AS groupId, UserID AS id, Name AS name, Role AS role
       FROM ${STAFF_CHAT_MEMBERSHIP} staff WHERE GroupID IN (?)`,
    [groupIds]
  );
}
