import { translateCurrent } from '../i18n/locale.js';
import { plural } from './format.js';

export function emailPayload(value) {
  if (value === 'default') return { sendEmailAnnouncement: true };
  if (value === 'members' || value === 'members-supervisor') {
    return { sendEmailAnnouncement: true, emailAudience: value };
  }
  return {};
}

export function emailResultMessage(summary) {
  if (!summary) return null;
  const { sent, failed, skipped } = summary;
  if (!sent && !failed && !skipped) return translateCurrent('There were no eligible recipients for the email announcement.');
  const sentMessage = sent > 0 ? translateCurrent('Email sent to {count}.', { count: plural(sent, 'recipient') }) : '';
  const unsent = failed + skipped;
  const unsentMessage = unsent > 0 ? translateCurrent('{count} could not be sent.', { count: plural(unsent, 'email') }) : '';
  return [sentMessage, unsentMessage].filter(Boolean).join(' ');
}
