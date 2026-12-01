import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import mysql from 'mysql2/promise';

assert.match(process.env.TEST_DB_PORT ?? '', /^\d+$/, 'Set TEST_DB_PORT to a disposable local MySQL instance.');
const database = `gpmp_email_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const options = {
  host: '127.0.0.1',
  port: Number(process.env.TEST_DB_PORT),
  user: process.env.TEST_DB_USER || 'root',
  password: process.env.TEST_DB_PASSWORD || '',
};
Object.assign(process.env, {
  APP_ENV: 'development', DB_HOST: options.host, DB_PORT: String(options.port),
  DB_NAME: database, DB_USER: options.user, DB_PASSWORD: options.password,
  JWT_SECRET: randomBytes(32).toString('hex'), SMTP_HOST: '', DISABLE_EMAIL_DELIVERY: '0',
});

let connection, pool, created;
try {
  connection = await mysql.createConnection({ ...options, multipleStatements: true });
  await connection.query('CREATE DATABASE ??', [database]);
  created = true;
  await connection.query('USE ??', [database]);
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await connection.query(schema);

  const db = await import('../src/server/config/db.js');
  pool = db.pool;
  const { query } = db;
  const { notify } = await import('../src/server/services/notify.js');
  const { processEmailDeliveries, startEmailDelivery } = await import('../src/server/services/emailDelivery.js');
  const { isEmailConfigured, sendEmail } = await import('../src/server/services/email.js');
  assert.equal(typeof sendEmail, 'function');
  assert.equal(isEmailConfigured(), false);

  const email = 'student@example.test';
  const { insertId: userId } = await query(
    'INSERT INTO `user` (Name, Email, Password, Role) VALUES (?, ?, ?, ?)',
    ['Email Test', email, '', 'Student']
  );
  const [notification] = await notify(userId, { type: 'System', title: 'In-app notification', email: true });
  const [saved] = await query('SELECT Title FROM notification WHERE NotificationID = ?', [notification.id]);
  assert.equal(saved.Title, 'In-app notification');
  assert.deepEqual(await query('SELECT EmailDeliveryID FROM notification_email_delivery'), []);

  const { insertId: emailId } = await query(
    `INSERT INTO notification_email_delivery (UserID, Recipient, Subject, TextBody, HtmlBody)
     VALUES (?, ?, 'Legacy notification', '', '')`,
    [userId, email]
  );
  // Simulate an eligible legacy row left behind by an older deployment.
  await query(
    `UPDATE notification_email_delivery SET Status = 'pending', NextAttemptAt = UTC_TIMESTAMP()
      WHERE EmailDeliveryID = ?`,
    [emailId]
  );
  let transportCalls = 0;
  startEmailDelivery();
  await processEmailDeliveries({ deliver: () => { transportCalls += 1; } });
  assert.equal(transportCalls, 0);
  const [legacy] = await query(
    'SELECT Status, AttemptCount FROM notification_email_delivery WHERE EmailDeliveryID = ?', [emailId]
  );
  assert.equal(legacy.Status, 'pending');
  assert.equal(legacy.AttemptCount, 0);
  console.log('In-app notifications and disabled legacy email delivery checks passed.');
} finally {
  try {
    if (pool) await pool.end();
    if (created) await connection.query('DROP DATABASE ??', [database]);
  } finally {
    if (connection) await connection.end();
  }
}
