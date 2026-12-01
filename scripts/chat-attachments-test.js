// PowerShell: $env:TEST_DB_PORT='3306'; node scripts/chat-attachments-test.js
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { io as connectSocket } from 'socket.io-client';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a local disposable MySQL server.');
const database = `gpmp_chat_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const uploads = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-chat-test-'));
const db = { host: '127.0.0.1', port: Number(process.env.TEST_DB_PORT), user: 'root', password: '' };
Object.assign(process.env, {
  DB_HOST: db.host, DB_PORT: String(db.port), DB_NAME: database, DB_USER: db.user, DB_PASSWORD: db.password,
  JWT_SECRET: randomBytes(32).toString('hex'), UPLOAD_DIR: uploads,
  APP_ENV: 'development', SMTP_HOST: '', DISABLE_REMINDERS: '1', DISABLE_EMAIL_DELIVERY: '1',
});

let connection, pool, server, sockets, peerSocket, created;
const sql = async (statement, params) => (await connection.query(statement, params))[0];
const insert = async (statement, params) => (await sql(statement, params)).insertId;

try {
  connection = await mysql.createConnection({ ...db, multipleStatements: true });
  await sql(`CREATE DATABASE \`${database}\``);
  created = true;
  await sql(`USE \`${database}\``);
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await sql(schema.slice(schema.indexOf('CREATE TABLE')));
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
  const admin = await user('admin', 'Administrator');
  const supervisorId = await insert('INSERT INTO supervisor (UserID) VALUES (?)', [supervisor]);
  const examinerId = await insert('INSERT INTO examiner (UserID) VALUES (?)', [examiner]);
  await insert('INSERT INTO admin (UserID) VALUES (?)', [admin]);
  const groupId = await insert('INSERT INTO project_group (GroupName, SupervisorID, ExaminerID) VALUES (?, ?, ?)', [
    'Attachment Test Group', supervisorId, examinerId,
  ]);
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

  ({ pool } = await import('../src/server/config/db.js'));
  const { default: app } = await import('../src/server/app.js');
  const { initSocket } = await import('../src/server/socket.js');
  const { signToken } = await import('../src/server/middleware/auth.js');
  const { loadUserContext } = await import('../src/server/services/access.js');
  const token = async (id) => signToken(await loadUserContext(id));
  const [senderToken, peerToken, outsiderToken, supervisorToken, examinerToken, adminToken] = await Promise.all(
    [sender, peer, outsider, supervisor, examiner, admin].map(token)
  );
  server = app.listen(0, '127.0.0.1');
  sockets = initSocket(server);
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const groupChat = `/chat/messages?groupId=${groupId}&channel=Group`;
  const staffChat = `/chat/messages?groupId=${groupId}&channel=Staff`;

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

  peerSocket = connectSocket(origin, { auth: { token: peerToken }, transports: ['websocket'] });
  await once(peerSocket, 'connect', { signal: AbortSignal.timeout(5000) });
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

  const staffPost = await (await request('POST', staffChat, supervisorToken, 201, form('Staff note', doc))).json();
  const staffFile = download(staffPost.attachments[0]);
  const docDownload = await request('GET', staffFile, examinerToken, 200);
  assert.equal(await docDownload.text(), doc[1]);
  await request('GET', staffFile, senderToken, 403);
  console.log('PASS private downloads, attachment-only messages, history and live attachments');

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
  console.log('PASS author-only editing, current channel access, attachment preservation and live updates');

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
  peerSocket?.disconnect();
  if (sockets) await sockets.close();
  else if (server?.listening) await new Promise((resolve) => server.close(resolve));
  await pool?.end();
  if (created) await sql(`DROP DATABASE \`${database}\``);
  await connection?.end();
  for (const name of await fs.readdir(uploads)) await fs.unlink(path.join(uploads, name));
  await fs.rmdir(uploads);
}
