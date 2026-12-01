// Uses a new disposable database on the explicitly supplied local MySQL port.
// PowerShell: $env:TEST_DB_PORT='3306'; node scripts/admin-delete-user-test.js
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { io as connectSocket } from 'socket.io-client';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a local MySQL server for the disposable test database.');
const database = 'gpmp_admin_delete_test_' + Date.now() + '_' + randomBytes(3).toString('hex');
const uploads = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-delete-test-'));
const draftPath = path.join(uploads, 'draft.txt');
const sharedPath = path.join(uploads, 'shared.txt');
Object.assign(process.env, {
  DB_HOST: '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT, DB_NAME: database,
  DB_USER: process.env.TEST_DB_USER || 'root', DB_PASSWORD: process.env.TEST_DB_PASSWORD || '',
  JWT_SECRET: randomBytes(32).toString('hex'), UPLOAD_DIR: uploads,
  APP_ENV: 'development', SMTP_HOST: '', DISABLE_REMINDERS: '1', DISABLE_EMAIL_DELIVERY: '1',
});

let connection, pool, server, sockets, studentSocket, created;
const sql = async (statement, params) => (await connection.query(statement, params))[0];
const insert = async (statement, params) => (await sql(statement, params)).insertId;

try {
  connection = await mysql.createConnection({
    host: '127.0.0.1', port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, multipleStatements: true,
  });
  await sql('CREATE DATABASE `' + database + '`');
  created = true;
  await sql('USE `' + database + '`');
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await sql(schema.slice(schema.indexOf('CREATE TABLE')));

  const password = 'DeleteTest2026';
  const hash = await bcrypt.hash(password, 10);
  async function fixtureUser(email, role) {
    return insert('INSERT INTO user (Name, Email, Password, Role) VALUES (?, ?, ?, ?)', [role, email, hash, role]);
  }
  async function fixtureAdmin(email) {
    const id = await fixtureUser(email, 'Administrator');
    await insert('INSERT INTO admin (UserID) VALUES (?)', [id]);
    return id;
  }
  const adminEmail = 'admin@example.test';
  const peerEmail = 'peer@example.test';
  const studentEmail = 'student@example.test';
  const adminId = await fixtureAdmin(adminEmail);
  const peerId = await fixtureAdmin(peerEmail);
  const spareId = await fixtureAdmin('spare@example.test');
  const supervisorUser = await fixtureUser('supervisor@example.test', 'Supervisor');
  const supervisorId = await insert('INSERT INTO supervisor (UserID) VALUES (?)', [supervisorUser]);
  const studentUser = await fixtureUser(studentEmail, 'Student');
  const groupId = await insert('INSERT INTO project_group (GroupName, SupervisorID) VALUES (?, ?)', ['Test group', supervisorId]);
  const studentId = await insert('INSERT INTO student (UserID, GroupID) VALUES (?, ?)', [studentUser, groupId]);
  const projectId = await insert('INSERT INTO graduation_project (GroupID, ProjectTitle) VALUES (?, ?)', [groupId, 'Test project']);
  const taskId = await insert(
    'INSERT INTO task (GroupID, SupervisorID, Title, AssignedToStudentID) VALUES (?, ?, ?, ?)',
    [groupId, supervisorId, 'Test task', studentId]
  );
  const submissionId = await insert(
    'INSERT INTO submission (TaskID, GroupID, SubmittedByStudentID) VALUES (?, ?, ?)',
    [taskId, groupId, studentId]
  );
  const fileId = await insert(
    'INSERT INTO `file` (SubmissionID, UploadedByUserID, FileName, FilePath, GroupID, Category) VALUES (?, ?, ?, ?, ?, ?)',
    [submissionId, studentUser, 'shared.txt', 'shared.txt', groupId, 'Submission']
  );
  const notificationId = await insert(
    'INSERT INTO notification (UserID, Type, Title) VALUES (?, ?, ?)', [studentUser, 'Task', 'New task']
  );
  await insert(
    'INSERT INTO notification_email_delivery (NotificationID, UserID, Recipient, Subject, TextBody, HtmlBody) VALUES (?, ?, ?, ?, ?, ?)',
    [notificationId, studentUser, studentEmail, 'New task', 'New task', '<p>New task</p>']
  );
  const draftId = await insert(
    'INSERT INTO draft (OwnerID, Kind, ContextID, TaskID, Data) VALUES (?, ?, ?, ?, ?)',
    [studentUser, 'submission', taskId, taskId, '{"notes":"Private draft"}']
  );
  await insert(
    'INSERT INTO draft_file (DraftID, FileName, FilePath, FileSize) VALUES (?, ?, ?, ?)',
    [draftId, 'draft.txt', 'draft.txt', 5]
  );
  await fs.writeFile(draftPath, 'draft');
  await fs.writeFile(sharedPath, 'shared');

  ({ pool } = await import('../src/server/config/db.js'));
  const { default: app } = await import('../src/server/app.js');
  const { initSocket } = await import('../src/server/socket.js');
  server = app.listen(0, '127.0.0.1');
  sockets = initSocket(server);
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;

  async function request(method, route, token, expectedStatus, body) {
    const response = await fetch(origin + '/api' + route, {
      method,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    if (expectedStatus === undefined) return response.status;
    assert.equal(response.status, expectedStatus, method + ' ' + route + ' returned ' + JSON.stringify(data));
    return data;
  }
  const login = (email, status = 200) => request('POST', '/auth/login', null, status, { email, password });
  const deleteUser = (id, token, status) => request('DELETE', '/users/' + id, token, status);
  const { token: adminToken } = await login(adminEmail);
  const { token: peerToken } = await login(peerEmail);
  const { token: studentToken } = await login(studentEmail);

  await deleteUser(studentUser, null, 401);
  await deleteUser(studentUser, studentToken, 403);
  await request('GET', '/auth/me', studentToken, 200);
  await deleteUser(adminId, adminToken, 400);
  await request('GET', '/auth/me', adminToken, 200);
  for (const invalidId of ['invalid', '1.5', 0, -1]) await deleteUser(invalidId, adminToken, 400);
  await deleteUser(99999, adminToken, 404);
  console.log('PASS delete authorization, self-delete protection and invalid or missing IDs');

  studentSocket = connectSocket(origin, {
    auth: { token: studentToken }, autoConnect: false, reconnection: false, transports: ['websocket'],
  });
  const connected = once(studentSocket, 'connect', { signal: AbortSignal.timeout(5000) });
  studentSocket.connect();
  await connected;
  const [deleted, [disconnectReason]] = await Promise.all([
    deleteUser(studentUser, adminToken, 200),
    once(studentSocket, 'disconnect', { signal: AbortSignal.timeout(5000) }),
  ]);
  assert.equal(typeof deleted.message, 'string');
  assert.equal(disconnectReason, 'io server disconnect');
  await login(studentEmail, 401);
  await request('GET', '/auth/me', studentToken, 401);
  const users = await request('GET', '/users', adminToken, 200);
  assert(!users.some((user) => user.id === studentUser));
  await deleteUser(studentUser, adminToken, 404);
  console.log('PASS deleted accounts disappear and lose HTTP and Socket.IO access');

  for (const [table, column, id] of [
    ['user', 'UserID', studentUser],
    ['student', 'StudentID', studentId],
    ['notification', 'UserID', studentUser],
    ['notification_email_delivery', 'UserID', studentUser],
    ['draft', 'OwnerID', studentUser],
    ['draft_file', 'DraftID', draftId],
  ]) {
    assert.deepEqual(await sql('SELECT 1 FROM ' + table + ' WHERE ' + column + ' = ?', [id]), [], table);
  }
  await assert.rejects(fs.access(draftPath), { code: 'ENOENT' });
  const sharedRecords = await sql(
    'SELECT g.GroupID, p.ProjectID, t.AssignedToStudentID, s.SubmittedByStudentID, f.UploadedByUserID ' +
    'FROM project_group g JOIN graduation_project p ON p.GroupID = g.GroupID ' +
    'JOIN task t ON t.GroupID = g.GroupID JOIN submission s ON s.TaskID = t.TaskID ' +
    'JOIN `file` f ON f.SubmissionID = s.SubmissionID WHERE f.FileID = ?',
    [fileId]
  );
  assert.deepEqual(sharedRecords, [{
    GroupID: groupId, ProjectID: projectId, AssignedToStudentID: null, SubmittedByStudentID: null, UploadedByUserID: null,
  }]);
  assert.equal(await fs.readFile(sharedPath, 'utf8'), 'shared');
  const replacement = await request('POST', '/users', adminToken, 201, {
    name: 'Replacement student', email: studentEmail, password, role: 'Student',
  });
  assert.notEqual(replacement.id, studentUser);
  await login(studentEmail);
  console.log('PASS private records and draft file removed, shared work preserved, email reusable');

  await deleteUser(supervisorUser, adminToken, 200);
  assert.deepEqual(await sql('SELECT SupervisorID FROM project_group WHERE GroupID = ?', [groupId]), [{ SupervisorID: null }]);
  assert.deepEqual(await sql('SELECT 1 FROM supervisor WHERE SupervisorID = ?', [supervisorId]), []);

  await deleteUser(spareId, adminToken, 200);
  assert.deepEqual(await sql('SELECT 1 FROM admin WHERE UserID = ?', [spareId]), []);
  const results = await Promise.all([deleteUser(peerId, adminToken), deleteUser(adminId, peerToken)]);
  assert(results.includes(200) && (results.includes(401) || results.includes(403)), 'Competing deletes returned ' + results);
  const survivor = results[0] === 200 ? adminId : peerId;
  assert.deepEqual(await sql('SELECT UserID FROM user WHERE Role = ? AND IsActive = 1', ['Administrator']), [{ UserID: survivor }]);
  await request('GET', '/auth/me', survivor === adminId ? adminToken : peerToken, 200);
  console.log('PASS supervisor and other administrator deletion preserve group and active administrator access');
} finally {
  studentSocket?.disconnect();
  if (sockets) await sockets.close();
  else if (server?.listening) await new Promise((resolve) => server.close(resolve));
  await pool?.end();
  if (created && /^gpmp_admin_delete_test_\d+_[a-f0-9]+$/.test(database)) {
    await sql('DROP DATABASE `' + database + '`');
  }
  await connection?.end();
  await fs.rm(draftPath, { force: true });
  await fs.rm(sharedPath, { force: true });
  await fs.rmdir(uploads);
}
