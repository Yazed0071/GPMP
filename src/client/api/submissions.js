import { api } from './client.js';

// Sends the work for a task: up to 5 files and/or a link, plus optional notes.
// The field name "files" must match the backend upload middleware.
export function createSubmission({ taskId, files = [], source = '', notes = '', draftId, draftVersion, retainFileIds = [],
  sendEmailAnnouncement, emailAudience }) {
  const form = new FormData();
  form.append('taskId', String(taskId));
  if (draftId) {
    form.append('draftId', String(draftId));
    form.append('draftVersion', String(draftVersion));
    form.append('retainFileIds', JSON.stringify(retainFileIds));
  }
  if (source.trim()) form.append('source', source.trim());
  if (notes.trim()) form.append('notes', notes.trim());
  if (sendEmailAnnouncement !== undefined) form.append('sendEmailAnnouncement', String(sendEmailAnnouncement));
  if (emailAudience !== undefined) form.append('emailAudience', emailAudience);
  files.forEach((file) => form.append('files', file));
  return api.upload('/submissions', form);
}
