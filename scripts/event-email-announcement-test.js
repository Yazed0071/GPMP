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
  const administratorUser = await user('administrator', 'Administrator');
  await insert('INSERT INTO admin (UserID) VALUES (?)', [administratorUser]);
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
  const inactiveUser = await student('inactive', groupId, false);
  const outsiderUser = await student('outsider', otherGroupId);

  const stageColumn = () => sql(`SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, ORDINAL_POSITION
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'project_group' AND COLUMN_NAME = 'ProjectStage'`);
  const freshStageColumn = await stageColumn();
  assert.equal(freshStageColumn[0].COLUMN_TYPE, "enum('GP1','GP2')");
  assert.equal(freshStageColumn[0].IS_NULLABLE, 'YES');
  const stageMigration = await fs.readFile(new URL('../database/migrations/011_group_project_stage.sql', import.meta.url), 'utf8');
  await sql('ALTER TABLE project_group DROP COLUMN ProjectStage');
  await sql(stageMigration);
  assert.deepEqual(await stageColumn(), freshStageColumn);

  ({ pool } = await import('../src/server/config/db.js'));
  const { signToken } = await import('../src/server/middleware/auth.js');
  const { errorHandler } = await import('../src/server/middleware/errorHandler.js');
  const { default: routes } = await import('../src/server/routes/events.routes.js');
  const { default: announcementRoutes } = await import('../src/server/routes/announcements.routes.js');
  const { default: attendanceRoutes } = await import('../src/server/routes/attendance.routes.js');
  const { default: dashboardRoutes } = await import('../src/server/routes/dashboard.routes.js');
  const { default: groupRoutes } = await import('../src/server/routes/groups.routes.js');
  const { default: metaRoutes } = await import('../src/server/routes/meta.routes.js');
  const { default: profileRoutes } = await import('../src/server/routes/profile.routes.js');
  const { readEmailOptions, sendOptionalUpdateEmail } = await import('../src/server/services/optionalUpdateEmail.js');
  const { runReminders } = await import('../src/server/services/reminders.js');
  const app = express().use(express.json())
    .use('/api/events', routes).use('/api/announcements', announcementRoutes)
    .use('/api/attendance', attendanceRoutes).use('/api/dashboard', dashboardRoutes)
    .use('/api/groups', groupRoutes).use('/api/meta', metaRoutes).use('/api/profile', profileRoutes).use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const event = { title: 'Project milestone', type: 'Deadline', groupId, eventDate: new Date(Date.now() + 3600000).toISOString() };
  async function call(userId, resource, status, method = 'GET', payload) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${resource}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signToken({ id: userId })}` },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  function request(userId, payload, status, id, resource = 'events') {
    return call(userId, id ? `${resource}/${id}` : resource, status, id ? 'PUT' : 'POST', payload);
  }

  assert.equal((await call(studentUser, 'meta/my-groups', 200))[0].projectStage, null);
  const stagedGroup = await request(administratorUser, { name: 'Stage test group', projectStage: 'GP1' }, 201, null, 'groups');
  assert.equal(stagedGroup.projectStage, 'GP1');
  const renamed = await request(administratorUser, { name: 'Renamed stage group' }, 200, stagedGroup.id, 'groups');
  assert.equal(renamed.projectStage, 'GP1');
  assert.equal((await request(administratorUser, { projectStage: null }, 200, stagedGroup.id, 'groups')).projectStage, null);
  await request(administratorUser, { name: 'Invalid stage group', projectStage: 'GP' }, 400, null, 'groups');
  await request(studentUser, { name: 'Unauthorized stage group', projectStage: 'GP1' }, 403, null, 'groups');
  assert.equal((await request(administratorUser, { projectStage: 'GP2' }, 200, groupId, 'groups')).projectStage, 'GP2');
  await request(supervisorUser, { projectStage: 'GP1' }, 403, groupId, 'groups');
  for (const projectStage of ['gp2', '', 2, ['GP2']]) {
    await request(administratorUser, { projectStage }, 400, groupId, 'groups');
  }
  await sql(stageMigration);
  assert.equal((await call(studentUser, `groups/${groupId}`, 200)).projectStage, 'GP2');
  assert.equal((await call(studentUser, 'groups', 200))[0].projectStage, 'GP2');
  assert.equal((await call(studentUser, 'meta/my-groups', 200))[0].projectStage, 'GP2');
  assert.equal((await call(studentUser, 'dashboard', 200)).group.projectStage, 'GP2');
  assert.equal((await call(supervisorUser, 'dashboard', 200)).groups.find(({ id }) => id === groupId).projectStage, 'GP2');
  assert.equal((await call(administratorUser, 'dashboard', 200)).attention.find(({ id }) => id === groupId).projectStage, 'GP2');
  assert.equal((await call(studentUser, 'profile', 200)).projectStage, 'GP2');
  assert.equal((await call(supervisorUser, 'profile', 200)).currentGroups.find(({ id }) => id === groupId).projectStage, 'GP2');
  assert.equal((await call(studentUser, 'attendance/me', 200)).group.projectStage, 'GP2');

  const defaultEvent = await request(supervisorUser, event, 201);
  assert.equal(defaultEvent.emailAnnouncement, undefined);
  await request(supervisorUser, { ...event, sendEmailAnnouncement: 'true' }, 400);
  await request(supervisorUser, { ...event, groupId: otherGroupId, sendEmailAnnouncement: true }, 403);
  await request(supervisorUser, { ...event, groupId: null, sendEmailAnnouncement: true }, 403);
  await request(supervisorUser, { ...event, type: 'Academic', sendEmailAnnouncement: true }, 400);
  await request(studentUser, { ...event, type: 'Meeting', sendEmailAnnouncement: true }, 400);
  await request(studentUser, { ...event, type: 'Meeting', sendEmailAnnouncement: true, emailAudience: ['members', 'members-supervisor'] }, 400);
  await request(studentUser, { ...event, sendEmailAnnouncement: true, emailAudience: 'members' }, 403);
  await request(examinerUser, { ...event, sendEmailAnnouncement: true }, 403);
  assert.deepEqual(deliveries, []);
  assert.equal((await sql('SELECT COUNT(*) AS count FROM important_date'))[0].count, 1);

  const deadline = await request(supervisorUser, {
    ...event, title: 'Submit by Friday', location: 'Room 3', description: 'Bring the signed form.', sendEmailAnnouncement: true,
    recipient: 'spoofed@example.test',
  }, 201);
  assert.deepEqual(deadline.emailAnnouncement, { sent: 2, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), ['reject@example.test', 'student@example.test', 'supervisor@example.test']);
  for (const mail of deliveries) {
    assert.match(mail.subject, /Submit by Friday/);
    assert.match(mail.text, /Team A[\s\S]*Room 3[\s\S]*Bring the signed form/);
    assert.ok(mail.text.includes(`https://calendar-test.invalid/calendar?groupId=${groupId}`));
  }
  assert.equal((await sql('SELECT COUNT(*) AS count FROM important_date WHERE DeadlineID = ?', [deadline.id]))[0].count, 1);

  await request(supervisorUser, { sendEmailAnnouncement: true }, 400, deadline.id);
  await request(supervisorUser, { eventDate: new Date(Date.now() + 7200000).toISOString() }, 200, deadline.id);
  await runReminders();
  assert.equal(deliveries.length, 3);

  deliveries.length = 0;
  const presentation = await request(supervisorUser, { ...event, type: 'Presentation', sendEmailAnnouncement: true }, 201);
  assert.deepEqual(presentation.emailAnnouncement, { sent: 3, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), ['examiner@example.test', 'reject@example.test', 'student@example.test', 'supervisor@example.test']);

  const meeting = { ...event, type: 'Meeting', sendEmailAnnouncement: true };
  deliveries.length = 0;
  const membersMeeting = await request(studentUser, { ...meeting, emailAudience: 'members', recipientIds: [examinerUser] }, 201);
  assert.deepEqual(membersMeeting.emailAnnouncement, { sent: 1, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), ['reject@example.test', 'student@example.test']);
  deliveries.length = 0;
  const jointMeeting = await request(studentUser, { ...meeting, emailAudience: 'members-supervisor' }, 201);
  assert.deepEqual(jointMeeting.emailAnnouncement, { sent: 2, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), ['reject@example.test', 'student@example.test', 'supervisor@example.test']);
  await runReminders();
  assert.equal(deliveries.length, 3);
  assert.equal((await sql('SELECT COUNT(*) AS count FROM notification WHERE UserID = ?', [administratorUser]))[0].count, 0);

  deliveries.length = 0;
  const shared = await request(administratorUser, { ...event, groupId: null, type: 'Academic', sendEmailAnnouncement: true }, 201);
  assert.deepEqual(shared.emailAnnouncement, { sent: 5, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), [
    'administrator@example.test', 'examiner@example.test', 'outsider@example.test', 'reject@example.test', 'student@example.test', 'supervisor@example.test',
  ]);

  deliveries.length = 0;
  const announcement = { title: 'Project update', content: 'Room changed', targetRole: 'Student', groupId };
  const published = await request(supervisorUser, announcement, 201, null, 'announcements');
  const edited = await request(supervisorUser, { ...announcement, title: 'No automatic email' }, 200, published.id, 'announcements');
  assert.equal(edited.emailAnnouncement, undefined);
  assert.deepEqual(deliveries, []);
  const sentEdit = await request(supervisorUser, {
    ...announcement, title: 'Email the selected audience', sendEmailAnnouncement: true,
  }, 200, published.id, 'announcements');
  assert.deepEqual(sentEdit.emailAnnouncement, { sent: 2, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), ['reject@example.test', 'student@example.test', 'supervisor@example.test']);
  assert.match(deliveries[0].subject, /Updated announcement/);

  const adminGroupEvent = await request(administratorUser, { ...event, title: 'Admin group deadline' }, 201);
  const startedMeeting = { ...event, type: 'Meeting', eventDate: new Date(Date.now() - 10000).toISOString() };
  const publicStarted = await request(administratorUser, { ...startedMeeting, title: 'Admin group meeting' }, 201);
  const privateStarted = await request(studentUser, { ...startedMeeting, title: 'Group members meeting' }, 201);

  const adminCalendar = await call(administratorUser, `events?groupId=${groupId}`, 200);
  assert.deepEqual(adminCalendar.map(({ id }) => id).sort(), [adminGroupEvent.id, publicStarted.id, shared.id].sort());
  const adminConflicts = await call(administratorUser, `events/conflicts?groupId=${groupId}&eventDate=${encodeURIComponent(event.eventDate)}`, 200);
  assert.deepEqual(adminConflicts.conflicts.map(({ id }) => id), [adminGroupEvent.id]);
  for (const privateEvent of [membersMeeting, presentation]) {
    const path = `events/${privateEvent.id}`;
    await call(administratorUser, path, 404);
    await call(administratorUser, path, 404, 'PUT', { title: 'Hidden edit' });
    await call(administratorUser, path, 404, 'DELETE');
    await call(supervisorUser, path, 200);
    await call(examinerUser, path, 200);
    await call(outsiderUser, path, 403);
  }
  assert.equal((await call(administratorUser, `events/${adminGroupEvent.id}`, 200)).id, adminGroupEvent.id);
  const adminDashboard = await call(administratorUser, 'dashboard', 200);
  assert.ok(adminDashboard.upcoming.some(({ id }) => id === shared.id));
  assert.ok(adminDashboard.upcoming.every(({ id }) => ![deadline.id, presentation.id, membersMeeting.id, jointMeeting.id].includes(id)));
  assert.ok(adminDashboard.recentActivity.some(({ id }) => id === `event-${adminGroupEvent.id}`));
  assert.ok(adminDashboard.recentActivity.every(({ id }) => ![deadline, presentation, membersMeeting, jointMeeting, privateStarted].some((item) => id === `event-${item.id}`)));
  const adminGroup = await call(administratorUser, `groups/${groupId}`, 200);
  assert.deepEqual(adminGroup.upcomingEvents.map(({ id }) => id).sort(), [adminGroupEvent.id, shared.id].sort());

  const adminSessions = await call(administratorUser, `attendance/sessions?groupId=${groupId}`, 200);
  assert.deepEqual(adminSessions.map(({ id }) => id), [publicStarted.id]);
  const privateSessionPath = `attendance/sessions/${privateStarted.id}`;
  await call(administratorUser, privateSessionPath, 404);
  await call(administratorUser, privateSessionPath, 404, 'PUT', { records: [] });
  const session = await call(supervisorUser, privateSessionPath, 200);
  await call(supervisorUser, privateSessionPath, 200, 'PUT', {
    records: [{ studentId: session.students.find(({ userId }) => userId === studentUser).studentId, status: 'Present' }],
  });
  const adminSummary = await call(administratorUser, `attendance/summary?groupId=${groupId}`, 200);
  assert.ok(adminSummary.every(({ sessions, present }) => sessions === 1 && present === 0));
  const supervisorSummary = await call(supervisorUser, `attendance/summary?groupId=${groupId}`, 200);
  assert.ok(supervisorSummary.some(({ userId, sessions, present }) => userId === studentUser && sessions === 2 && present === 1));

  const anotherSupervisedGroup = (name) => insert(
    'INSERT INTO project_group (GroupName, SupervisorID, ExaminerID) VALUES (?, ?, ?)', [name, supervisor, examiner]
  );
  const secondGroupId = await anotherSupervisedGroup('Team C');
  const secondStudentUser = await student('second-student', secondGroupId);
  const archivedGroupId = await anotherSupervisedGroup('Archived team');
  await sql("INSERT INTO graduation_project (GroupID, ProjectTitle, Status) VALUES (?, 'Archived project', 'Archived')", [archivedGroupId]);
  const multiEvent = {
    title: 'Multi-group presentation', type: 'Presentation', groupIds: [groupId, secondGroupId],
    eventDate: new Date(Date.now() + 3 * 86400000).toISOString(),
  };

  deliveries.length = 0;
  const countEvents = async () => (await sql('SELECT COUNT(*) AS count FROM important_date'))[0].count;
  const initialEventCount = await countEvents();
  for (const groupIds of [[], null, String(groupId), [groupId, null], [groupId, 0], [groupId, 'shared'], [groupId, 1.5]]) {
    await request(supervisorUser, { ...multiEvent, groupIds }, 400);
  }
  await request(supervisorUser, { ...multiEvent, groupId: null }, 400);
  await request(supervisorUser, { ...multiEvent, groupIds: [groupId, otherGroupId], sendEmailAnnouncement: true }, 403);
  await request(supervisorUser, { ...multiEvent, groupIds: [groupId, archivedGroupId] }, 409);
  await request(studentUser, { ...multiEvent, type: 'Meeting' }, 403);
  await request(examinerUser, multiEvent, 403);
  assert.equal(await countEvents(), initialEventCount);
  assert.deepEqual(deliveries, []);

  const { groupIds, ...eventDetails } = multiEvent;
  const secondGroupConflict = await request(administratorUser, { ...eventDetails, title: 'Second group only', groupId: secondGroupId }, 201);
  const conflictPath = `events/conflicts?eventDate=${encodeURIComponent(multiEvent.eventDate)}`;
  assert.deepEqual((await call(administratorUser, `${conflictPath}&groupId=${groupId}`, 200)).conflicts, []);
  await call(supervisorUser, `${conflictPath}&groupIds=${groupId},${otherGroupId}`, 403);
  await call(supervisorUser, `${conflictPath}&groupIds=${groupId},`, 400);
  await call(supervisorUser, `${conflictPath}&groupIds=${groupId},null`, 400);
  await call(supervisorUser, `${conflictPath}&groupIds=${groupId}&groupId=${secondGroupId}`, 400);
  const conflictCheck = await call(administratorUser, `${conflictPath}&groupIds=${groupIds},${secondGroupId}`, 200);
  assert.deepEqual(conflictCheck.conflicts.map(({ id }) => id), [secondGroupConflict.id]);

  const createdMulti = await request(supervisorUser, {
    ...multiEvent, groupIds: [secondGroupId, groupId, secondGroupId], sendEmailAnnouncement: true,
  }, 201);
  assert.equal(createdMulti.id, createdMulti.events[0].id);
  assert.equal(createdMulti.eventDate, secondGroupConflict.eventDate);
  assert.deepEqual(createdMulti.events.map(({ groupId: id }) => id), [secondGroupId, groupId]);
  assert.deepEqual(createdMulti.conflicts.map(({ id }) => id), [secondGroupConflict.id]);
  assert.deepEqual(createdMulti.emailAnnouncement, { sent: 4, failed: 1, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to).sort(), [
    'examiner@example.test', 'reject@example.test', 'second-student@example.test', 'student@example.test', 'supervisor@example.test',
  ]);
  for (const mail of deliveries) {
    assert.ok(mail.text.includes('Selected group calendars'));
    assert.ok(mail.text.includes('https://calendar-test.invalid/calendar?date='));
    assert.doesNotMatch(mail.text, /Team A|Team C/);
  }
  const privateCopies = await sql('SELECT IsGroupPrivate FROM important_date WHERE DeadlineID IN (?)', [createdMulti.events.map(({ id }) => id)]);
  assert.deepEqual(privateCopies.map(({ IsGroupPrivate }) => IsGroupPrivate), [1, 1]);
  for (const { id } of createdMulti.events) await call(administratorUser, `events/${id}`, 404);
  await call(studentUser, `events/${createdMulti.events[0].id}`, 403);
  await call(secondStudentUser, `events/${createdMulti.events[1].id}`, 403);
  const title = 'New presentation: Multi-group presentation';
  const notices = await sql('SELECT UserID FROM notification WHERE Title = ? ORDER BY UserID', [title]);
  assert.equal(notices.filter(({ UserID }) => UserID === examinerUser).length, 1);
  assert.equal(notices.filter(({ UserID }) => UserID === supervisorUser).length, 0);

  deliveries.length = 0;
  const silentMulti = await request(administratorUser, { ...multiEvent, title: 'Silent copies' }, 201);
  assert.deepEqual(silentMulti.events.map(({ groupId: id }) => id), groupIds);
  assert.equal(silentMulti.emailAnnouncement, undefined);
  assert.deepEqual(silentMulti.conflicts.map(({ id }) => id), [secondGroupConflict.id]);
  const [editedCopy, sibling] = silentMulti.events;
  await request(administratorUser, { title: 'Edited copy', groupId: secondGroupId }, 200, editedCopy.id);
  assert.equal((await call(administratorUser, `events/${editedCopy.id}`, 200)).groupId, groupId);
  assert.equal((await call(administratorUser, `events/${sibling.id}`, 200)).title, 'Silent copies');
  assert.deepEqual(deliveries, []);
  assert.equal(defaultEvent.events, undefined);
  assert.equal(shared.events, undefined);

  const rollbackGroupId = await anotherSupervisedGroup('Rollback team');
  await sql(`CREATE TRIGGER reject_event_copy BEFORE INSERT ON important_date FOR EACH ROW
    BEGIN
      IF NEW.Title = 'Rollback event' AND (SELECT GroupID FROM calendar WHERE CalendarID = NEW.CalendarID) = ? THEN
        SIGNAL SQLSTATE '22001' SET MYSQL_ERRNO = 1406;
      END IF;
    END`, [rollbackGroupId]);
  const beforeRollback = await countEvents();
  await request(supervisorUser, {
    ...multiEvent, title: 'Rollback event', groupIds: [groupId, rollbackGroupId], sendEmailAnnouncement: true,
  }, 400);
  assert.equal(await countEvents(), beforeRollback);
  assert.deepEqual(await sql('SELECT CalendarID FROM calendar WHERE GroupID = ?', [rollbackGroupId]), []);
  assert.deepEqual(await sql("SELECT UserID FROM notification WHERE Title = 'New presentation: Rollback event'"), []);
  assert.deepEqual(deliveries, []);

  await sql('DELETE FROM `user` WHERE UserID = ?', [studentUser]);
  const [orphaned] = await sql('SELECT CreatedByUserID, IsGroupPrivate FROM important_date WHERE DeadlineID = ?', [membersMeeting.id]);
  assert.deepEqual(orphaned, { CreatedByUserID: null, IsGroupPrivate: 1 });
  await call(administratorUser, `events/${membersMeeting.id}`, 404);
  await call(supervisorUser, `events/${membersMeeting.id}`, 200);

  deliveries.length = 0;
  const soloMeeting = await request(outsiderUser, { ...meeting, groupId: otherGroupId, emailAudience: 'members' }, 201);
  assert.deepEqual(soloMeeting.emailAnnouncement, { sent: 1, failed: 0, skipped: 0 });
  assert.deepEqual(deliveries.map((mail) => mail.to), ['outsider@example.test']);
  deliveries.length = 0;
  const staleMembership = await sendOptionalUpdateEmail({
    actor: { id: studentUser, role: 'Student' }, choice: { enabled: true, audience: 'members' }, groupId,
    recipientIds: [administratorUser], subject: 'Stale membership', text: 'No eligible audience.',
  });
  assert.deepEqual(staleMembership, { sent: 0, failed: 0, skipped: 0 });
  assert.deepEqual(deliveries, []);
  const senderCopy = await sendOptionalUpdateEmail({
    actor: { id: administratorUser, role: 'Administrator' }, choice: { enabled: true },
    recipientIds: [administratorUser, String(administratorUser), inactiveUser], subject: 'Sender copy', text: 'Send once.',
  });
  assert.deepEqual(senderCopy, { sent: 1, failed: 0, skipped: 1 });
  assert.deepEqual(deliveries.map((mail) => mail.to), ['administrator@example.test']);

  assert.deepEqual(readEmailOptions({
    body: { sendEmailAnnouncement: 'true', emailAudience: 'members' }, user: { role: 'Student' }, is: () => true,
  }), { enabled: true, audience: 'members' });
  assert.deepEqual(await sql('SELECT EmailDeliveryID FROM notification_email_delivery'), []);
  assert.ok((await sql('SELECT COUNT(*) AS count FROM notification'))[0].count > 0);
  console.log('Group stages, multi-group events, calendar privacy, attendance, opt-in email, and in-app reminders checks passed.');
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
