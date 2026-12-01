import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import express from 'express';
import mysql from 'mysql2/promise';
import nodemailer from 'nodemailer';

assert.match(process.env.TEST_DB_PORT ?? '', /^\d+$/, 'Set TEST_DB_PORT to a disposable local MySQL instance.');
const database = `gpmp_event_email_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const options = {
  host: '127.0.0.1', port: Number(process.env.TEST_DB_PORT),
  user: process.env.TEST_DB_USER || 'root', password: process.env.TEST_DB_PASSWORD || '',
};
Object.assign(process.env, {
  APP_ENV: 'development', DB_HOST: options.host, DB_PORT: String(options.port),
  DB_NAME: database, DB_USER: options.user, DB_PASSWORD: options.password,
  JWT_SECRET: randomBytes(32).toString('hex'), SMTP_HOST: 'calendar-test.invalid', EMAIL_ALLOWED_RECIPIENTS: '',
  CLIENT_URL: 'https://calendar-test.invalid',
});

const originalTransport = nodemailer.createTransport;
const deliveries = [];
nodemailer.createTransport = () => ({
  async sendMail(message) {
    // A fake SMTP response lets the API exercise success and rejection without opening a socket.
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
  const supervisorUser = await user('supervisor', 'Supervisor');
  const supervisor = await insert('INSERT INTO supervisor (UserID) VALUES (?)', [supervisorUser]);
  const examinerUser = await user('examiner', 'Examiner');
  const examiner = await insert('INSERT INTO examiner (UserID) VALUES (?)', [examinerUser]);
  const groupId = await insert(
    'INSERT INTO project_group (GroupName, SupervisorID, ExaminerID) VALUES (?, ?, ?)', ['Team A', supervisor, examiner]
  );
  const otherGroupId = await insert('INSERT INTO project_group (GroupName) VALUES (?)', ['Team B']);
  const student = async (name, group, active = true) => {
    const id = await user(name, 'Student', active);
    await insert('INSERT INTO student (UserID, GroupID) VALUES (?, ?)', [id, group]);
    return id;
  };
  const studentUser = await student('student', groupId);
  await student('reject', groupId);
  await student('inactive', groupId, false);
  await student('outsider', otherGroupId);

  ({ pool } = await import('../src/server/config/db.js'));
  const { signToken } = await import('../src/server/middleware/auth.js');
  const { errorHandler } = await import('../src/server/middleware/errorHandler.js');
  const { default: routes } = await import('../src/server/routes/events.routes.js');
  const { runReminders } = await import('../src/server/services/reminders.js');
  const app = express().use(express.json()).use('/api/events', routes).use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const event = { title: 'Project milestone', type: 'Deadline', groupId, eventDate: new Date(Date.now() + 3600000).toISOString() };
  async function request(userId, payload, status, id) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/events${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signToken({ id: userId })}` },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }

  const defaultEvent = await request(supervisorUser, event, 201);
  assert.equal(defaultEvent.emailAnnouncement, undefined);
  await request(supervisorUser, { ...event, sendEmailAnnouncement: 'true' }, 400);
  await request(supervisorUser, { ...event, groupId: otherGroupId, sendEmailAnnouncement: true }, 403);
  await request(supervisorUser, { ...event, groupId: null, sendEmailAnnouncement: true }, 403);
  await request(supervisorUser, { ...event, type: 'Academic', sendEmailAnnouncement: true }, 400);
  await request(studentUser, { ...event, type: 'Meeting', sendEmailAnnouncement: true }, 403);
  await request(examinerUser, { ...event, sendEmailAnnouncement: true }, 403);
  assert.deepEqual(deliveries, []);
  assert.equal((await sql('SELECT COUNT(*) AS count FROM important_date'))[0].count, 1);

  const deadline = await request(supervisorUser, {
    ...event, title: 'Submit by Friday', location: 'Room 3', description: 'Bring the signed form.', sendEmailAnnouncement: true,
    recipient: 'spoofed@example.test',
  }, 201);
  assert.deepEqual(deadline.emailAnnouncement, { sent: 1, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), ['reject@example.test', 'student@example.test']);
  for (const mail of deliveries) {
    assert.match(mail.subject, /Submit by Friday/);
    assert.match(mail.text, /Team A[\s\S]*Room 3[\s\S]*Bring the signed form/);
    assert.ok(mail.text.includes(`https://calendar-test.invalid/calendar?groupId=${groupId}`));
  }
  assert.equal((await sql('SELECT COUNT(*) AS count FROM important_date WHERE DeadlineID = ?', [deadline.id]))[0].count, 1);

  await request(supervisorUser, { sendEmailAnnouncement: true }, 400, deadline.id);
  await request(supervisorUser, { eventDate: new Date(Date.now() + 7200000).toISOString() }, 200, deadline.id);
  await runReminders();
  assert.equal(deliveries.length, 2);

  deliveries.length = 0;
  const presentation = await request(supervisorUser, { ...event, type: 'Presentation', sendEmailAnnouncement: true }, 201);
  assert.deepEqual(presentation.emailAnnouncement, { sent: 2, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), ['examiner@example.test', 'reject@example.test', 'student@example.test']);
  assert.deepEqual(await sql('SELECT EmailDeliveryID FROM notification_email_delivery'), []);
  assert.ok((await sql('SELECT COUNT(*) AS count FROM notification'))[0].count > 0);
  console.log('Calendar opt-in email, group audience, delivery failure and in-app reminders checks passed.');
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
