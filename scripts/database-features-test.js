// Creates disposable databases and uploads on a separately supplied local MySQL port.
// Example (PowerShell): $env:TEST_DB_PORT='33317'; npm run test:database
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import mysql from 'mysql2/promise';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a disposable local MySQL instance.');
const database = `gpmp_features_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const freshDatabase = `${database}_fresh`;
const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-feature-uploads-'));
Object.assign(process.env, {
  DB_HOST: '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT, DB_NAME: database,
  DB_USER: process.env.TEST_DB_USER || 'root', DB_PASSWORD: process.env.TEST_DB_PASSWORD || '',
  JWT_SECRET: randomBytes(32).toString('hex'), UPLOAD_DIR: uploadDir,
  SMTP_HOST: '', DISABLE_REMINDERS: '1', DISABLE_EMAIL_DELIVERY: '1', APP_ENV: 'development',
});
const connection = await mysql.createConnection({
  host: '127.0.0.1', port: Number(process.env.DB_PORT), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, multipleStatements: true,
});
let pool;
let server;
let io;
let checks = 0;
const passed = (name) => { checks++; console.log(`PASS ${name}`); };
const sql = async (statement, params) => (await connection.query(statement, params))[0];

function child(script, env = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [script], { env: { ...process.env, ...env }, stdio: 'inherit' });
    proc.on('error', reject);
    proc.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`${script} exited ${code}`)));
  });
}

try {
  await sql(`CREATE DATABASE \`${database}\``);
  await sql(`USE \`${database}\``);
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  // Start with the legacy schema before the newer migrations.
  const legacy = schema
    .replace(/CREATE TABLE (?:IF NOT EXISTS )?(?:app_owner|draft_file|draft|notification_email_delivery|supervisor_allocation|supervisor_request|chat_attachment|group_examiner|proposal_examiner_review) \([\s\S]*?;\r?\n/g, '')
    .replace(/INSERT IGNORE INTO supervisor_allocation [\s\S]*?;\r?\n/g, '')
    .replace(/^  EditedAt\s+DATETIME\(3\) NULL,\r?\n/m, '')
    .replace(/^  IsGroupPrivate\s+[^\r\n]*\r?\n/m, '')
    .replace(/(CHECK \(MsgType IN \('Group', 'Staff'), 'Students'/, '$1')
    .replace(/^DROP TRIGGER IF EXISTS protect_owner_account;\r?\nCREATE TRIGGER protect_owner_account[\s\S]*?^END;\r?\n/m, '')
    .replace(/(?:DROP TRIGGER IF EXISTS|CREATE TRIGGER) suppress_notification_emails[\s\S]*?;\r?\n/g, '')
    .replace(/UPDATE notification_email_delivery SET[\s\S]*?;\r?\n/g, '');
  await sql(legacy);
  ({ pool } = await import('../src/server/config/db.js'));
  const { seed } = await import('../database/seed.js');
  await seed(pool, { legacy: true });
  const { insertId: studentEventId } = await sql(`INSERT INTO important_date (CalendarID, CreatedByUserID, Title, EventDate)
    SELECT c.CalendarID, s.UserID, 'Legacy student event', CURRENT_TIMESTAMP
    FROM calendar c JOIN student s ON s.GroupID = c.GroupID LIMIT 1`);
  const { insertId: orphanEventId } = await sql(`INSERT INTO important_date (CalendarID, Title, EventDate)
    SELECT CalendarID, 'Legacy event with deleted creator', CURRENT_TIMESTAMP
    FROM calendar WHERE GroupID IS NOT NULL LIMIT 1`);
  await sql(await fs.readFile(new URL('../database/migrations/003_email_delivery.sql', import.meta.url), 'utf8'));
  const [{ UserID: recipient }] = await sql('SELECT MIN(UserID) AS UserID FROM `user`');
  const insertQueue = (status, claim = null) => sql(
    `INSERT INTO notification_email_delivery
       (UserID, Recipient, Subject, TextBody, HtmlBody, Status, ClaimToken, ClaimExpiresAt)
     VALUES (?, 'recipient@example.test', ?, 'Test', '<p>Test</p>', ?, ?, IF(? IS NULL, NULL, UTC_TIMESTAMP()))`,
    [recipient, status, status, claim, claim]
  );
  await insertQueue('pending');
  await insertQueue('sending', 'legacy-claim');
  await insertQueue('sent');

  const before = await sql('SELECT UserID, Name, Email, Password FROM `user` ORDER BY UserID');
  const assignments = () => sql('SELECT GroupID, SupervisorID FROM project_group ORDER BY GroupID');
  const legacyExaminers = await sql('SELECT GroupID, ExaminerID FROM project_group WHERE ExaminerID IS NOT NULL ORDER BY GroupID');
  const examinerAssignments = () => sql('SELECT GroupID, ExaminerID FROM group_examiner ORDER BY GroupID');
  const examinerReviews = () => sql(`SELECT ProposalID, ExaminerID, Decision, Feedback, ReviewedAt, ReviewerUserID
    FROM proposal_examiner_review ORDER BY ProposalID, ExaminerID`);
  const legacyReviews = await sql(`SELECT pr.ProposalID, e.ExaminerID, 'approve' AS Decision,
    pr.ExaminerFeedback AS Feedback, pr.ExaminerReviewedAt AS ReviewedAt, pr.ExaminerReviewedByUserID AS ReviewerUserID
    FROM proposal pr JOIN examiner e ON e.UserID = pr.ExaminerReviewedByUserID
    WHERE pr.Status = 'Approved' ORDER BY pr.ProposalID, e.ExaminerID`);
  const chatHistory = () => sql('SELECT ChatID, GroupID, MsgType, MsgDate, MessageText FROM chat_message ORDER BY ChatID');
  const assignmentsBefore = await assignments();
  const chatBefore = await chatHistory();
  assert(assignmentsBefore.some((group) => group.SupervisorID !== null));
  assert(chatBefore.length > 0);
  const settings = () => sql('SELECT SemesterName, RequestsOpen FROM supervisor_allocation WHERE AllocationID = 1');
  const queue = () => sql(`SELECT Status, NextAttemptAt, ClaimToken, ClaimExpiresAt
    FROM notification_email_delivery ORDER BY EmailDeliveryID`);
  const owners = () => sql('SELECT OwnerID, UserID FROM app_owner');
  const studentEventPrivacy = () => sql('SELECT IsGroupPrivate FROM important_date WHERE DeadlineID = ?', [studentEventId]);
  const addStudentsChat = () => sql(
    "INSERT INTO chat_message (GroupID, MsgType, MessageText) VALUES (?, 'Students', 'Migration test')",
    [chatBefore[0].GroupID]
  );
  await assert.rejects(addStudentsChat(), /chk_chat_type/);
  await child('database/migrate.js');
  assert(legacyReviews.length > 0);
  assert.deepEqual(await examinerAssignments(), legacyExaminers);
  assert.deepEqual(await examinerReviews(), legacyReviews);
  await sql('UPDATE proposal_examiner_review SET Feedback = ? WHERE ProposalID = ? AND ExaminerID = ?',
    ['Saved individual feedback edit', legacyReviews[0].ProposalID, legacyReviews[0].ExaminerID]);
  const editedReviews = await examinerReviews();
  assert.deepEqual(await studentEventPrivacy(), [{ IsGroupPrivate: 1 }]);
  assert.deepEqual(await sql('SELECT IsGroupPrivate FROM important_date WHERE DeadlineID = ?', [orphanEventId]), [{ IsGroupPrivate: 1 }]);
  await sql('DELETE FROM important_date WHERE DeadlineID = ?', [orphanEventId]);
  assert.equal((await sql('SELECT COUNT(*) AS n FROM important_date WHERE IsGroupPrivate = 0'))[0].n > 0, true);
  assert.deepEqual(await owners(), []);
  const [{ UserID: ownerUserId }] = await sql("SELECT UserID FROM `user` WHERE Role = 'Administrator' AND IsActive = 1");
  await sql('INSERT INTO app_owner (OwnerID, UserID) VALUES (1, ?)', [ownerUserId]);
  assert.deepEqual(await chatHistory(), chatBefore);
  const { insertId: studentsChatId } = await addStudentsChat();
  const migratedChat = await chatHistory();
  assert.deepEqual(await settings(), [{ SemesterName: 'Current semester', RequestsOpen: 0 }]);
  const suppressed = { Status: 'preview', NextAttemptAt: null, ClaimToken: null, ClaimExpiresAt: null };
  const oldQueue = await queue();
  assert.deepEqual(oldQueue.slice(0, 2), [suppressed, suppressed]);
  assert.equal(oldQueue[2].Status, 'sent');
  await insertQueue('pending');
  assert.deepEqual((await queue()).at(-1), suppressed);
  await sql("UPDATE supervisor_allocation SET SemesterName = 'Custom closed semester' WHERE AllocationID = 1");
  const savedQueue = await queue();
  await child('database/migrate.js');
  assert.deepEqual(await examinerAssignments(), legacyExaminers);
  assert.deepEqual(await examinerReviews(), editedReviews);
  assert.deepEqual(await sql("SELECT ProposalID FROM proposal WHERE Status = 'Approved' ORDER BY ProposalID"),
    legacyReviews.map(({ ProposalID }) => ({ ProposalID })));
  assert.deepEqual(await studentEventPrivacy(), [{ IsGroupPrivate: 1 }]);
  await sql('DELETE FROM important_date WHERE DeadlineID = ?', [studentEventId]);
  assert.deepEqual(await sql('SELECT UserID, Name, Email, Password FROM `user` ORDER BY UserID'), before);
  assert.deepEqual(await assignments(), assignmentsBefore);
  assert.deepEqual(await chatHistory(), migratedChat);
  await sql('DELETE FROM chat_message WHERE ChatID = ?', [studentsChatId]);
  assert.deepEqual(await owners(), [{ OwnerID: 1, UserID: ownerUserId }]);
  await assert.rejects(sql('UPDATE `user` SET IsActive = 0 WHERE UserID = ?', [ownerUserId]), { sqlState: '45000' });
  await assert.rejects(sql("UPDATE `user` SET Role = 'Student' WHERE UserID = ?", [ownerUserId]), { sqlState: '45000' });
  await assert.rejects(sql('DELETE FROM `user` WHERE UserID = ?', [ownerUserId]), { code: 'ER_ROW_IS_REFERENCED_2' });
  assert.deepEqual(await settings(), [{ SemesterName: 'Custom closed semester', RequestsOpen: 0 }]);
  assert.deepEqual(await queue(), savedQueue);
  passed('Repeated migrations preserve existing users and password hashes');
  passed('Supervisor assignments, the closed request window and all chat channels survive upgrade');
  passed('Examiner assignments and past approvals are backfilled once and individual feedback edits survive reruns');
  passed('Repeated migrations preserve the owner assignment and database guards');
  passed('Calendar privacy is backfilled for legacy student group events and survives rerunning migrations');
  passed('Legacy pending and sending emails are suppressed and the trigger blocks new legacy queue entries');

  await sql(`CREATE DATABASE \`${freshDatabase}\``);
  await sql(`USE \`${freshDatabase}\``);
  await sql(schema);
  const tables = (await sql('SHOW TABLES')).map((row) => Object.values(row)[0]);
  const upgradedTables = (await sql(`SHOW TABLES FROM \`${database}\``)).map((row) => Object.values(row)[0]);
  assert.equal(tables.length, 29);
  assert.deepEqual(upgradedTables.sort(), tables.slice().sort());
  for (const table of tables) {
    const fresh = (await sql(`SHOW CREATE TABLE \`${table}\``))[0]['Create Table'];
    const upgraded = (await sql(`SHOW CREATE TABLE \`${database}\`.\`${table}\``))[0]['Create Table'];
    assert.equal(fresh.replace(/ AUTO_INCREMENT=\d+/g, ''), upgraded.replace(/ AUTO_INCREMENT=\d+/g, ''), table);
  }
  const readTriggers = async () => (await sql('SHOW TRIGGERS')).map((row) => ({
    name: row.Trigger, event: row.Event, table: row.Table, timing: row.Timing,
    statement: row.Statement.replace(/\r\n/g, '\n'),
  })).sort((first, second) => first.name.localeCompare(second.name));
  const freshTriggers = await readTriggers();
  assert.deepEqual(freshTriggers.map((row) => row.name), ['protect_owner_account', 'suppress_notification_emails']);
  await sql(`USE \`${database}\``);
  assert.deepEqual(await readTriggers(), freshTriggers);
  passed(`Fresh and migrated schemas match for all ${tables.length} tables and their triggers`);

  const { default: app } = await import('../src/server/app.js');
  const { initSocket } = await import('../src/server/socket.js');
  server = app.listen(0, '127.0.0.1');
  io = initSocket(server);
  await new Promise((resolve) => server.listening ? resolve() : server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function api(method, endpoint, token, body, expected = 200) {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + endpoint, {
      method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });
    const raw = await response.text();
    assert.equal(response.status, expected, `${method} ${endpoint}: ${raw}`);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return raw; }
  }
  const login = async (name) => (await api('POST', '/auth/login', null,
    { email: `${name}@gpmp.edu`, password: 'Gpmp@2026' })).token;
  const student = await login('student1');
  const peer = await login('student2');
  const examiner = await login('examiner1');
  const admin = await login('admin');
  const supervisor = await login('supervisor1');
  const alumni = await login('alumni1');

  const tasksBefore = await api('GET', '/tasks?groupId=1', student);
  const notificationsBefore = await sql('SELECT COUNT(*) AS n FROM notification');
  let draft = await api('PUT', '/drafts/task/1', student, { data: { title: '', description: 'Work in progress' }, version: 0 });
  assert.equal((await api('GET', '/drafts/task/1', student)).id, draft.id);
  assert.equal(await api('GET', '/drafts/task/1', peer), null);
  await api('GET', '/drafts/task/2', student, null, 403);
  await api('PUT', '/drafts/task/1', examiner, { data: {} }, 403);
  await api('PUT', '/drafts/task/1', student, { data: { title: 'Old tab' }, version: 0 }, 409);
  await api('PUT', '/drafts/task/4', alumni, { data: {}, version: 0 }, 409);
  await api('PUT', '/drafts/task/1', student, { data: { title: ['invalid'] }, id: draft.id, version: draft.version }, 400);
  const oldDraft = draft;
  const updateResults = await Promise.all([
    fetch(base + '/drafts/task/1', { method: 'PUT', headers: { Authorization: `Bearer ${student}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { title: null }, id: draft.id, version: draft.version }) }),
    fetch(base + '/drafts/task/1', { method: 'PUT', headers: { Authorization: `Bearer ${student}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { title: 'Concurrent save' }, id: draft.id, version: draft.version }) }),
  ]);
  assert.deepEqual(updateResults.map((response) => response.status).sort(), [200, 409]);
  await Promise.all(updateResults.map((response) => response.text()));
  draft = await api('GET', '/drafts/task/1', student);
  assert.equal(draft.version, oldDraft.version + 1);
  await api('DELETE', `/drafts/task/1?version=${oldDraft.version}&id=${draft.id}`, student, null, 409);
  assert.deepEqual(await api('GET', '/tasks?groupId=1', student), tasksBefore);
  assert.deepEqual(await sql('SELECT COUNT(*) AS n FROM notification'), notificationsBefore);
  passed('Incomplete task drafts stay private and do not affect tasks or notifications');
  passed('Concurrent saves, stale deletes, malformed data and archived groups are protected');

  const task = await api('POST', '/tasks', student,
    { groupId: 1, title: 'Draft publication test', draftId: draft.id, draftVersion: draft.version }, 201);
  assert.equal(await api('GET', '/drafts/task/1', student), null);
  await api('POST', '/tasks', student,
    { groupId: 1, title: 'Duplicate publication', draftId: draft.id, draftVersion: draft.version }, 404);
  passed('Publishing consumes a draft once');

  const form = new FormData();
  form.append('data', JSON.stringify({ source: 'unfinished link', notes: 'Saved notes' }));
  form.append('version', '0');
  form.append('files', new Blob(['private draft attachment']), 'draft.txt');
  draft = await api('PUT', `/drafts/submission/${task.id}`, student, form);
  assert.equal(draft.files.length, 1);
  const file = draft.files[0];
  const download = `/drafts/submission/${task.id}/files/${file.id}`;
  assert.equal(await api('GET', download, student), 'private draft attachment');
  await api('GET', download, peer, null, 404);
  assert.equal((await api('GET', `/tasks/${task.id}`, student)).submissions.length, 0);
  const invalid = new FormData();
  for (const [key, value] of Object.entries({ taskId: task.id, draftId: draft.id, draftVersion: draft.version, source: 'invalid' })) invalid.append(key, String(value));
  await api('POST', '/submissions', student, invalid, 400);
  assert.equal(await api('GET', download, student), 'private draft attachment');
  passed('Draft attachments persist privately and survive failed publication');

  const publish = new FormData();
  for (const [key, value] of Object.entries({ taskId: task.id, draftId: draft.id, draftVersion: draft.version, notes: 'Final notes' })) publish.append(key, String(value));
  const submission = await api('POST', '/submissions', student, publish, 201);
  assert.equal(submission.files.length, 1);
  assert.equal(submission.notes, 'Final notes');
  assert.equal(await api('GET', `/drafts/submission/${task.id}`, student), null);
  assert.equal(await api('GET', `/files/${submission.files[0].id}/download`, student), 'private draft attachment');
  passed('Publishing transfers draft attachments to the submission');

  const discard = new FormData();
  discard.append('data', '{}');
  discard.append('version', '0');
  discard.append('files', new Blob(['discard attachment']), 'discard.txt');
  const discarded = await api('PUT', `/drafts/submission/${task.id}`, student, discard);
  const [diskFile] = await sql('SELECT FilePath FROM draft_file WHERE DraftID = ?', [discarded.id]);
  await api('DELETE', `/drafts/submission/${task.id}?version=${discarded.version}&id=${discarded.id}`, student, null, 204);
  await assert.rejects(fs.stat(path.join(uploadDir, diskFile.FilePath)), { code: 'ENOENT' });
  passed('Discarding drafts removes their stored attachments');

  const cascadeForm = new FormData();
  cascadeForm.append('data', '{}');
  cascadeForm.append('version', '0');
  cascadeForm.append('files', new Blob(['parent deletion']), 'parent.txt');
  const cascadeDraft = await api('PUT', `/drafts/submission/${task.id}`, student, cascadeForm);
  const [cascadeFile] = await sql('SELECT FilePath FROM draft_file WHERE DraftID = ?', [cascadeDraft.id]);

  const ann = await api('PUT', '/drafts/announcement/0', supervisor,
    { data: { title: '', content: 'Incomplete', audience: 'group', groupId: 1 }, version: 0 });
  assert.equal(await api('GET', '/drafts/announcement/0', admin), null);
  await api('PUT', '/drafts/announcement/0', student, { data: {} }, 403);
  const announcement = await api('POST', '/announcements', supervisor,
    { title: 'Published draft', content: 'Final content', groupId: 1, targetRole: 'Student', draftId: ann.id, draftVersion: ann.version }, 201);
  assert.equal(await api('GET', '/drafts/announcement/0', supervisor), null);
  const announced = await sql('SELECT 1 FROM notification WHERE Type = ? AND Title = ?', ['Announcement', 'New announcement: Published draft']);
  assert(announced.length > 0);
  assert.deepEqual(await queue(), savedQueue);
  await api('DELETE', `/announcements/${announcement.id}`, supervisor);
  await api('DELETE', `/tasks/${task.id}`, admin);
  await assert.rejects(fs.stat(path.join(uploadDir, cascadeFile.FilePath)), { code: 'ENOENT' });
  assert.equal((await sql('SELECT COUNT(*) AS n FROM draft WHERE DraftID = ?', [cascadeDraft.id]))[0].n, 0);
  passed('Announcement drafts publish and notify recipients in the app');
  passed('Deleting a parent task cleans up private draft attachments');

  // The existing suite exercises unchanged permissions, files, proposals and notifications.
  if (!process.argv.includes('--skip-smoke')) {
    await child('scripts/smoke-test.js', { API_URL: base });
    passed('Existing end-to-end smoke suite');
  }
  console.log(`${checks} database feature checks passed.`);
} finally {
  if (io) await new Promise((resolve) => io.close(resolve));
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  await sql(`DROP DATABASE IF EXISTS \`${freshDatabase}\``);
  await sql(`DROP DATABASE IF EXISTS \`${database}\``);
  await connection.end();
  // This absolute path comes directly from mkdtemp, never a supplied user path.
  assert(path.dirname(uploadDir) === os.tmpdir() && path.basename(uploadDir).startsWith('gpmp-feature-uploads-'));
  await fs.rm(uploadDir, { recursive: true, force: true });
}
