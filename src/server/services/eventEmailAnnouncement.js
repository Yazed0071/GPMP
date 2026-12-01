import { query } from '../config/db.js';
import { config } from '../config/env.js';
import { isEmailConfigured, sendEmail } from './email.js';
import { calendarLinkFor, formatEventTime } from './reminders.js';

export async function sendEventEmailAnnouncement(event, userIds) {
  const summary = { sent: 0, failed: 0, skipped: 0 };
  if (userIds.length === 0) return summary;
  if (!isEmailConfigured()) return { ...summary, skipped: userIds.length };

  try {
    const recipients = await query('SELECT Email FROM `user` WHERE UserID IN (?) AND IsActive = 1', [userIds]);
    const subject = `GPMP: New ${event.type.toLowerCase()} · ${event.title.replace(/\s+/g, ' ')}`;
    const calendarUrl = `${config.clientUrl.replace(/\/+$/, '')}${calendarLinkFor(event.groupId, event.eventDate)}`;
    const text = [
      event.title,
      `Group: ${event.groupName}`,
      `Starts: ${formatEventTime(event.eventDate)} (${config.timeZone})`,
      event.endDate && `Ends: ${formatEventTime(event.endDate)} (${config.timeZone})`,
      event.location && `Location: ${event.location}`,
      event.description && `\n${event.description}`,
      `\nOpen the group calendar: ${calendarUrl}`,
    ].filter(Boolean).join('\n');

    const results = await Promise.allSettled(recipients.map(({ Email }) => sendEmail({ to: Email, subject, text })));
    summary.skipped = userIds.length - recipients.length;
    for (const result of results) {
      if (result.status === 'fulfilled' && result.value.sent) summary.sent += 1;
      else if (result.status === 'fulfilled' && result.value.preview) summary.skipped += 1;
      else summary.failed += 1;
    }
    return summary;
  } catch (error) {
    console.error(`[calendar email] Could not prepare announcement for event ${event.id}:`, error.message);
    return { ...summary, failed: userIds.length };
  }
}
