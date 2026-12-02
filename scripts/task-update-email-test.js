import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import express from 'express';
import mysql from 'mysql2/promise';
import nodemailer from 'nodemailer';

assert.match(process.env.TEST_DB_PORT ?? '', /^\d+$/, 'Set TEST_DB_PORT to a disposable local MySQL instance.');
const database = `gpmp_task_email_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const options = {
  host: '127.0.0.1', port: Number(process.env.TEST_DB_PORT),
  user: process.env.TEST_DB_USER || 'root', password: process.env.TEST_DB_PASSWORD || '',
};
Object.assign(process.env, {
  APP_ENV: 'development', DB_HOST: options.host, DB_PORT: String(options.port),
  DB_NAME: database, DB_USER: options.user, DB_PASSWORD: options.password,
  JWT_SECRET: randomBytes(32).toString('hex'), SMTP_HOST: 'task-email-test.invalid', EMAIL_ALLOWED_RECIPIENTS: '',
  CLIENT_URL: 'https://task-email-test.invalid',
});

const originalTransport = nodemailer.createTransport;
const deliveries = [];
nodemailer.createTransport = () => ({
  async sendMail(message) {
    deliveries.push(message);
    return { accepted: message.to === 'reject@example.test' ? [] : [message.to] };
  },
});

let connection, pool, server, created;
try {
  connection = await mysql.createConnection({ ...options, multipleStatements: true });
  const sql = async (statement, params) => (await connection.query(statement, params))[0];
  const insert = async (statement, params) => (await sql(statement, params)).insertId;
  await sql('CREATE DATABASE ??', [database]);
  created = true;
  await sql('USE ??', [database]);
  await sql(await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'));

  const user = (name, role, active = true) => insert(
    'INSERT INTO `user` (Name, Email, Password, Role, IsActive) VALUES (?, ?, ?, ?, ?)',
    [name, `${name}@example.test`, '', role, active]
  );
  const supervisor = await user('supervisor', 'Supervisor');
  const supervisorId = await insert('INSERT INTO supervisor (UserID) VALUES (?)', [supervisor]);
  const examiner = await user('examiner', 'Examiner');
  const examinerId = await insert('INSERT INTO examiner (UserID) VALUES (?)', [examiner]);
  const admin = await user('admin', 'Administrator');
  await insert('INSERT INTO admin (UserID) VALUES (?)', [admin]);
  const groupId = await insert(
    'INSERT INTO project_group (GroupName, SupervisorID, ExaminerID) VALUES (?, ?, ?)', ['Team A', supervisorId, examinerId]
  );
  const otherGroupId = await insert('INSERT INTO project_group (GroupName) VALUES (?)', ['Team B']);
  const student = async (name, group, active = true) => {
    const id = await user(name, 'Student', active);
    await insert('INSERT INTO student (UserID, GroupID) VALUES (?, ?)', [id, group]);
    return id;
  };
  const actor = await student('author', groupId);
  await student('reject', groupId);
  await student('inactive', groupId, false);
  const outsider = await student('outsider', otherGroupId);

  ({ pool } = await import('../src/server/config/db.js'));
  const { signToken } = await import('../src/server/middleware/auth.js');
  const { errorHandler } = await import('../src/server/middleware/errorHandler.js');
  const { default: tasks } = await import('../src/server/routes/tasks.routes.js');
  const { default: submissions } = await import('../src/server/routes/submissions.routes.js');
  const { default: feedback } = await import('../src/server/routes/feedback.routes.js');
  const app = express().use(express.json()).use('/api/tasks', tasks).use('/api/submissions', submissions)
    .use('/api/feedback', feedback).use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  async function request(userId, route, payload, status, method = 'POST') {
    const headers = { Authorization: `Bearer ${signToken({ id: userId })}` };
    const multipart = route === 'submissions';
    const body = multipart ? new FormData() : JSON.stringify(payload);
    if (multipart) Object.entries(payload).forEach(([key, value]) => body.append(key, String(value)));
    else headers['Content-Type'] = 'application/json';

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, {
      method, headers, body, signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }

  function verifyDelivery(result, recipients, titlePattern, taskId) {
    const failed = recipients.includes('reject') ? 1 : 0;
    assert.deepEqual(result.emailAnnouncement, { sent: recipients.length - failed, failed, skipped: 0 });
    assert.deepEqual(deliveries.map((mail) => mail.to).sort(), recipients.map((name) => `${name}@example.test`).sort());
    for (const mail of deliveries) {
      assert.match(mail.subject, titlePattern);
      assert.ok(mail.text.includes(`https://task-email-test.invalid/tasks/${taskId}`));
    }
    deliveries.length = 0;
  }

  const taskData = { groupId, title: 'Project draft' };
  const offTask = await request(actor, 'tasks', taskData, 201);
  const submissionData = { taskId: offTask.id, source: 'https://example.test/work' };
  const offSubmission = await request(actor, 'submissions', submissionData, 201);
  const feedbackData = { submissionId: offSubmission.id, decision: 'Needs Revision', comments: 'Revise the draft.' };
  const offFeedback = await request(supervisor, 'feedback', feedbackData, 201);
  const offTaskEdit = await request(actor, `tasks/${offTask.id}`, { description: 'Draft notes' }, 200, 'PUT');
  const offFeedbackEdit = await request(supervisor, `feedback/${offFeedback.id}`, { comments: 'Keep revising.' }, 200, 'PUT');
  for (const result of [offTask, offSubmission, offFeedback, offTaskEdit, offFeedbackEdit]) {
    assert.equal(result.emailAnnouncement, undefined);
  }
  assert.deepEqual(deliveries, []);
  assert.ok((await sql('SELECT COUNT(*) AS count FROM notification'))[0].count > 0);

  const enable = { sendEmailAnnouncement: true };
  const members = { ...enable, emailAudience: 'members' };
  const team = { ...enable, emailAudience: 'members-supervisor' };
  await request(actor, 'tasks', { ...taskData, ...enable }, 400);
  await request(actor, 'tasks', { ...taskData, ...members, sendEmailAnnouncement: 'true' }, 400);
  await request(examiner, 'tasks', { ...taskData, ...enable }, 403);
  await request(supervisor, 'tasks', { ...taskData, groupId: otherGroupId, ...enable }, 403);
  await request(outsider, 'submissions', { ...submissionData, ...team }, 403);
  await request(actor, 'submissions', { ...submissionData, ...team, emailAudience: 'external' }, 400);
  await request(supervisor, 'feedback', { ...feedbackData, ...members }, 400);
  await request(supervisor, `feedback/${offFeedback.id}`, { ...members, comments: 'Rejected edit' }, 400, 'PUT');
  assert.deepEqual(deliveries, []);
  assert.equal((await sql('SELECT COUNT(*) AS count FROM task'))[0].count, 1);
  assert.equal((await sql('SELECT COUNT(*) AS count FROM submission'))[0].count, 1);
  assert.equal((await sql('SELECT Comments FROM feedback WHERE FeedbackID = ?', [offFeedback.id]))[0].Comments, 'Keep revising.');

  const task = await request(actor, 'tasks', { ...taskData, ...members, recipient: 'spoofed@example.test' }, 201);
  verifyDelivery(task, ['author', 'reject'], /New task/, task.id);
  const taskEdit = await request(actor, `tasks/${task.id}`, { title: 'Updated task', ...team }, 200, 'PUT');
  verifyDelivery(taskEdit, ['author', 'reject', 'supervisor'], /Task updated/, task.id);
  const adminTask = await request(admin, 'tasks', { ...taskData, ...enable }, 201);
  verifyDelivery(adminTask, ['admin', 'author', 'reject', 'supervisor'], /New task/, adminTask.id);
  const supervisorEdit = await request(supervisor, `tasks/${adminTask.id}`, { title: 'Supervisor edit', ...enable }, 200, 'PUT');
  verifyDelivery(supervisorEdit, ['author', 'reject', 'supervisor'], /Task updated/, adminTask.id);

  const submission = await request(actor, 'submissions', { ...submissionData, taskId: task.id, ...team }, 201);
  verifyDelivery(submission, ['author', 'reject', 'supervisor'], /New submission/, task.id);
  const review = await request(supervisor, 'feedback', { ...feedbackData, submissionId: submission.id, ...enable }, 201);
  verifyDelivery(review, ['author', 'reject', 'supervisor'], /New feedback/, task.id);
  const reviewEdit = await request(supervisor, `feedback/${review.id}`, { comments: 'Updated comments.', ...enable }, 200, 'PUT');
  verifyDelivery(reviewEdit, ['author', 'reject', 'supervisor'], /Feedback updated/, task.id);

  assert.equal((await sql('SELECT Title FROM task WHERE TaskID = ?', [task.id]))[0].Title, 'Updated task');
  assert.equal((await sql('SELECT TaskID FROM submission WHERE SubmissionID = ?', [submission.id]))[0].TaskID, task.id);
  assert.equal((await sql('SELECT Comments FROM feedback WHERE FeedbackID = ?', [review.id]))[0].Comments, 'Updated comments.');
  assert.deepEqual(await sql('SELECT EmailDeliveryID FROM notification_email_delivery'), []);
  console.log('Task, submission and feedback email opt-in checks passed.');
} finally {
  nodemailer.createTransport = originalTransport;
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    await pool?.end();
    if (created) await connection.query('DROP DATABASE ??', [database]);
  } finally {
    await connection?.end();
  }
}
