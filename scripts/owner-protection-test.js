// PowerShell: $env:TEST_DB_PORT='3306'; node scripts/owner-protection-test.js
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a local MySQL server.');
const database = 'gpmp_owner_test_' + Date.now() + '_' + randomBytes(3).toString('hex');
const uploads = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-owner-test-'));
Object.assign(process.env, {
  DB_HOST: '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT, DB_NAME: database,
  DB_USER: process.env.TEST_DB_USER || 'root', DB_PASSWORD: process.env.TEST_DB_PASSWORD || '',
  JWT_SECRET: randomBytes(32).toString('hex'), UPLOAD_DIR: uploads,
  APP_ENV: 'development', SMTP_HOST: '', DISABLE_REMINDERS: '1', DISABLE_EMAIL_DELIVERY: '1',
});

let connection, pool, server, created;
const sql = async (statement, params) => (await connection.query(statement, params))[0];
const insert = async (statement, params) => (await sql(statement, params)).insertId;

try {
  connection = await mysql.createConnection({
    host: '127.0.0.1', port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, multipleStatements: true,
  });
  await connection.query('CREATE DATABASE ??', [database]);
  created = true;
  await connection.changeUser({ database });
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await sql(schema.slice(schema.indexOf('CREATE TABLE')));

  const password = 'OwnerTest2026!';
  const nextPassword = 'ChangedOwner2026!';
  const recoveredPassword = 'RecoveredOwner2026!';
  const hash = await bcrypt.hash(password, 10);
  async function fixture(email, role) {
    const id = await insert('INSERT INTO user (Name, Email, Password, Role) VALUES (?, ?, ?, ?)', [role, email, hash, role]);
    await insert('INSERT INTO ?? (UserID) VALUES (?)', [role === 'Administrator' ? 'admin' : 'student', id]);
    return id;
  }
  const ownerEmail = 'owner@example.test';
  const peerEmail = 'peer@example.test';
  const studentEmail = 'student@example.test';
  const ownerId = await fixture(ownerEmail, 'Administrator');
  const peerId = await fixture(peerEmail, 'Administrator');
  const studentId = await fixture(studentEmail, 'Student');
  await sql('INSERT INTO app_owner (OwnerID, UserID) VALUES (1, ?)', [ownerId]);
  const groupId = await insert('INSERT INTO project_group (GroupName) VALUES (?)', ['Owner test group']);
  const projectId = await insert('INSERT INTO graduation_project (GroupID, ProjectTitle) VALUES (?, ?)', [groupId, 'Owner test project']);

  const migration = await fs.readFile(new URL('../database/migrations/007_owner_account.sql', import.meta.url), 'utf8');
  await sql(migration);
  await sql(migration);
  const ownerRows = () => sql('SELECT OwnerID, UserID FROM app_owner');
  assert.deepEqual(await ownerRows(), [{ OwnerID: 1, UserID: ownerId }]);
  await assert.rejects(sql('INSERT INTO app_owner (OwnerID, UserID) VALUES (1, ?)', [peerId]), { code: 'ER_DUP_ENTRY' });
  await assert.rejects(sql('INSERT INTO app_owner (OwnerID, UserID) VALUES (2, ?)', [peerId]));
  await assert.rejects(sql('DELETE FROM user WHERE UserID = ?', [ownerId]), { code: 'ER_ROW_IS_REFERENCED_2' });
  await assert.rejects(sql('UPDATE user SET IsActive = 0 WHERE UserID = ?', [ownerId]), { sqlState: '45000' });
  await assert.rejects(sql("UPDATE user SET Role = 'Student' WHERE UserID = ?", [ownerId]), { sqlState: '45000' });

  ({ pool } = await import('../src/server/config/db.js'));
  const { default: app } = await import('../src/server/app.js');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';

  async function request(method, route, token, expectedStatus, body) {
    const response = await fetch(origin + route, {
      method,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    const statuses = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
    assert(statuses.includes(response.status), method + ' ' + route + ' returned ' + response.status + ' ' + JSON.stringify(data));
    if (response.status >= 400) assert.doesNotMatch(JSON.stringify(data), /sqlState|sqlMessage|ER_[A-Z_]+|foreign key constraint|stack/i);
    return data;
  }
  const login = (email, candidate = password, status = 200) =>
    request('POST', '/auth/login', null, status, { email, password: candidate });
  const { token: ownerToken } = await login(ownerEmail);
  const { token: peerToken } = await login(peerEmail);
  const { token: studentToken } = await login(studentEmail);
  const ownerRoute = '/users/' + ownerId;
  const studentRoute = '/users/' + studentId;
  const credentials = () => sql(
    'SELECT Name, Email, Password, Role, IsActive, FailedLoginAttempts, LockedUntil, ResetTokenHash, ResetTokenExpires, TokenVersion FROM user WHERE UserID = ?',
    [ownerId]
  );
  const ownerBefore = await credentials();
  const sharedProject = () => sql('SELECT * FROM graduation_project WHERE ProjectID = ?', [projectId]);
  const projectBefore = await sharedProject();
  for (const user of [
    await request('GET', '/auth/me', ownerToken, 200),
    await request('GET', ownerRoute, peerToken, 200),
  ]) {
    assert.equal(user.isOwner, true);
    assert.equal(user.role, 'Administrator');
  }
  for (const token of [peerToken, studentToken]) {
    assert.equal((await request('GET', '/auth/me', token, 200)).isOwner, false);
  }
  for (const token of [ownerToken, peerToken]) {
    for (const filter of ['', '?role=Administrator', '?search=owner', '?active=true']) {
      const users = await request('GET', '/users' + filter, token, 200);
      assert(!users.some((user) => user.id === ownerId), 'Owner must not appear in any Users list');
    }
    assert((await request('GET', '/users', token, 200)).some((user) => user.id === peerId));
  }

  const newProfile = { name: 'Updated Owner', email: 'updated-owner@example.test' };
  await request('PATCH', ownerRoute + '/status', peerToken, 403, { isActive: false });
  await request('DELETE', ownerRoute, peerToken, 403);
  await request('PUT', ownerRoute, peerToken, 403, newProfile);
  await request('POST', ownerRoute + '/reset-password', peerToken, 403, { password: nextPassword });
  await request('POST', ownerRoute + '/unlock', peerToken, 403);
  await request('PATCH', ownerRoute + '/status', ownerToken, [400, 403], { isActive: false });
  await request('DELETE', ownerRoute, ownerToken, [400, 403]);
  await request('POST', '/users', peerToken, 400, {
    name: 'Another administrator', email: 'another@example.test', password, role: 'Administrator', isOwner: true,
  });
  await request('PUT', '/users/' + peerId, peerToken, 400, {
    name: 'Peer administrator', email: peerEmail, isOwner: true,
  });
  assert.deepEqual(await credentials(), ownerBefore);
  assert.deepEqual(await sharedProject(), projectBefore);
  assert.deepEqual(await ownerRows(), [{ OwnerID: 1, UserID: ownerId }]);

  const updated = await request('PUT', ownerRoute, ownerToken, 200, newProfile);
  assert.equal(updated.name, newProfile.name);
  assert.equal(updated.email, newProfile.email);
  assert.equal(updated.isOwner, true);
  await request('POST', '/auth/change-password', ownerToken, 200, {
    currentPassword: password, newPassword: nextPassword,
  });
  await login(newProfile.email, nextPassword);

  const recoveryToken = randomBytes(32).toString('hex');
  const recoveryHash = createHash('sha256').update(recoveryToken).digest('hex');
  await sql('UPDATE user SET ResetTokenHash = ?, ResetTokenExpires = DATE_ADD(NOW(), INTERVAL 10 MINUTE) WHERE UserID = ?', [
    recoveryHash, ownerId,
  ]);
  await request('POST', '/auth/reset-password', null, 200, { token: recoveryToken, password: recoveredPassword });
  await login(newProfile.email, nextPassword, 401);
  assert.equal((await login(newProfile.email, recoveredPassword)).user.isOwner, true);

  const student = await request('PUT', studentRoute, peerToken, 200, { name: 'Updated Student', email: studentEmail });
  assert.equal(student.name, 'Updated Student');
  assert.equal((await request('PATCH', studentRoute + '/status', peerToken, 200, { isActive: false })).isActive, false);
  await request('DELETE', studentRoute, peerToken, 200);
  await request('GET', studentRoute, peerToken, 404);
  assert.deepEqual(await sharedProject(), projectBefore);
  console.log('PASS owner authorization, database protections, account recovery and non-owner management');
} finally {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  await pool?.end();
  if (created) await connection.query('DROP DATABASE ??', [database]);
  await connection?.end();
  await fs.rmdir(uploads);
}
