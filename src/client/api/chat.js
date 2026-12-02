import { api, downloadFile } from './client.js';

// Number of messages loaded per page (must match the backend default)
export const CHAT_PAGE_SIZE = 50;

// [{ groupId, groupName, channel, label, members, lastMessage, unreadCount }]
export const getChannels = () => api.get('/chat/channels');

// { count } - all unread chat messages of the user
export const getChatUnreadCount = () => api.get('/chat/unread-count');

// Messages of one channel, oldest first. Pass `before` (a message id) to load older ones.
export const getMessages = ({ groupId, channel, before, limit = CHAT_PAGE_SIZE }) =>
  api.get('/chat/messages', { groupId, channel, before, limit });

export function sendMessage({ groupId, channel, text, files = [], email = {} }) {
  if (!files.length) return api.post('/chat/messages', { groupId, channel, text, ...email });
  const form = new FormData();
  form.set('text', text);
  for (const [key, value] of Object.entries(email)) form.set(key, String(value));
  for (const file of files) form.append('files', file);
  return api.upload(`/chat/messages?${new URLSearchParams({ groupId, channel })}`, form);
}

export const editMessage = (id, text, email) => api.patch(`/chat/messages/${id}`, { text, ...email });

const attachmentPath = (id) => `/chat/attachments/${id}/download`;
export const previewChatAttachment = (id) => api.download(attachmentPath(id));
export const downloadChatAttachment = ({ id, fileName }) => downloadFile(attachmentPath(id), fileName);

export const deleteMessage = (id) => api.del(`/chat/messages/${id}`);

// Marks the message notifications of a channel as read (called when the channel is opened)
export const markChannelRead = ({ groupId, channel }) => api.patch('/chat/read', { groupId, channel });
