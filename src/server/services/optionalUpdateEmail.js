import { query } from '../config/db.js';
import { config } from '../config/env.js';
import { HttpError } from '../utils/HttpError.js';
import { isEmail } from '../utils/validate.js';
import { getGroupUserIds } from './access.js';
import { isEmailConfigured, sendEmail } from './email.js';
import { STAFF_CHAT_MEMBERSHIP } from './staffChat.js';

const STAFF_ROLES = ['Administrator', 'Supervisor', 'Examiner'];
const STUDENT_AUDIENCES = ['members', 'members-supervisor'];
const SEND_BATCH_SIZE = 10;

export function readEmailOptions(req) {
  let { sendEmailAnnouncement, emailAudience: audience } = req.body ?? {};
  if (typeof sendEmailAnnouncement === 'string' && req.is('multipart/form-data')) {
    if (sendEmailAnnouncement === 'true') sendEmailAnnouncement = true;
    if (sendEmailAnnouncement === 'false') sendEmailAnnouncement = false;
  }
  if (sendEmailAnnouncement !== undefined && typeof sendEmailAnnouncement !== 'boolean') {
    throw new HttpError(400, 'Send email announcement must be a boolean.', { field: 'sendEmailAnnouncement' });
  }
  if (!sendEmailAnnouncement) {
    if (audience !== undefined) throw new HttpError(400, 'Enable the email announcement before choosing its audience.');
    return { enabled: false, audience: null };
  }

  if (req.user?.role === 'Student') {
    if (!STUDENT_AUDIENCES.includes(audience)) throw new HttpError(400, 'Choose who should receive the email announcement.');
  } else if (!STAFF_ROLES.includes(req.user?.role)) {
    throw new HttpError(403, 'You do not have permission to send an email announcement.');
  } else if (audience !== undefined) {
    throw new HttpError(400, 'The email announcement uses the recipients of this update.');
  }
  return { enabled: true, audience: audience ?? null };
}

async function resolveAudience(actor, choice, groupId, recipientIds) {
  if (actor.role === 'Student') {
    if (!groupId || !STUDENT_AUDIENCES.includes(choice.audience)) return [];
    const [membership] = await query(
      `SELECT 1 FROM student s JOIN \`user\` u ON u.UserID = s.UserID
        WHERE s.UserID = ? AND s.GroupID = ? AND u.IsActive = 1 AND u.Role = 'Student'`,
      [actor.id, groupId]
    );
    if (!membership) return [];
    return getGroupUserIds(groupId, { supervisor: choice.audience === 'members-supervisor' });
  }
  if (!STAFF_ROLES.includes(actor.role)) return [];
  const recipients = Array.isArray(recipientIds) ? recipientIds : groupId ? await getGroupUserIds(groupId) : [];
  return [...recipients, actor.id];
}

export async function sendOptionalUpdateEmail({ actor, choice, groupId, recipientIds, subject, text, link, staffChat = false }) {
  if (choice?.enabled !== true) return null;
  const summary = { sent: 0, failed: 0, skipped: 0 };
  let ids = [];
  try {
    const audience = await resolveAudience(actor, choice, groupId, recipientIds);
    ids = [...new Set(audience.map(Number))].filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) return summary;
    if (!isEmailConfigured()) return { ...summary, skipped: ids.length };

    const studentScope = actor.role === 'Student' ? "AND Role <> 'Administrator'" : '';
    const recipients = staffChat
      ? await query(
        `SELECT u.Email FROM ${STAFF_CHAT_MEMBERSHIP} staff JOIN \`user\` u ON u.UserID = staff.UserID
          WHERE staff.GroupID = ? AND staff.UserID IN (?) AND EXISTS (
            SELECT 1 FROM ${STAFF_CHAT_MEMBERSHIP} sender WHERE sender.GroupID = ? AND sender.UserID = ?
          )`,
        [groupId, ids, groupId, actor.id]
      )
      : await query(`SELECT Email FROM \`user\` WHERE UserID IN (?) AND IsActive = 1 ${studentScope}`, [ids]);
    const addresses = recipients.map(({ Email }) => Email.trim()).filter((email) => isEmail(email) && !/[<>,;:"()[\]\\]/.test(email));
    const cleanSubject = subject.replace(/\s+/g, ' ').trim();
    const body = link ? `${text}\n\nOpen GPMP: ${config.clientUrl.replace(/\/+$/, '')}${link}` : text;
    summary.skipped = ids.length - addresses.length;
    for (let offset = 0; offset < addresses.length; offset += SEND_BATCH_SIZE) {
      const batch = addresses.slice(offset, offset + SEND_BATCH_SIZE);
      const results = await Promise.allSettled(batch.map((to) => sendEmail({ to, subject: cleanSubject, text: body })));
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value?.sent) summary.sent += 1;
        else if (result.status === 'fulfilled' && result.value?.preview) summary.skipped += 1;
        else summary.failed += 1;
      }
    }
    return summary;
  } catch (error) {
    console.error('[update email] Could not send announcement:', error.message);
    return { ...summary, failed: Math.max(1, ids.length - summary.sent - summary.skipped) };
  }
}
