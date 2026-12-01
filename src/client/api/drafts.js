import { api, downloadFile } from './client.js';

const pathFor = (kind, contextId) => `/drafts/${kind}/${contextId}`;

export const getDraft = (kind, contextId) => api.get(pathFor(kind, contextId));

export function saveDraft(kind, contextId, data, version, files = [], retainFileIds = [], id) {
  if (kind !== 'submission') return api.put(pathFor(kind, contextId), { data, version, id });
  const form = new FormData();
  form.append('data', JSON.stringify(data));
  form.append('version', String(version));
  if (id) form.append('id', String(id));
  form.append('retainFileIds', JSON.stringify(retainFileIds));
  files.forEach((file) => form.append('files', file));
  return api.upload(pathFor(kind, contextId), form, 'PUT');
}

export const deleteDraft = (kind, contextId, draft) =>
  api.del(`${pathFor(kind, contextId)}?version=${draft.version}&id=${draft.id}`);

export const downloadDraftFile = (taskId, file) =>
  downloadFile(`${pathFor('submission', taskId)}/files/${file.id}`, file.fileName);
