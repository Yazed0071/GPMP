import fs from 'node:fs/promises';
import path from 'node:path';
import { query, withTransaction } from '../config/db.js';
import { getFileInfo, uploadChatFiles } from '../middleware/upload.js';
import { HttpError } from '../utils/HttpError.js';
import { imageInfo } from '../utils/imageInfo.js';
import { getUploadPath, storedFileExists } from '../utils/paths.js';
import { requireFields, oneOf, toInt, checkMaxLength } from '../utils/validate.js';
import { getGroupUserIds } from '../services/access.js';
import { getStaffChatChannels, getStaffChatMembers } from '../services/staffChat.js';
import { notify } from '../services/notify.js';
import { readEmailOptions, sendOptionalUpdateEmail } from '../services/optionalUpdateEmail.js';
import { emitToRoom, emitToUser } from '../socket.js';
import { emitNotificationSync, VISIBLE_NOTIFICATION_SQL } from './notifications.controller.js';
import { lockGroupRow, removeStoredFiles } from './files.controller.js';

const CHANNEL_ROLES = { Group: ['Supervisor', 'Student'], Students: ['Student'], Staff: ['Supervisor', 'Examiner'] };
const CHANNELS = Object.keys(CHANNEL_ROLES);
const CHANNEL_TITLES = { Group: 'Group chat', Students: 'Students only', Staff: 'Supervisor & Examiners' };
const MAX_MESSAGE_LENGTH = 2000;
const PAGE_SIZE = 50;
const DOWNLOAD_MIME = 'application/octet-stream';
const CHAT_FORM_FIELDS = new Set(['text', 'sendEmailAnnouncement', 'emailAudience']);
const IMAGE_TYPES = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'], ['.webp', 'image/webp'],
]);

// SELECT list that turns a chat_message row (joined with its sender) into the API shape
const MESSAGE_COLUMNS = `
  m.ChatID AS id, m.GroupID AS groupId, m.MsgType AS channel, m.MessageText AS text, m.MsgDate AS date,
  m.EditedAt AS editedAt, m.SenderUserID AS senderId, u.Name AS senderName, u.Role AS senderRole`;

// Small helpers

// Cuts text to a column size (notification Title 200, Message 500)
function cut(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// { ...row } -> { id, groupId, channel, text, date, sender: { id, name, role } }
function formatMessage(row, attachments = []) {
  return {
    id: row.id,
    groupId: row.groupId,
    channel: row.channel,
    text: row.text,
    date: row.date,
    editedAt: row.editedAt,
    attachments,
    sender: { id: row.senderId, name: row.senderName || 'Former user', role: row.senderRole || null },
  };
}

async function getAttachmentsByMessage(messageIds, read = query) {
  const attachments = new Map();
  if (messageIds.length === 0) return attachments;
  const rows = await read(
    `SELECT ChatID AS messageId, AttachmentID AS id, FileName AS fileName, FileSize AS fileSize, MimeType AS mimeType
       FROM chat_attachment WHERE ChatID IN (?) ORDER BY AttachmentID`,
    [messageIds]
  );
  for (const { messageId, ...attachment } of rows) {
    if (!attachments.has(messageId)) attachments.set(messageId, []);
    attachments.get(messageId).push(attachment);
  }
  return attachments;
}

async function getAttachmentInfo(file) {
  const stored = getFileInfo(file);
  const expectedMime = IMAGE_TYPES.get(path.extname(stored.filePath));
  if (!expectedMime) return { ...stored, mimeType: DOWNLOAD_MIME };

  const bytes = await fs.readFile(getUploadPath(stored.filePath));
  const gif = bytes.length > 13 && ['GIF87a', 'GIF89a'].includes(bytes.toString('latin1', 0, 6));
  const info = gif
    ? { mime: 'image/gif', width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }
    : imageInfo(bytes);
  if (info?.mime !== expectedMime || !info.width || !info.height) {
    throw new HttpError(400, `The image ${stored.fileName} is invalid. Please choose another file.`);
  }

  const mimeType = info.width * info.height <= 40_000_000 ? info.mime : DOWNLOAD_MIME;
  return { ...stored, mimeType };
}

// Socket.IO room of a channel (the rooms are joined in socket.js)
function roomFor(groupId, channel) {
  return `${channel.toLowerCase()}:${groupId}`;
}

async function emitChatEvent(groupId, channel, event, message) {
  try {
    // Membership updates and socket room refreshes can be separated by notification work.
    const members = channel === 'Group' ? undefined : await getChannelMemberIds(groupId, channel);
    emitToRoom(roomFor(groupId, channel), event, message, members);
  } catch (err) {
    console.error('[chat] Could not deliver live message event:', err.message);
  }
}

function channelLabel(groupName, channel) {
  return `${groupName} - ${CHANNEL_TITLES[channel]}`;
}

// The page link of a channel. Message notifications use it, so it also identifies them.
function channelLink(groupId, channel) {
  return `/chat?groupId=${groupId}&channel=${channel}`;
}

async function getChannelRecipients(actor, groupId, channel, read) {
  const members = channel === 'Staff'
    ? await getStaffChatMembers([groupId], read)
    : await getMembersOfGroups([groupId], read);
  return members.filter((member) => member.id !== actor.id && CHANNEL_ROLES[channel].includes(member.role))
    .map((member) => member.id);
}

function announceChatUpdate(actor, choice, message, recipientIds, edited = false) {
  const files = message.attachments.map(({ fileName }) => fileName).join(', ');
  const action = edited ? 'edited a chat message' : 'sent a chat message';
  return sendOptionalUpdateEmail({
    actor, choice, groupId: message.groupId, recipientIds, staffChat: message.channel === 'Staff',
    subject: edited ? 'Edited GPMP chat message' : 'New GPMP chat message',
    text: [`${actor.name} ${action}.`, message.text, files && `Attachments: ${files}`].filter(Boolean).join('\n\n'),
    link: channelLink(message.groupId, message.channel),
  });
}

function readChatEmailOptions(req, channel) {
  const choice = readEmailOptions(req);
  if (channel === 'Students' && choice.audience === 'members-supervisor') {
    throw new HttpError(400, 'Only student group members can receive emails from this chat.');
  }
  return choice;
}

// A link without an explicit channel opens Group chat.
function linksForChannel(groupId, channel) {
  const links = [
    channelLink(groupId, channel),
    `/chat?channel=${channel}&groupId=${groupId}`,
  ];
  if (channel === 'Group') {
    links.push(`/chat?groupId=${groupId}`);
  }
  return links;
}

// Title of a (collapsed) message notification: "New message in ..." or "3 new messages in ..."
function notificationTitle(count, label) {
  return count === 1 ? `New message in ${label}` : `${count} new messages in ${label}`;
}

// Reads the number back from such a title ("3 new messages in ..." -> 3, anything else -> 1)
function countFromTitle(title) {
  const match = /^(\d+) new messages/.exec(title || '');
  return match ? Number(match[1]) : 1;
}

// Channel membership

/* The channels the user belongs to: [{ groupId, groupName, channel }], ordered by group name.
 * Student    -> the Group and Students channels of their own group
 * Supervisor -> Group and Staff channels of the groups they supervise
 * Examiner   -> Staff channels of their assigned groups */
async function getUserChannels(user, read = query) {
  if (user.role === 'Student') {
    if (!user.groupId) return [];
    const groups = await read(
      `SELECT g.GroupID AS groupId, g.GroupName AS groupName
         FROM project_group g JOIN student s ON s.GroupID = g.GroupID
         JOIN \`user\` u ON u.UserID = s.UserID WHERE u.UserID = ? AND u.IsActive = 1`,
      [user.id]
    );
    return groups.flatMap((g) => ['Group', 'Students'].map((channel) => ({ ...g, channel })));
  }

  if (user.role === 'Supervisor') {
    const groups = await read(
      `SELECT GroupID AS groupId, GroupName AS groupName
         FROM project_group WHERE SupervisorID = ? ORDER BY GroupName`,
      [user.supervisorId]
    );
    const staff = await getStaffChatChannels(user, read);
    return [...groups.map((g) => ({ ...g, channel: 'Group' })), ...staff];
  }

  return getStaffChatChannels(user, read);
}

/* Checks the groupId + channel sent by the client and that the user is a member of that channel.
 * Returns { groupId, groupName, channel }. Throws 400 (bad input), 404 (no such group) or
 * 403. */
export async function assertChannelMember(user, groupIdValue, channelValue, read = query) {
  requireFields({ groupId: groupIdValue, channel: channelValue }, { groupId: 'Group', channel: 'Channel' });
  const groupId = toInt(groupIdValue, 'Group id', { min: 1 });
  const channel = oneOf(channelValue, CHANNELS, 'Channel');

  const channels = await getUserChannels(user, read);
  const found = channels.find((c) => c.groupId === groupId && c.channel === channel);
  if (found) return found;

  const groups = await read('SELECT 1 FROM project_group WHERE GroupID = ?', [groupId]);
  if (groups.length === 0) throw new HttpError(404, 'Group not found');
  throw new HttpError(403, 'You do not have access to this chat.');
}

// UserIDs of the (active) members of a channel
async function getChannelMemberIds(groupId, channel) {
  if (channel === 'Staff') return (await getStaffChatMembers([groupId])).map(({ id }) => id);
  return getGroupUserIds(groupId, { supervisor: channel === 'Group' });
}

async function emitChatNotification(userId, event, data, groupId, channel) {
  if (channel === 'Staff' && !(await getChannelMemberIds(groupId, channel)).includes(userId)) return;
  emitToUser(userId, event, data);
}

// Members of several groups with their names: [{ groupId, id, name, role }]
async function getMembersOfGroups(groupIds, read = query) {
  return read(
    `SELECT s.GroupID AS groupId, u.UserID AS id, u.Name AS name, u.Role AS role
       FROM student s JOIN \`user\` u ON u.UserID = s.UserID
      WHERE s.GroupID IN (?) AND u.IsActive = 1
     UNION ALL
     SELECT g.GroupID, u.UserID, u.Name, u.Role
       FROM project_group g
       JOIN supervisor sp ON sp.SupervisorID = g.SupervisorID
       JOIN \`user\` u ON u.UserID = sp.UserID
      WHERE g.GroupID IN (?) AND u.IsActive = 1`,
    [groupIds, groupIds]
  );
}

// Message notifications

/* Unread message counts of the user per channel, as a Map "groupId:channel" -> number.
 * Each unread 'Message' notification stands for the number of messages in its title. */
async function getUnreadCounts(user, channels) {
  const counts = new Map();
  if (channels.length === 0) return counts;

  const unread = await query(
    `SELECT Link AS link, Title AS title FROM notification n
      WHERE UserID = ? AND Type = 'Message' AND IsRead = 0 AND ${VISIBLE_NOTIFICATION_SQL}`,
    [user.id]
  );
  for (const c of channels) {
    const links = linksForChannel(c.groupId, c.channel);
    const total = unread
      .filter((n) => links.includes(n.link))
      .reduce((sum, n) => sum + countFromTitle(n.title), 0);
    counts.set(`${c.groupId}:${c.channel}`, total);
  }
  return counts;
}

// The user's unread message count in one channel (used by the AI "Catch me up" summary)
export async function getChannelUnreadCount(user, groupId, channel) {
  const counts = await getUnreadCounts(user, [{ groupId, channel }]);
  return counts.get(`${groupId}:${channel}`) || 0;
}

// Marks the user's message notifications of one channel as read. Returns how many changed.
async function markChannelRead(user, groupId, channel) {
  const result = await query(
    `UPDATE notification n SET IsRead = 1
      WHERE UserID = ? AND Type = 'Message' AND IsRead = 0 AND Link IN (?) AND ${VISIBLE_NOTIFICATION_SQL}`,
    [user.id, linksForChannel(groupId, channel)]
  );
  if (result.affectedRows > 0) await emitNotificationSync(user.id); // updates the bell in every tab
  return result.affectedRows;
}

/* Tells the other channel members about a new message. */
async function notifyChannelMembers(recipientIds, message, label) {
  const link = channelLink(message.groupId, message.channel);
  const links = linksForChannel(message.groupId, message.channel);
  const preview = cut(`${message.sender.name}: ${message.text || 'Attachment'}`, 500);
  const needNewNotification = [];

  for (const userId of recipientIds) {
    const existing = await query(
      `SELECT NotificationID AS id, Title AS title FROM notification n
        WHERE UserID = ? AND Type = 'Message' AND IsRead = 0 AND Link IN (?) AND ${VISIBLE_NOTIFICATION_SQL}
        ORDER BY CreatedAt DESC LIMIT 1`,
      [userId, links]
    );
    if (existing.length === 0) {
      needNewNotification.push(userId);
      continue;
    }

    const title = cut(notificationTitle(countFromTitle(existing[0].title) + 1, label), 200);
    const now = new Date();
    now.setMilliseconds(0); // DATETIME columns do not keep milliseconds
    await query('UPDATE notification SET Title = ?, Message = ?, Link = ?, CreatedAt = ? WHERE NotificationID = ?', [
      title,
      preview,
      link,
      now,
      existing[0].id,
    ]);
    await emitChatNotification(userId, 'notification:updated', {
      id: existing[0].id,
      type: 'Message',
      title,
      message: preview,
      link,
      isRead: false,
      createdAt: now.toISOString(),
    }, message.groupId, message.channel);
  }

  const deliver = message.channel === 'Staff'
    ? (userId, event, data) => emitChatNotification(userId, event, data, message.groupId, message.channel)
    : undefined;
  await notify(needNewNotification, { type: 'Message', title: notificationTitle(1, label), message: preview, link }, deliver);
}

/* GET /api/chat/channels
 * [{ groupId, groupName, channel, label, members: [{ id, name, role }],
 * lastMessage: { text, senderId, senderName, date } | null, unreadCount }] */
export async function listChannels(req, res) {
  const channels = await getUserChannels(req.user);
  if (channels.length === 0) {
    res.json([]);
    return;
  }

  const groupIds = [...new Set(channels.filter((c) => c.channel !== 'Staff').map((c) => c.groupId))];
  const staffGroupIds = channels.filter((c) => c.channel === 'Staff').map((c) => c.groupId);

  // The newest message of every channel of these groups
  const lastMessages = await query(
    `SELECT m.ChatID AS id, m.GroupID AS groupId, m.MsgType AS channel, m.MessageText AS text, m.MsgDate AS date,
            m.SenderUserID AS senderId, COALESCE(u.Name, 'Former user') AS senderName
       FROM chat_message m
       JOIN (SELECT MAX(ChatID) AS lastId FROM chat_message
              WHERE (GroupID, MsgType) IN (?) GROUP BY GroupID, MsgType) latest
         ON latest.lastId = m.ChatID
       LEFT JOIN \`user\` u ON u.UserID = m.SenderUserID`,
    [channels.map(({ groupId, channel }) => [groupId, channel])]
  );
  const members = groupIds.length ? await getMembersOfGroups(groupIds) : [];
  const staffMembers = await getStaffChatMembers(staffGroupIds);
  const unreadCounts = await getUnreadCounts(req.user, channels);

  const result = channels.map((c) => {
    const last = lastMessages.find((m) => m.groupId === c.groupId && m.channel === c.channel);
    const allowedRoles = CHANNEL_ROLES[c.channel];
    const channelMembers = (c.channel === 'Staff' ? staffMembers : members)
      .filter((m) => m.groupId === c.groupId && allowedRoles.includes(m.role))
      .sort((a, b) => allowedRoles.indexOf(a.role) - allowedRoles.indexOf(b.role) || a.name.localeCompare(b.name))
      .map((m) => ({ id: m.id, name: m.name, role: m.role }));

    return {
      groupId: c.groupId,
      groupName: c.groupName,
      channel: c.channel,
      label: channelLabel(c.groupName, c.channel),
      members: channelMembers,
      lastMessage: last
        ? { id: last.id, text: last.text || 'Attachment', senderId: last.senderId, senderName: last.senderName, date: last.date }
        : null,
      unreadCount: unreadCounts.get(`${c.groupId}:${c.channel}`) || 0,
    };
  });

  res.json(result);
}

/* Total number of unread chat messages of a user, over all their channels.
 * Also used by the dashboard's "Unread Messages" card, so both always show the same number. */
export async function countUnreadChatMessages(user) {
  const channels = await getUserChannels(user);
  const counts = await getUnreadCounts(user, channels);
  let count = 0;
  counts.forEach((value) => {
    count += value;
  });
  return count;
}

// GET /api/chat/unread-count -> { count }  (all unread chat messages of the user, e.g. for a badge)
export async function getChatUnreadCount(req, res) {
  res.json({ count: await countUnreadChatMessages(req.user) });
}

/* GET /api/chat/messages?groupId=&channel=&before=<messageId>&limit=50
 * One page of messages in ascending order (oldest first). Use before=<id of the oldest shown
 * message> to load older ones; fewer than `limit` results means there is nothing older. */
export async function listMessages(req, res) {
  const { groupId, channel } = await assertChannelMember(req.user, req.query.groupId, req.query.channel);
  const limit = req.query.limit ? toInt(req.query.limit, 'Limit', { min: 1, max: 100 }) : PAGE_SIZE;
  const before = req.query.before ? toInt(req.query.before, 'Before', { min: 1 }) : null;

  // Take the newest `limit` messages (older than `before`), then flip them to oldest-first
  const rows = await query(
    `SELECT ${MESSAGE_COLUMNS}
       FROM chat_message m
       LEFT JOIN \`user\` u ON u.UserID = m.SenderUserID
      WHERE m.GroupID = ? AND m.MsgType = ? ${before ? 'AND m.ChatID < ?' : ''}
      ORDER BY m.ChatID DESC
      LIMIT ?`,
    before ? [groupId, channel, before, limit] : [groupId, channel, limit]
  );

  const attachments = await getAttachmentsByMessage(rows.map((row) => row.id));
  res.json(rows.reverse().map((row) => formatMessage(row, attachments.get(row.id))));
}

// Multipart requests carry the channel in the URL so this check runs before disk writes.
export async function receiveChatAttachments(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  req.chatChannel = await assertChannelMember(req.user, req.query.groupId, req.query.channel);
  uploadChatFiles(req, res, next);
}

/* POST /api/chat/messages { groupId, channel, text } -> 201 the saved message
 * Multipart POST /api/chat/messages?groupId=&channel= accepts text and files.
 * Saves the message, notifies the other members and delivers it live. */
export async function sendMessage(req, res) {
  const { groupId, groupName, channel } = req.chatChannel
    || await assertChannelMember(req.user, req.body.groupId, req.body.channel);

  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  const files = req.files || [];
  if (!text && files.length === 0) throw new HttpError(400, 'Message cannot be empty.', { field: 'text' });
  checkMaxLength(text, MAX_MESSAGE_LENGTH, 'Message');
  if (req.chatChannel && Object.keys(req.body).some((field) => !CHAT_FORM_FIELDS.has(field))) {
    throw new HttpError(400, 'The chat upload contains an unsupported field.');
  }
  const emailChoice = readChatEmailOptions(req, channel);

  const uploads = [];
  for (const file of files) uploads.push(await getAttachmentInfo(file));

  const sentAt = new Date();
  sentAt.setMilliseconds(0);
  const { id, attachments, recipientIds } = await withTransaction(async (conn) => {
    const read = async (sql, params) => (await conn.query(sql, params))[0];
    await lockGroupRow(conn, groupId);
    // Membership can change during an upload. Check again before publishing the files.
    await assertChannelMember(req.user, groupId, channel, read);
    const recipientIds = await getChannelRecipients(req.user, groupId, channel, read);
    const [result] = await conn.query(
      `INSERT INTO chat_message (GroupID, SenderUserID, MsgType, MsgDate, MessageText)
       VALUES (?, ?, ?, ?, ?)`,
      [groupId, req.user.id, channel, sentAt, text]
    );

    const attachments = [];
    for (const { filePath, fileName, fileSize, mimeType } of uploads) {
      const [attachment] = await conn.query(
        'INSERT INTO chat_attachment (ChatID, FileName, FilePath, FileSize, MimeType) VALUES (?, ?, ?, ?, ?)',
        [result.insertId, fileName, filePath, fileSize, mimeType]
      );
      attachments.push({ id: attachment.insertId, fileName, fileSize, mimeType });
    }
    return { id: result.insertId, attachments, recipientIds };
  });
  req.files = []; // The committed message owns the files now.

  const message = {
    id,
    groupId,
    channel,
    text,
    date: sentAt.toISOString(),
    editedAt: null,
    attachments,
    sender: { id: req.user.id, name: req.user.name, role: req.user.role },
  };

  // The sender has obviously seen this channel, so their own message notifications are cleared
  try {
    await markChannelRead(req.user, groupId, channel);
    await notifyChannelMembers(recipientIds, message, channelLabel(groupName, channel));
  } catch (err) {
    console.error('[chat] Could not update message notifications:', err.message);
  }

  // Deliver it live to everyone who has the chat open (the sender's other tabs too)
  await emitChatEvent(groupId, channel, 'chat:message', message);

  const emailAnnouncement = emailChoice.enabled ? await announceChatUpdate(req.user, emailChoice, message, recipientIds) : null;
  res.status(201).json(emailAnnouncement ? { ...message, emailAnnouncement } : message);
}

// PATCH /api/chat/messages/:id { text } -> the updated message
export async function editMessage(req, res) {
  const id = toInt(req.params.id, 'Message id', { min: 1 });
  const [messageInfo] = await query('SELECT GroupID, MsgType FROM chat_message WHERE ChatID = ?', [id]);
  if (!messageInfo) throw new HttpError(404, 'Message not found');

  const { GroupID: groupId, MsgType: channel } = messageInfo;
  const emailChoice = readChatEmailOptions(req, channel);
  const message = await withTransaction(async (conn) => {
    const read = async (sql, params) => (await conn.query(sql, params))[0];
    await lockGroupRow(conn, groupId);
    await assertChannelMember(req.user, groupId, channel, read);
    const [row] = await read(
      `SELECT ${MESSAGE_COLUMNS} FROM chat_message m LEFT JOIN \`user\` u ON u.UserID = m.SenderUserID
        WHERE m.ChatID = ?`,
      [id]
    );
    if (!row) throw new HttpError(404, 'Message not found');
    if (row.senderId !== req.user.id) throw new HttpError(403, 'You can only edit your own messages.');
    if (typeof req.body.text !== 'string') throw new HttpError(400, 'Message text is required.', { field: 'text' });

    const text = req.body.text.trim();
    const attachments = (await getAttachmentsByMessage([id], read)).get(id) || [];
    if (!text && attachments.length === 0) throw new HttpError(400, 'Message cannot be empty.', { field: 'text' });
    checkMaxLength(text, MAX_MESSAGE_LENGTH, 'Message');
    if (text === row.text) return { updated: false, payload: formatMessage(row, attachments) };

    const editedAt = new Date();
    const [result] = await conn.query(
      'UPDATE chat_message SET MessageText = ?, EditedAt = ? WHERE ChatID = ? AND SenderUserID = ?',
      [text, editedAt, id, req.user.id]
    );
    if (result.affectedRows === 0) throw new HttpError(404, 'Message not found');
    const recipientIds = emailChoice.enabled ? await getChannelRecipients(req.user, groupId, channel, read) : [];
    return { updated: true, payload: formatMessage({ ...row, text, editedAt }, attachments), recipientIds };
  });

  if (message.updated) await emitChatEvent(groupId, channel, 'chat:updated', message.payload);
  const emailAnnouncement = message.updated && emailChoice.enabled
    ? await announceChatUpdate(req.user, emailChoice, message.payload, message.recipientIds, true)
    : null;
  res.json(emailAnnouncement ? { ...message.payload, emailAnnouncement } : message.payload);
}

// GET /api/chat/attachments/:id/download
export async function downloadAttachment(req, res) {
  const id = toInt(req.params.id, 'Attachment id', { min: 1 });
  const [attachment] = await query(
    `SELECT a.FileName, a.FilePath, a.MimeType, m.GroupID, m.MsgType
       FROM chat_attachment a JOIN chat_message m ON m.ChatID = a.ChatID
      WHERE a.AttachmentID = ?`,
    [id]
  );
  if (!attachment) throw new HttpError(404, 'Attachment not found.');
  await assertChannelMember(req.user, attachment.GroupID, attachment.MsgType);
  if (!storedFileExists(attachment.FilePath)) throw new HttpError(404, 'Attachment not found.');

  res.set('Cache-Control', 'private, no-store');
  res.download(getUploadPath(attachment.FilePath), attachment.FileName, {
    cacheControl: false,
    headers: { 'Content-Type': attachment.MimeType },
  });
}

// PATCH /api/chat/read { groupId, channel } -> { message, updated }  (user opened the channel)
export async function markRead(req, res) {
  const { groupId, channel } = await assertChannelMember(req.user, req.body.groupId, req.body.channel);
  const updated = await markChannelRead(req.user, groupId, channel);
  res.json({ message: 'Chat marked as read', updated });
}

export async function deleteMessage(req, res) {
  const id = toInt(req.params.id, 'Message id');
  const rows = await query('SELECT GroupID, MsgType, SenderUserID FROM chat_message WHERE ChatID = ?', [id]);
  if (rows.length === 0) throw new HttpError(404, 'Message not found');

  const row = rows[0];
  const membership = await assertChannelMember(req.user, row.GroupID, row.MsgType);
  if (row.SenderUserID !== req.user.id) throw new HttpError(403, 'You can only delete your own messages.');

  // Before deleting: find the members for whom this message is still UNREAD.
  let unreadFor = [];
  try {
    unreadFor = await findMembersWhoHaveNotRead(row.GroupID, row.MsgType, id, req.user.id);
  } catch (err) {
    console.error('[chat] Could not check unread state before delete:', err.message);
  }

  const paths = await withTransaction(async (conn) => {
    await lockGroupRow(conn, row.GroupID);
    const read = async (sql, params) => (await conn.query(sql, params))[0];
    await assertChannelMember(req.user, row.GroupID, row.MsgType, read);
    const [attachments] = await conn.query('SELECT FilePath FROM chat_attachment WHERE ChatID = ?', [id]);
    const [result] = await conn.query('DELETE FROM chat_message WHERE ChatID = ? AND SenderUserID = ?', [id, req.user.id]);
    if (result.affectedRows === 0) throw new HttpError(404, 'Message not found');
    return attachments.map((attachment) => attachment.FilePath);
  });
  await removeStoredFiles(paths);
  await emitChatEvent(row.GroupID, row.MsgType, 'chat:deleted', { id, groupId: row.GroupID, channel: row.MsgType });

  // Lower (or remove) only those members' unread notifications, quietly (no pop-up)
  const label = channelLabel(membership.groupName, row.MsgType);
  for (const { userId, notification, count } of unreadFor) {
    try {
      if (count <= 1) {
        await query('DELETE FROM notification WHERE NotificationID = ?', [notification.id]);
      } else {
        const newest = await query(
          `SELECT m.MessageText AS text, COALESCE(u.Name, 'Former user') AS senderName
             FROM chat_message m LEFT JOIN \`user\` u ON u.UserID = m.SenderUserID
            WHERE m.GroupID = ? AND m.MsgType = ? AND (m.SenderUserID IS NULL OR m.SenderUserID <> ?)
            ORDER BY m.ChatID DESC LIMIT 1`,
          [row.GroupID, row.MsgType, userId]
        );
        const title = cut(notificationTitle(count - 1, label), 200);
        const preview = newest.length
          ? cut(`${newest[0].senderName}: ${newest[0].text || 'Attachment'}`, 500)
          : notification.message;
        await query('UPDATE notification SET Title = ?, Message = ? WHERE NotificationID = ?', [
          title,
          preview,
          notification.id,
        ]);
        await emitChatNotification(userId, 'notification:updated', {
          id: notification.id,
          type: 'Message',
          title,
          message: preview,
          link: channelLink(row.GroupID, row.MsgType),
          isRead: false,
          silent: true, // a correction, not news: the bell must not pop up a toast
        }, row.GroupID, row.MsgType);
      }
      await emitNotificationSync(userId);
    } catch (err) {
      console.error('[chat] Notification cleanup on delete failed:', err.message);
    }
  }

  res.json({ message: 'Message deleted' });
}

/* The channel members (other than the sender) who have NOT read message `messageId` yet:
 * [{ userId, notification: { id, message }, count }] */
async function findMembersWhoHaveNotRead(groupId, channel, messageId, senderId) {
  const memberIds = (await getChannelMemberIds(groupId, channel)).filter((m) => m !== senderId);
  const result = [];

  for (const userId of memberIds) {
    const links = linksForChannel(groupId, channel);
    const [notification] = await query(
      `SELECT NotificationID AS id, Title AS title, Message AS message FROM notification n
        WHERE UserID = ? AND Type = 'Message' AND IsRead = 0 AND Link IN (?) AND ${VISIBLE_NOTIFICATION_SQL}
        ORDER BY CreatedAt DESC LIMIT 1`,
      [userId, links]
    );
    if (!notification) continue;

    const count = countFromTitle(notification.title);
    const unreadIds = await query(
      `SELECT ChatID AS id FROM chat_message
        WHERE GroupID = ? AND MsgType = ? AND (SenderUserID IS NULL OR SenderUserID <> ?)
        ORDER BY ChatID DESC LIMIT ?`,
      [groupId, channel, userId, count]
    );
    if (unreadIds.some((m) => m.id === messageId)) result.push({ userId, notification, count });
  }
  return result;
}
