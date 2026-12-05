// PowerShell: $env:TEST_DB_PORT='3306'; node scripts/chat-attachments-test.js
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mysql from 'mysql2/promise';
import nodemailer from 'nodemailer';
import { io as connectSocket } from 'socket.io-client';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a local disposable MySQL server.');
const database = `gpmp_chat_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const uploads = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-chat-test-'));
const db = { host: '127.0.0.1', port: Number(process.env.TEST_DB_PORT), user: 'root', password: '' };
Object.assign(process.env, {
  DB_HOST: db.host, DB_PORT: String(db.port), DB_NAME: database, DB_USER: db.user, DB_PASSWORD: db.password,
  JWT_SECRET: randomBytes(32).toString('hex'), UPLOAD_DIR: uploads,
  APP_ENV: 'development', SMTP_HOST: 'stub.example.test', EMAIL_ALLOWED_RECIPIENTS: '', ANTHROPIC_API_KEY: '',
  DISABLE_REMINDERS: '1', DISABLE_EMAIL_DELIVERY: '1',
});

const sentMail = [];
let failAddress;
nodemailer.createTransport = () => ({
  async sendMail(message) {
    sentMail.push(message);
    return { accepted: message.to === failAddress ? [] : [message.to] };
  },
});

let connection, pool, server, sockets, created;
const clients = [];
const sql = async (statement, params) => (await connection.query(statement, params))[0];
const insert = async (statement, params) => (await sql(statement, params)).insertId;

try {
  connection = await mysql.createConnection({ ...db, multipleStatements: true });
  await sql(`CREATE DATABASE \`${database}\``);
  created = true;
  await sql(`USE \`${database}\``);
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await sql(schema.slice(schema.indexOf('CREATE TABLE'))
    .replace("CHECK (MsgType IN ('Group', 'Staff', 'Students'))", "CHECK (MsgType IN ('Group', 'Staff'))"));
  await sql('DROP TABLE IF EXISTS chat_attachment');
  const editedColumn = await sql("SHOW COLUMNS FROM chat_message LIKE 'EditedAt'");
  if (editedColumn.length) await sql('ALTER TABLE chat_message DROP COLUMN EditedAt');

  const user = (name, role) => insert('INSERT INTO `user` (Name, Email, Password, Role) VALUES (?, ?, ?, ?)', [
    name, `${name}@example.test`, 'unused-test-password', role,
  ]);
  const student = async (name, groupId) => {
    const id = await user(name, 'Student');
    await insert('INSERT INTO student (UserID, GroupID) VALUES (?, ?)', [id, groupId]);
    return id;
  };
  const supervisor = await user('supervisor', 'Supervisor');
  const examiner = await user('examiner', 'Examiner');
  const secondExaminer = await user('second-examiner', 'Examiner');
  const replacementExaminer = await user('replacement-examiner', 'Examiner');
  const admin = await user('admin', 'Administrator');
  const supervisorId = await insert('INSERT INTO supervisor (UserID) VALUES (?)', [supervisor]);
  const examinerId = await insert('INSERT INTO examiner (UserID) VALUES (?)', [examiner]);
  const secondExaminerId = await insert('INSERT INTO examiner (UserID) VALUES (?)', [secondExaminer]);
  const replacementExaminerId = await insert('INSERT INTO examiner (UserID) VALUES (?)', [replacementExaminer]);
  await insert('INSERT INTO admin (UserID) VALUES (?)', [admin]);
  const groupId = await insert('INSERT INTO project_group (GroupName, SupervisorID, ExaminerID) VALUES (?, ?, ?)', [
    'Attachment Test Group', supervisorId, examinerId,
  ]);
  await sql('INSERT INTO group_examiner (GroupID, ExaminerID) VALUES (?, ?)', [groupId, secondExaminerId]);
  const otherGroup = await insert('INSERT INTO project_group (GroupName) VALUES (?)', ['Other Group']);
  const sender = await student('sender', groupId);
  const peer = await student('peer', groupId);
  const outsider = await student('outsider', otherGroup);
  const legacyId = await insert('INSERT INTO chat_message (GroupID, SenderUserID, MessageText) VALUES (?, ?, ?)', [
    groupId, sender, 'Legacy message',
  ]);

  const migration = await fs.readFile(new URL('../database/migrations/005_chat_attachments.sql', import.meta.url), 'utf8');
  await sql(migration);
  await sql(migration);
  const studentsMigration = await fs.readFile(new URL('../database/migrations/008_students_chat.sql', import.meta.url), 'utf8');
  await sql(studentsMigration);
  await sql(studentsMigration);

  ({ pool } = await import('../src/server/config/db.js'));
  const { default: app } = await import('../src/server/app.js');
  const { initSocket, refreshUserRooms, emitToUser } = await import('../src/server/socket.js');
  const { signToken } = await import('../src/server/middleware/auth.js');
  const { loadUserContext } = await import('../src/server/services/access.js');
  const token = async (id) => signToken(await loadUserContext(id));
  const [senderToken, peerToken, outsiderToken, supervisorToken, examinerToken, adminToken, secondToken, replacementToken] = await Promise.all(
    [sender, peer, outsider, supervisor, examiner, admin, secondExaminer, replacementExaminer].map(token)
  );
  server = app.listen(0, '127.0.0.1');
  sockets = initSocket(server);
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const groupChat = `/chat/messages?groupId=${groupId}&channel=Group`;
  const staffChat = `/chat/messages?groupId=${groupId}&channel=Staff`;
  const privateChat = `/chat/messages?groupId=${groupId}&channel=Students`;

  async function request(method, route, tokenValue, status, body) {
    const headers = tokenValue ? { Authorization: `Bearer ${tokenValue}` } : {};
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await fetch(`${origin}/api${route}`, { method, headers, body, signal: AbortSignal.timeout(12000) });
    assert.equal(response.status, status, `${method} ${route} returned ${response.status}`);
    return response;
  }

  function form(text, ...files) {
    const body = new FormData();
    body.set('text', text);
    for (const [name, content, type] of files) body.append('files', new Blob([content], { type }), name);
    return body;
  }

  async function openSocket(token) {
    const socket = connectSocket(origin, { auth: { token }, transports: ['websocket'] });
    clients.push(socket);
    await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
    return socket;
  }

  function mailedTo(...names) {
    assert.deepEqual(sentMail.splice(0).map(({ to }) => to).sort(), names.map((name) => `${name}@example.test`).sort());
  }

  const doc = ['Notes.txt', 'Chat attachment', 'text/plain'];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=', 'base64');
  const image = ['Photo.png', png, 'image/png'];
  const download = (attachment) => `/chat/attachments/${attachment.id}/download`;
  const messageRoute = (message) => `/chat/messages/${message.id}`;
  const original = await (await request('GET', groupChat, senderToken, 200)).json();
  assert.deepEqual(original.map(({ id, text, editedAt, attachments }) => ({ id, text, editedAt, attachments })), [
    { id: legacyId, text: 'Legacy message', editedAt: null, attachments: [] },
  ]);

  await request('POST', groupChat, outsiderToken, 403, form('', doc));
  await request('POST', staffChat, senderToken, 403, form('', doc));
  await request('POST', groupChat, null, 401, form('', doc));
  await request('POST', groupChat, senderToken, 400, form('', ['malformed.png', '<html>', 'image/png']));
  await request('POST', groupChat, senderToken, 400, form('', doc, ['Blocked.svg', '<svg/>', 'image/svg+xml']));
  await request('POST', groupChat, senderToken, 400, form('', ['empty.txt', '', 'text/plain']));
  await request('POST', groupChat, senderToken, 400, form('', ...Array(6).fill(doc)));
  await request('POST', groupChat, senderToken, 400, form('', ['large.txt', Buffer.alloc(20 * 1024 * 1024 + 1), 'text/plain']));
  assert.deepEqual(await fs.readdir(uploads), []);
  assert.equal((await sql('SELECT COUNT(*) AS count FROM chat_message'))[0].count, 1);
  console.log('PASS repeatable migration, legacy messages, channel checks and upload limits');

  const peerSocket = await openSocket(peerToken);
  const liveMessage = once(peerSocket, 'chat:message', { signal: AbortSignal.timeout(5000) });
  const posted = await (await request('POST', groupChat, senderToken, 201, form('', doc, image))).json();
  assert.deepEqual((await liveMessage)[0], posted);
  assert.equal(posted.text, '');
  assert.deepEqual(posted.attachments.map(({ fileName, mimeType }) => ({ fileName, mimeType })), [
    { fileName: 'Notes.txt', mimeType: 'application/octet-stream' },
    { fileName: 'Photo.png', mimeType: 'image/png' },
  ]);
  const history = await (await request('GET', `${groupChat}&limit=1`, peerToken, 200)).json();
  assert.deepEqual(history, [posted]);
  const photoDownload = await request('GET', download(posted.attachments[1]), peerToken, 200);
  assert.equal(photoDownload.headers.get('content-type'), 'image/png');
  assert.match(photoDownload.headers.get('content-disposition'), /^attachment;/);
  assert.match(photoDownload.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(Buffer.from(await photoDownload.arrayBuffer()), png);
  await request('GET', download(posted.attachments[0]), null, 401);
  await request('GET', download(posted.attachments[0]), outsiderToken, 403);
  await request('GET', download(posted.attachments[0]), examinerToken, 403);

  const docDownload = await request('GET', download(posted.attachments[0]), peerToken, 200);
  assert.equal(await docDownload.text(), doc[1]);
  console.log('PASS private downloads, attachment-only messages, history and live attachments');

  const staffId = await insert(`INSERT INTO chat_message (GroupID, SenderUserID, ReceiverUserID, MsgType, MessageText)
    VALUES (?, ?, ?, 'Staff', 'Archived staff content')`, [groupId, supervisor, examiner]);
  const staffAttachmentId = await insert(`INSERT INTO chat_attachment (ChatID, FileName, FilePath, FileSize, MimeType)
    VALUES (?, 'Old document.txt', 'retired-staff-test.txt', 4, 'application/octet-stream')`, [staffId]);
  await fs.writeFile(path.join(uploads, 'retired-staff-test.txt'), 'test');
  const link = `/chat?channel=Staff&groupId=${groupId}`;
  const bareLink = `/chat?groupId=${groupId}`;
  const seedStaffNotice = (userId) => insert(`INSERT INTO notification (UserID, Type, Title, Message, Link)
    VALUES (?, 'Message', 'Legacy chat notice', 'Archived preview', ?)`, [userId, link]);
  const legacyNotice = await seedStaffNotice(supervisor);
  const staleNotices = await Promise.all([sender, admin, replacementExaminer].map(seedStaffNotice));
  await insert(`INSERT INTO notification (UserID, Type, Title, Message, Link)
    VALUES (?, 'Message', 'New message in Team \u2014 Supervisor & Examiner', 'Ambiguous preview', ?)`, [supervisor, bareLink]);
  for (const roleToken of [senderToken, adminToken, outsiderToken, replacementToken]) {
    await request('GET', staffChat, roleToken, 403);
    await request('POST', staffChat, roleToken, 403, form('', doc));
    await request('POST', '/chat/messages', roleToken, 403, { groupId, channel: 'Staff', text: 'Invalid' });
    await request('GET', download({ id: staffAttachmentId }), roleToken, 403);
    await request('PATCH', messageRoute({ id: staffId }), roleToken, 403, { text: 'Invalid' });
    await request('DELETE', messageRoute({ id: staffId }), roleToken, 403);
    await request('PATCH', '/chat/read', roleToken, 403, { groupId, channel: 'Staff' });
    await request('POST', '/ai/chat-summary', roleToken, 403, { groupId, channel: 'Staff' });
  }
  const staffNotices = async (roleToken) => (await (await request('GET', '/notifications', roleToken, 200)).json())
    .filter((notice) => notice.link?.includes('channel=Staff'));
  for (const [index, roleToken] of [senderToken, adminToken, replacementToken].entries()) {
    assert.deepEqual(await staffNotices(roleToken), []);
    await request('PATCH', `/notifications/${staleNotices[index]}/read`, roleToken, 404);
    await request('DELETE', `/notifications/${staleNotices[index]}`, roleToken, 404);
  }
  assert.deepEqual((await staffNotices(supervisorToken)).map(({ id }) => id), [legacyNotice]);
  await request('PATCH', `/notifications/${legacyNotice}/read`, supervisorToken, 200);
  assert.deepEqual(await (await request('GET', '/notifications/unread-count', supervisorToken, 200)).json(), { count: 1 });
  for (const roleToken of [supervisorToken, examinerToken, secondToken]) {
    assert.equal((await (await request('GET', staffChat, roleToken, 200)).json())[0].text, 'Archived staff content');
    assert.equal(await (await request('GET', download({ id: staffAttachmentId }), roleToken, 200)).text(), 'test');
    const channels = await (await request('GET', '/chat/channels', roleToken, 200)).json();
    const staff = channels.find(({ channel }) => channel === 'Staff');
    assert.equal(staff.label, 'Attachment Test Group - Supervisor & Examiners');
    assert.deepEqual(staff.members.map(({ id }) => id), [supervisor, examiner, secondExaminer]);
  }
  const staffSummary = await (await request('POST', '/ai/chat-summary', secondToken, 200, { groupId, channel: 'Staff' })).json();
  assert.match(staffSummary.keyPoints[0], /Archived staff content/);
  const [supervisorClient, examinerClient, secondClient, replacementClient, adminClient, outsiderClient] = await Promise.all(
    [supervisorToken, examinerToken, secondToken, replacementToken, adminToken, outsiderToken].map(openSocket)
  );
  const staffRoom = `staff:${groupId}`;
  const serverSocket = (client) => sockets.of('/').sockets.get(client.id);
  for (const client of [supervisorClient, examinerClient, secondClient]) assert.ok(serverSocket(client).rooms.has(staffRoom));
  for (const client of [replacementClient, peerSocket, adminClient, outsiderClient]) assert.ok(!serverSocket(client).rooms.has(staffRoom));
  assert.ok(serverSocket(supervisorClient).rooms.has(`group:${groupId}`));
  assert.ok(!serverSocket(examinerClient).rooms.has(`group:${groupId}`));

  const live = [examinerClient, secondClient].map((client) => once(client, 'chat:message', { signal: AbortSignal.timeout(5000) }));
  const postedStaff = await (await request('POST', staffChat, supervisorToken, 201, form('Staff update', doc))).json();
  for (const event of live) assert.deepEqual((await event)[0], postedStaff);
  mailedTo();
  for (const roleToken of [examinerToken, secondToken]) {
    assert.equal((await staffNotices(roleToken))[0].message, 'supervisor: Staff update');
    assert.deepEqual(await (await request('GET', '/chat/unread-count', roleToken, 200)).json(), { count: 1 });
  }
  await request('PATCH', '/chat/read', examinerToken, 200, { groupId, channel: 'Staff' });
  assert.deepEqual(await (await request('GET', '/chat/unread-count', examinerToken, 200)).json(), { count: 0 });
  await request('PATCH', messageRoute(postedStaff), secondToken, 403, { text: 'Not my message' });
  await request('DELETE', messageRoute(postedStaff), secondToken, 403);
  const examinerMessage = await (await request('POST', '/chat/messages', secondToken, 201, { groupId, channel: 'Staff', text: 'Examiner update' })).json();
  const removedExaminerNotice = await seedStaffNotice(secondExaminer);

  const membershipChanges = [secondClient, replacementClient].map((client) =>
    once(client, 'chat:channels-changed', { signal: AbortSignal.timeout(5000) }));
  await request('PUT', `/groups/${groupId}`, adminToken, 200, { examinerIds: [examinerId, replacementExaminerId] });
  await Promise.all(membershipChanges);
  assert.ok(!serverSocket(secondClient).rooms.has(staffRoom));
  assert.ok(serverSocket(replacementClient).rooms.has(staffRoom));
  assert.ok((await (await request('GET', staffChat, replacementToken, 200)).json()).some(({ id }) => id === staffId));
  await request('GET', staffChat, secondToken, 403);
  await request('GET', download(postedStaff.attachments[0]), secondToken, 403);
  await request('PATCH', messageRoute(examinerMessage), secondToken, 403, { text: 'Left the group' });
  await request('DELETE', messageRoute(examinerMessage), secondToken, 403);
  assert.deepEqual(await staffNotices(secondToken), []);
  await request('PATCH', `/notifications/${removedExaminerNotice}/read`, secondToken, 404);
  assert.deepEqual(await (await request('GET', '/chat/unread-count', secondToken, 200)).json(), { count: 0 });

  await serverSocket(secondClient).join(staffRoom); // Simulate a delayed room refresh.
  const strayEvents = [];
  secondClient.onAny((event, data) => strayEvents.push({ event, data }));
  const updatedEvent = once(replacementClient, 'chat:updated', { signal: AbortSignal.timeout(5000) });
  const staffEmail = await (await request('PATCH', messageRoute(postedStaff), supervisorToken, 200, {
    text: 'Staff email update', sendEmailAnnouncement: true, recipientIds: [admin, sender, secondExaminer],
  })).json();
  assert.equal((await updatedEvent)[0].text, staffEmail.text);
  assert.deepEqual(staffEmail.emailAnnouncement, { sent: 3, failed: 0, skipped: 0 });
  mailedTo('supervisor', 'examiner', 'replacement-examiner');
  const deletion = once(replacementClient, 'chat:deleted', { signal: AbortSignal.timeout(5000) });
  await request('DELETE', messageRoute(postedStaff), supervisorToken, 200);
  assert.equal((await deletion)[0].id, postedStaff.id);
  const fence = once(secondClient, 'test:fence', { signal: AbortSignal.timeout(5000) });
  emitToUser(secondExaminer, 'test:fence');
  await fence;
  assert.ok(!strayEvents.some(({ data }) => data?.channel === 'Staff' || data?.link?.includes('channel=Staff')));
  await refreshUserRooms(secondExaminer);
  await request('PUT', `/groups/${groupId}`, adminToken, 200, { examinerIds: [examinerId] });
  console.log('PASS Staff history, current assignments, live events, private notifications and fake SMTP');

  await request('PATCH', messageRoute(posted), peerToken, 403, { text: 'Changed' });
  await request('PATCH', messageRoute(posted), outsiderToken, 403, { text: 'Changed' });
  await request('PATCH', `/chat/messages/${legacyId}`, senderToken, 400, { text: '   ' });
  await request('PATCH', messageRoute(posted), senderToken, 400, {});
  await request('PATCH', messageRoute(posted), senderToken, 400, { text: 'x'.repeat(2001) });
  const liveEdit = once(peerSocket, 'chat:updated', { signal: AbortSignal.timeout(5000) });
  const edited = await (await request('PATCH', messageRoute(posted), senderToken, 200, { text: '  Added a caption  ' })).json();
  assert.deepEqual((await liveEdit)[0], edited);
  assert.equal(edited.text, 'Added a caption');
  assert.equal(edited.date, posted.date);
  assert.ok(edited.editedAt);
  assert.deepEqual(edited.attachments, posted.attachments);
  const noChange = await (await request('PATCH', messageRoute(posted), senderToken, 200, { text: edited.text })).json();
  assert.deepEqual(noChange, edited);
  const cleared = await (await request('PATCH', messageRoute(posted), senderToken, 200, { text: '' })).json();
  assert.equal(cleared.text, '');
  assert.deepEqual(cleared.attachments, posted.attachments);
  assert.deepEqual(await (await request('GET', `${groupChat}&limit=1`, peerToken, 200)).json(), [cleared]);
  await sql('UPDATE student SET GroupID = ? WHERE UserID = ?', [otherGroup, sender]);
  await request('PATCH', messageRoute(posted), senderToken, 403, { text: 'Changed' });
  await sql('UPDATE student SET GroupID = ? WHERE UserID = ?', [groupId, sender]);
  const plain = await (await request('POST', '/chat/messages', senderToken, 201, { groupId, channel: 'Group', text: 'Plain text' })).json();
  assert.deepEqual(plain.attachments, []);
  const corrected = await (await request('PATCH', messageRoute(plain), senderToken, 200, { text: 'Corrected plain text' })).json();
  assert.equal(corrected.text, 'Corrected plain text');
  const channels = await (await request('GET', '/chat/channels', peerToken, 200)).json();
  assert.equal(channels.find((entry) => entry.groupId === groupId).lastMessage.text, corrected.text);
  mailedTo();
  console.log('PASS author-only editing, current channel access, attachment preservation and live updates');

  const groupOptions = { sendEmailAnnouncement: true, emailAudience: 'members-supervisor' };
  await request('POST', '/chat/messages', senderToken, 400, { groupId, channel: 'Group', text: 'Invalid', sendEmailAnnouncement: 'true' });
  const groupEmail = await (await request('PATCH', messageRoute(plain), senderToken, 200, {
    text: 'A change shared by email', ...groupOptions, recipientIds: [examiner, outsider],
  })).json();
  assert.deepEqual(groupEmail.emailAnnouncement, { sent: 3, failed: 0, skipped: 0 });
  mailedTo('sender', 'peer', 'supervisor');
  const supervisorEmail = await (await request('POST', '/chat/messages', supervisorToken, 201, {
    groupId, channel: 'Group', text: 'Supervisor update', sendEmailAnnouncement: true,
  })).json();
  assert.deepEqual(supervisorEmail.emailAnnouncement, { sent: 3, failed: 0, skipped: 0 });
  mailedTo('sender', 'peer', 'supervisor');

  assert.ok(sockets.of('/').sockets.get(peerSocket.id).rooms.has(`students:${groupId}`));
  for (const socket of [supervisorClient, examinerClient, adminClient, outsiderClient]) {
    const { rooms } = sockets.of('/').sockets.get(socket.id);
    assert.equal(rooms.has(`students:${groupId}`), false);
  }
  for (const forbidden of [supervisorToken, examinerToken, adminToken, outsiderToken]) {
    const rooms = await (await request('GET', '/chat/channels', forbidden, 200)).json();
    assert.ok(!rooms.some(({ groupId: id, channel }) => id === groupId && channel === 'Students'));
    await request('GET', privateChat, forbidden, 403);
    await request('POST', privateChat, forbidden, 403, form('', doc));
    await request('PATCH', '/chat/read', forbidden, 403, { groupId, channel: 'Students' });
    await request('POST', '/ai/chat-summary', forbidden, 403, { groupId, channel: 'Students' });
  }
  await request('POST', '/chat/messages', senderToken, 400, { groupId, channel: 'Students', text: 'Private', ...groupOptions });
  const privateForm = form('Only teammates can read this', doc);
  privateForm.set('sendEmailAnnouncement', 'true');
  privateForm.set('emailAudience', 'members');
  const privateLive = once(peerSocket, 'chat:message', { signal: AbortSignal.timeout(5000) });
  const privateMessage = await (await request('POST', privateChat, senderToken, 201, privateForm)).json();
  const { emailAnnouncement: privateSummary, ...privateMessageBody } = privateMessage;
  assert.deepEqual((await privateLive)[0], privateMessageBody);
  assert.deepEqual(privateSummary, { sent: 2, failed: 0, skipped: 0 });
  assert.match(sentMail[0].text, /Attachments: Notes.txt/);
  assert.equal(sentMail[0].attachments, undefined);
  mailedTo('sender', 'peer');
  await request('GET', download(privateMessage.attachments[0]), peerToken, 200);
  for (const forbidden of [supervisorToken, examinerToken, adminToken, outsiderToken]) {
    await request('GET', download(privateMessage.attachments[0]), forbidden, 403);
    await request('PATCH', messageRoute(privateMessage), forbidden, 403, { text: 'Private edit' });
    await request('DELETE', messageRoute(privateMessage), forbidden, 403);
  }
  await request('PATCH', messageRoute(privateMessage), senderToken, 400, { text: 'Private edit', ...groupOptions });
  const aiSummary = await (await request('POST', '/ai/chat-summary', peerToken, 200, { groupId, channel: 'Students' })).json();
  assert.equal(aiSummary.messageCount, 1);
  assert.match(aiSummary.keyPoints[0], /Only teammates can read this/);
  const unreadBefore = await (await request('GET', '/chat/channels', peerToken, 200)).json();
  assert.ok(unreadBefore.find(({ channel }) => channel === 'Students').unreadCount > 0);
  await request('PATCH', '/chat/read', peerToken, 200, { groupId, channel: 'Students' });
  const unreadAfter = await (await request('GET', '/chat/channels', peerToken, 200)).json();
  assert.equal(unreadAfter.find(({ channel }) => channel === 'Students').unreadCount, 0);
  assert.equal(unreadAfter.find(({ channel }) => channel === 'Group').unreadCount,
    unreadBefore.find(({ channel }) => channel === 'Group').unreadCount);
  failAddress = 'peer@example.test';
  const failedEmail = await (await request('PATCH', messageRoute(privateMessage), senderToken, 200, {
    text: 'Still saved when SMTP fails', sendEmailAnnouncement: true, emailAudience: 'members',
  })).json();
  assert.equal(failedEmail.text, 'Still saved when SMTP fails');
  assert.deepEqual(failedEmail.emailAnnouncement, { sent: 1, failed: 1, skipped: 0 });
  mailedTo('sender', 'peer');
  failAddress = undefined;
  await request('DELETE', messageRoute(privateMessage), senderToken, 200);
  console.log('PASS students-only authorization, live rooms, summary, read tracking and opt-in chat emails');

  const projectId = await insert('INSERT INTO graduation_project (GroupID, ProjectTitle) VALUES (?, ?)', [groupId, 'Test project']);
  await request('POST', '/proposals', senderToken, 400, { projectId, sendEmailAnnouncement: true, emailAudience: 'examiner' });
  const defaultProposal = await (await request('POST', '/proposals', senderToken, 201, { projectId })).json();
  await request('PATCH', `/proposals/${defaultProposal.id}/review`, supervisorToken, 200, { decision: 'reject', feedback: 'Revise the draft' });
  mailedTo();
  const proposal = await (await request('POST', '/proposals', senderToken, 201, { projectId, ...groupOptions })).json();
  assert.deepEqual(proposal.emailAnnouncement, { sent: 3, failed: 0, skipped: 0 });
  mailedTo('sender', 'peer', 'supervisor');
  const review = await (await request('PATCH', `/proposals/${proposal.id}/review`, supervisorToken, 200, {
    decision: 'approve', feedback: 'Ready for examiner', sendEmailAnnouncement: true,
  })).json();
  assert.deepEqual(review.emailAnnouncement, { sent: 4, failed: 0, skipped: 0 });
  mailedTo('sender', 'peer', 'supervisor', 'examiner');
  const feedback = await (await request('PUT', `/proposals/${proposal.id}/supervisor-feedback`, supervisorToken, 200, {
    feedback: 'Updated feedback', sendEmailAnnouncement: true,
  })).json();
  assert.deepEqual(feedback.emailAnnouncement, { sent: 3, failed: 0, skipped: 0 });
  mailedTo('sender', 'peer', 'supervisor');
  console.log('PASS opt-in proposal submission, review and feedback email audiences');

  await request('DELETE', messageRoute(posted), senderToken, 200);
  assert.equal((await fs.readdir(uploads)).length, 1);
  await request('GET', download(posted.attachments[0]), peerToken, 404);
  const shared = await (await request('POST', groupChat, senderToken, 201, form('', doc))).json();
  await request('DELETE', `/users/${sender}`, adminToken, 200);
  await request('GET', download(shared.attachments[0]), peerToken, 200);
  await request('DELETE', `/groups/${groupId}`, adminToken, 200);
  assert.deepEqual(await fs.readdir(uploads), []);
  assert.equal((await sql('SELECT COUNT(*) AS count FROM chat_attachment'))[0].count, 0);
  console.log('PASS message and group deletion remove files while user deletion retains shared attachments');
} finally {
  for (const socket of clients) socket.disconnect();
  if (sockets) await sockets.close();
  else if (server?.listening) await new Promise((resolve) => server.close(resolve));
  await pool?.end();
  if (created) await sql(`DROP DATABASE \`${database}\``);
  await connection?.end();
  for (const name of await fs.readdir(uploads)) await fs.unlink(path.join(uploads, name));
  await fs.rmdir(uploads);
}
