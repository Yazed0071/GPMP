// Runs against a uniquely named disposable database on the supplied local MySQL port.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import mysql from 'mysql2/promise';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a local MySQL instance.');
const database = `gpmp_examiner_test_${randomBytes(6).toString('hex')}`;
const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-examiner-uploads-'));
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

try {
  await connection.query(`CREATE DATABASE \`${database}\``);
  await connection.query(`USE \`${database}\``);
  await connection.query(await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'));
  ({ pool } = await import('../src/server/config/db.js'));
  const { seed, DEMO_PASSWORD } = await import('../database/seed.js');
  await seed(pool);
  const { default: app } = await import('../src/server/app.js');
  server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });

  async function api(method, endpoint, token, body, expected = 200) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${endpoint}`, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    if (expected !== null) assert.equal(response.status, expected, `${method} ${endpoint}: ${JSON.stringify(data)}`);
    return expected === null ? response.status : data;
  }

  const login = async (name) => (await api('POST', '/auth/login', null,
    { email: `${name}@gpmp.edu`, password: DEMO_PASSWORD })).token;
  const [admin, supervisor, exam1, exam2, student4, student8] = await Promise.all(
    ['admin', 'supervisor2', 'examiner1', 'examiner2', 'student4', 'student8'].map(login)
  );
  const getProposal = (token, id) => api('GET', `/proposals/${id}`, token);
  const vote = (token, id, decision, feedback, status) => api('PATCH', `/proposals/${id}/review`, token, { decision, feedback }, status);
  const saveFeedback = (token, id, feedback, status) => api('PUT', `/proposals/${id}/examiner-feedback`, token, { feedback }, status);
  const setExaminers = (groupId, examinerIds) => api('PUT', `/groups/${groupId}`, admin, { examinerIds });
  const reviewOf = (proposal, id) => proposal.examiners.find((examiner) => examiner.id === id);

  const group = await api('POST', '/groups', admin, { name: 'Examiner access test', examinerIds: [1, 2, 1] }, 201);
  assert.deepEqual(group.examiners.map(({ id }) => id).sort(), [1, 2]);
  assert.equal((await api('GET', `/groups/${group.id}`, exam2)).id, group.id);

  const [beta] = await api('GET', '/proposals?groupId=2', student4);
  await api('GET', `/proposals/${beta.id}`, exam1, undefined, 403);
  await setExaminers(2, [2, 1]);
  assert.equal((await getProposal(exam1, beta.id)).examinerRequiredCount, 2);
  assert((await api('GET', '/groups', exam1)).some(({ id }) => id === 2));
  assert.equal((await vote(admin, beta.id, 'approve', 'Supervisor-stage approval')).status, 'Pending Examiner');
  assert.equal((await getProposal(admin, beta.id)).canReview, false);
  await vote(admin, beta.id, 'approve', 'Administrator bypass attempt', 403);

  const draft = await saveFeedback(exam1, beta.id, 'First examiner draft');
  assert.equal(draft.ownExaminerFeedback, 'First examiner draft');
  await vote(exam2, beta.id, 'approve', undefined, 400);
  const partial = await vote(exam1, beta.id, 'approve');
  assert.equal(partial.status, 'Pending Examiner');
  assert.equal(partial.project.status, 'Proposed');
  assert.equal(partial.examinerApprovalCount, 1);
  assert.equal(partial.examinerRequiredCount, 2);
  assert.equal(partial.canReview, false);
  assert.equal(partial.canEditFeedback, true);
  await vote(exam1, beta.id, 'reject', 'Duplicate decision', 409);
  assert.equal((await getProposal(exam2, beta.id)).ownExaminerFeedback, null);
  assert.equal((await getProposal(exam2, beta.id)).canReview, true);
  const reject = await vote(exam2, beta.id, 'reject', 'Second examiner rejection');
  assert.equal(reject.status, 'Rejected');
  assert.equal(reject.project.status, 'Proposed');
  await vote(exam1, beta.id, 'approve', 'Cannot reopen a rejection', 409);
  await saveFeedback(exam1, beta.id, 'First examiner edit');
  const rejected = await getProposal(student4, beta.id);
  assert.equal(reviewOf(rejected, 1).feedback, 'First examiner edit');
  assert.equal(reviewOf(rejected, 2).feedback, 'Second examiner rejection');
  assert.equal(rejected.examinerFeedback, 'Second examiner rejection');
  console.log('PASS secondary access, admin boundary, required individual feedback, partial approval and rejection');

  const resubmitted = await api('POST', '/proposals', student4, { projectId: beta.project.id }, 201);
  await vote(supervisor, resubmitted.id, 'approve', 'Resubmission approved by supervisor');
  await vote(exam1, resubmitted.id, 'approve', 'First examiner approval');
  await setExaminers(2, [2]);
  await vote(exam1, resubmitted.id, 'approve', 'Removed examiner vote', 403);
  await saveFeedback(exam1, resubmitted.id, 'Removed examiner edit', 403);
  const reassigned = await getProposal(student4, resubmitted.id);
  assert.equal(reassigned.status, 'Pending Examiner');
  assert.equal(reassigned.examinerApprovalCount, 0);
  assert.equal(reviewOf(reassigned, 1).isAssigned, false);
  await setExaminers(2, []);
  const unassigned = await getProposal(student4, resubmitted.id);
  assert.equal(unassigned.status, 'Pending Examiner');
  assert.equal(unassigned.examinerRequiredCount, 0);
  await setExaminers(2, [1, 2]);
  await setExaminers(2, [1]);
  assert.equal((await getProposal(student4, resubmitted.id)).status, 'Approved');
  console.log('PASS removed examiners lose access and reassignment reevaluates unanimity with a nonempty panel');

  await api('PUT', '/groups/3', admin, { supervisorId: 2, examinerIds: [1, 2] });
  const project = await api('POST', '/projects', student8,
    { title: 'Concurrent examiner review', description: 'Concurrent reviews of one proposal.' }, 201);
  const gamma = await api('POST', '/proposals', student8, { projectId: project.id }, 201);
  await vote(supervisor, gamma.id, 'approve', 'Supervisor approved');
  const responses = await Promise.all([
    vote(exam1, gamma.id, 'approve', 'First concurrent attempt', null),
    vote(exam1, gamma.id, 'approve', 'Duplicate concurrent attempt', null),
    vote(exam2, gamma.id, 'approve', 'Second examiner approved', null),
  ]);
  assert.deepEqual(responses.sort((a, b) => a - b), [200, 200, 409]);
  const approved = await getProposal(student8, gamma.id);
  assert.equal(approved.status, 'Approved');
  assert.equal(approved.project.status, 'In Progress');
  assert.equal(approved.examinerApprovalCount, 2);
  assert(approved.examiners.every(({ decision }) => decision === 'approve'));
  const notes = await api('GET', '/notifications', student8);
  assert.equal(notes.filter(({ title }) => title === 'Your proposal was approved').length, 1);
  console.log('PASS concurrent approvals count once per examiner and notify final approval exactly once');
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  await connection.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await connection.end();
  await fs.rm(uploadDir, { recursive: true, force: true });
}
