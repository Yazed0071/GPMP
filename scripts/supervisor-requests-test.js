// PowerShell: $env:TEST_DB_PORT='3306'; node scripts/supervisor-requests-test.js
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { io as connectSocket } from 'socket.io-client';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a local disposable MySQL server.');
const database = `gpmp_supervisor_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const uploads = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-supervisor-test-'));
const sqlOptions = { host: '127.0.0.1', port: Number(process.env.TEST_DB_PORT), user: 'root', password: '' };
Object.assign(process.env, {
  DB_HOST: sqlOptions.host, DB_PORT: String(sqlOptions.port), DB_NAME: database,
  DB_USER: sqlOptions.user, DB_PASSWORD: sqlOptions.password,
  JWT_SECRET: randomBytes(32).toString('hex'), UPLOAD_DIR: uploads,
  APP_ENV: 'development', SMTP_HOST: '', DISABLE_REMINDERS: '1', DISABLE_EMAIL_DELIVERY: '1',
});

let connection, pool, server, sockets, doctorSocket, created;
const sql = async (statement, params) => (await connection.query(statement, params))[0];
const insert = async (statement, params) => (await sql(statement, params)).insertId;

try {
  connection = await mysql.createConnection({ ...sqlOptions, multipleStatements: true });
  await sql('CREATE DATABASE `' + database + '`');
  created = true;
  await sql('USE `' + database + '`');
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await sql(schema.slice(schema.indexOf('CREATE TABLE')));

  const password = 'SupervisorTest2026';
  const hash = await bcrypt.hash(password, 10);
  const email = (name) => `${name}@example.test`;
  const user = (name, role, active = true) => insert(
    'INSERT INTO `user` (Name, Email, Password, Role, IsActive) VALUES (?, ?, ?, ?, ?)',
    [name, email(name), hash, role, active]
  );
  async function supervisor(name, capacity) {
    return insert('INSERT INTO supervisor (UserID, NumberOfGroups) VALUES (?, ?)', [
      await user(name, 'Supervisor'), capacity,
    ]);
  }
  const group = (name, supervisorId = null) => insert(
    'INSERT INTO project_group (GroupName, SupervisorID) VALUES (?, ?)', [name, supervisorId]
  );
  async function student(name, groupId, gpa, active = true) {
    return insert('INSERT INTO student (UserID, GroupID, GPA) VALUES (?, ?, ?)', [
      await user(name, 'Student', active), groupId, gpa,
    ]);
  }

  await insert('INSERT INTO admin (UserID) VALUES (?)', [await user('admin', 'Administrator')]);
  const docA = await supervisor('doc-a', 3);
  const docB = await supervisor('doc-b', 1);
  const a = await group('Group A');
  const b = await group('Group B');
  const c = await group('Group C');
  const manual = await group('Manual group');
  const tied = await group('Tied group');
  const legacy = await group('Existing assignment', docA);
  const studentA = await student('student-a', a, 3.55);
  await student('student-a-teammate', a, 3.10);
  await student('student-b', b, 3.99);
  await student('student-b-teammate', b, 1.00);
  await student('student-c', c, 3.80);
  const missingGpa = await student('student-c-teammate', c, null);
  await student('student-c-inactive', c, 4.00, false);
  await student('student-manual', manual, 3.10);
  await student('student-tied', tied, 3.80);
  await student('student-legacy', legacy, 3.15);
  const groupTask = await insert('INSERT INTO task (GroupID, Title) VALUES (?, ?)', [b, 'Private task']);
  const groupFile = await insert('INSERT INTO `file` (GroupID, FileName, FilePath) VALUES (?, ?, ?)', [
    b, 'private.txt', 'private.txt',
  ]);
  const assignments = async (...ids) => (await sql(
    'SELECT SupervisorID FROM project_group WHERE GroupID IN (?) ORDER BY GroupID', [ids]
  )).map((row) => row.SupervisorID);

  ({ pool } = await import('../src/server/config/db.js'));
  const { default: app } = await import('../src/server/app.js');
  const { initSocket } = await import('../src/server/socket.js');
  server = app.listen(0, '127.0.0.1');
  sockets = initSocket(server);
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function request(method, route, token, expectedStatus, body) {
    const response = await fetch(`${origin}/api${route}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    if (expectedStatus !== undefined) {
      assert.equal(response.status, expectedStatus, `${method} ${route} returned ${JSON.stringify(data)}`);
      return data;
    }
    return response.status;
  }

  async function login(name) {
    const { token } = await request('POST', '/auth/login', null, 200, { email: email(name), password });
    return token;
  }
  const admin = await login('admin');
  const tokenA = await login('student-a');
  const teammateA = await login('student-a-teammate');
  const tokenB = await login('student-b');
  const tokenC = await login('student-c');
  const tokenManual = await login('student-manual');
  const tokenTied = await login('student-tied');
  const tokenLegacy = await login('student-legacy');
  const doctorB = await login('doc-b');
  const choose = (token, supervisorId, status, extra) => request(
    'POST', '/supervisors/choose', token, status, { supervisorId, ...extra }
  );
  const choice = (token) => request('GET', '/supervisors/my-choice', token, 200);
  const allocation = (semesterName, requestsOpen, status = 200) => request(
    'PATCH', '/supervisors/allocation', admin, status, { semesterName, requestsOpen }
  );
  const requests = () => request('GET', '/supervisors/requests', admin, 200);
  const decide = (id, decision, token = admin, status) => request('POST', `/supervisors/requests/${id}/${decision}`, token, status);
  const chat = (groupId) => `/chat/messages?groupId=${groupId}&channel=Group`;

  const settings = await request('GET', '/supervisors/allocation', admin, 200);
  assert.equal(settings.requestsOpen, false);
  await choose(tokenA, docA, 409);
  await request('GET', '/supervisors/requests', null, 401);
  await request('GET', '/supervisors/requests', tokenA, 403);
  await request('GET', '/supervisors/requests', doctorB, 403);
  await request('PATCH', '/supervisors/allocation', tokenA, 403, { requestsOpen: true });
  const firstSemester = 'Allocation test semester';
  const nextSemester = 'Next test semester';
  const finalSemester = 'Manual assignment cleared pending allocations';
  await allocation(firstSemester, true);
  assert.equal((await choice(tokenLegacy)).canChange, false);
  await choose(tokenLegacy, docB, 409);

  const { request: originalRequest } = await choose(tokenA, docB, 200, { groupId: b });
  assert.equal((await choice(tokenA)).request.supervisorId, docB);
  assert.equal((await choice(tokenB)).request, null);
  await choose(teammateA, docA, 200);
  assert.equal((await choice(tokenA)).groupId, a);
  await choose(tokenB, docB, 200);
  await choose(tokenC, docB, 200);
  await allocation('Unexpected rename', true, 409);
  assert.deepEqual(await assignments(a, b, c), [null, null, null]);
  const pendingChoice = await choice(tokenA);
  assert.equal(pendingChoice.supervisorId, null);
  assert.equal(pendingChoice.request.status, 'Pending');
  assert.equal(pendingChoice.request.supervisorId, docA);
  assert.notEqual(pendingChoice.request.id, originalRequest.id);
  assert.equal((await choose(tokenA, docA, 200)).request.id, pendingChoice.request.id);
  assert.doesNotMatch(JSON.stringify(pendingChoice), /"[^"\n]*gpa[^"\n]*"\s*:/i);

  const listed = await requests();
  assert.equal(listed.filter((entry) => entry.groupId === a).length, 1);
  const requestA = listed.find((entry) => entry.groupId === a);
  const requestB = listed.find((entry) => entry.groupId === b);
  const requestC = listed.find((entry) => entry.groupId === c);
  await decide(requestB.id, 'approve', tokenB, 403);
  await decide(requestB.id, 'reject', doctorB, 403);
  await decide(requestA.id, 'approve', admin, 409);

  await request('PUT', '/groups/' + b, tokenA, 403, { studentIds: [studentA] });
  await request('PUT', '/groups/' + b, admin, 409, { studentIds: [studentA] });
  await request('PUT', '/profile', tokenA, 200, { name: 'student-a', groupId: b });
  assert.equal((await request('GET', '/auth/me', tokenA, 200)).groupId, a);
  for (const route of ['/groups/' + b, '/tasks/' + groupTask, '/files/' + groupFile + '/download', chat(b)]) {
    await request('GET', route, tokenA, 403);
    await request('GET', route, doctorB, 403);
  }

  doctorSocket = connectSocket(origin, {
    auth: { token: doctorB }, autoConnect: false, reconnection: false, transports: ['websocket'],
  });
  const connected = once(doctorSocket, 'connect', { signal: AbortSignal.timeout(5000) });
  doctorSocket.connect();
  await connected;
  const doctorRooms = sockets.sockets.sockets.get(doctorSocket.id).rooms;
  assert.equal(doctorRooms.has(`group:${b}`), false);
  assert.equal(doctorRooms.has(`group:${c}`), false);
  console.log('PASS period controls, single request per team, and pending access isolation');

  await allocation(firstSemester, false);
  await choose(tokenA, docA, 409);
  await decide(originalRequest.id, 'approve', admin, 404);
  await decide(originalRequest.id, 'reject', admin, 404);
  assert.deepEqual((await choice(tokenA)).request, pendingChoice.request);
  await decide(requestB.id, 'approve', admin, 409);
  await sql('UPDATE student SET GPA = ? WHERE StudentID = ?', [3.75, missingGpa]);
  const competing = (await requests()).filter((entry) => entry.supervisorId === docB);
  assert.deepEqual(competing.map((entry) => entry.groupId), [b, c]);
  assert.deepEqual(competing.map((entry) => Number(entry.highestGpa)), [3.99, 3.80]);
  await decide(requestC.id, 'approve', admin, 409);
  const approvals = await Promise.all([
    decide(requestB.id, 'approve'), decide(requestC.id, 'approve'), decide(requestB.id, 'approve'),
  ]);
  assert.equal(approvals[1], 409);
  assert.deepEqual(approvals.toSorted(), [200, 409, 409]);
  assert.deepEqual(await assignments(a, b, c), [null, docB, null]);
  assert.equal(doctorRooms.has(`group:${b}`), true);
  assert.equal(doctorRooms.has(`group:${c}`), false);
  await request('GET', chat(b), doctorB, 200);
  await request('GET', chat(c), doctorB, 403);
  await request('GET', '/tasks/' + groupTask, doctorB, 200);
  await decide(requestB.id, 'approve', admin, 409);
  await decide(requestC.id, 'approve', admin, 409);
  await decide(requestC.id, 'reject', admin, 200);
  await decide(requestC.id, 'reject', admin, 409);
  assert.equal((await choice(tokenC)).request.status, 'Rejected');
  assert.deepEqual(await assignments(c), [null]);
  await decide(requestA.id, 'approve', admin, 200);
  assert.equal((await choice(tokenA)).request.status, 'Approved');
  assert.deepEqual(await assignments(a, b, c), [docA, docB, null]);
  console.log('PASS complete-GPA requirement, highest-member priority, concurrent approval, rejection, and room refresh');

  await allocation(nextSemester, true);
  assert.equal((await choice(tokenA)).canChange, false);
  assert.equal((await choice(tokenC)).request, null);
  await choose(tokenA, docB, 409);
  await choose(tokenC, docB, 409);
  await choose(tokenManual, docA, 200);
  const manualRequest = (await requests()).find((entry) => entry.groupId === manual);
  await request('PUT', '/groups/' + manual, admin, 200, { supervisorId: docA });
  assert.equal((await choice(tokenManual)).canChange, false);
  assert.deepEqual(await assignments(manual), [docA]);
  assert.equal((await requests()).some((entry) => entry.id === manualRequest.id && entry.status === 'Pending'), false);
  await allocation(finalSemester, true);
  console.log('PASS existing assignments stay locked and manual assignment clears pending requests');

  await request('PATCH', '/supervisors/' + docB, admin, 200, { numberOfGroups: 2 });
  await choose(tokenC, docB, 200);
  await choose(tokenTied, docB, 200);
  const tiedRequests = (await requests()).filter((entry) => entry.supervisorId === docB && entry.status === 'Pending');
  assert.equal(tiedRequests.length, 2);
  await allocation(finalSemester, false);
  const tiedApprovals = await Promise.all(tiedRequests.map((entry) => decide(entry.id, 'approve')));
  assert.deepEqual(tiedApprovals.toSorted(), [200, 409]);
  assert.equal((await assignments(c, tied)).filter((id) => id === docB).length, 1);
  console.log('PASS tied groups can compete for the final place without overfilling capacity');
} finally {
  doctorSocket?.disconnect();
  if (sockets) await sockets.close();
  else if (server?.listening) await new Promise((resolve) => server.close(resolve));
  await pool?.end();
  if (created && /^gpmp_supervisor_test_\d+_[a-f0-9]+$/.test(database)) {
    await sql('DROP DATABASE `' + database + '`');
  }
  await connection?.end();
  await fs.rmdir(uploads);
}
