// Uses a new disposable database on the explicitly supplied local MySQL port.
// PowerShell: $env:TEST_DB_PORT='3306'; node scripts/admin-password-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { checkNewPassword } from '../src/client/components/auth/passwordPolicy.js';

assert(/^\d+$/.test(process.env.TEST_DB_PORT || ''), 'Set TEST_DB_PORT to a local test database server.');
const database = `gpmp_admin_password_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
const uploads = await fs.mkdtemp(path.join(os.tmpdir(), 'gpmp-admin-password-'));
Object.assign(process.env, {
  DB_HOST:'127.0.0.1', DB_PORT:process.env.TEST_DB_PORT, DB_NAME:database,
  DB_USER:process.env.TEST_DB_USER || 'root', DB_PASSWORD:process.env.TEST_DB_PASSWORD || '',
  JWT_SECRET:randomBytes(32).toString('hex'), UPLOAD_DIR:uploads,
  APP_ENV:'development', SMTP_HOST:'', DISABLE_REMINDERS:'1', DISABLE_EMAIL_DELIVERY:'1',
});
let connection, pool, server, created = false, checks = 0;
try {
  connection = await mysql.createConnection({host:'127.0.0.1', port:Number(process.env.DB_PORT), user:process.env.DB_USER, password:process.env.DB_PASSWORD, multipleStatements:true});
  await connection.query(`CREATE DATABASE \`${database}\``); created = true;
  await connection.query(`USE \`${database}\``);
  const schema = await fs.readFile(new URL('../database/schema.sql', import.meta.url),'utf8');
  await connection.query(schema.slice(schema.indexOf('CREATE TABLE')));
  const hash = await bcrypt.hash('AdminTest2026',10);
  const [admin] = await connection.query('INSERT INTO user (Name,Email,Password,Role) VALUES (?,?,?,?)',['Test admin','admin@example.test',hash,'Administrator']);
  await connection.query('INSERT INTO admin (UserID) VALUES (?)',[admin.insertId]);
  ({pool} = await import('../src/server/config/db.js'));
  const {default:app} = await import('../src/server/app.js');
  server = app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}/api`;
  async function post(route,body,token,status) {
    const response=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',...(token ? {Authorization:`Bearer ${token}`} : {})},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,status,`${route} returned unexpected status`); checks++;
    return response.json();
  }
  const {token:adminToken}=await post('/auth/login',{email:'admin@example.test',password:'AdminTest2026'},null,200);
  let studentToken, studentId;
  for (const [index,password] of ['123','letters','202211227','1'.repeat(72),'س'.repeat(36)].entries()) {
    const email=`student${index}@example.test`;
    const user=await post('/users',{name:'Test student',email,password,role:'Student'},adminToken,201);
    const login=await post('/auth/login',{email,password},null,200);
    if (!studentToken) {studentToken=login.token;studentId=user.id;}
  }
  for (const password of ['', '   ', 123, {}, '1'.repeat(73), 'س'.repeat(37)]) {
    await post('/users',{name:'Invalid password',email:'invalid@example.test',password,role:'Student'},adminToken,400);
  }
  const body={name:'Forbidden',email:'forbidden@example.test',password:'1',role:'Student'};
  await post('/users',body,null,401);
  await post('/users',body,studentToken,403);
  // GPA uses the same four-point boundary when creating or editing an account.
  for (const [index,gpa] of [0,3.66,4,null].entries()) {
    const user=await post('/users',{name:'GPA boundary',email:`gpa${index}@example.test`,password:'1',role:'Student',gpa},adminToken,201);
    assert.equal(user.gpa,gpa);
  }
  for (const gpa of [-0.01,4.01,5]) {
    await post('/users',{name:'Invalid GPA',email:'invalid-gpa@example.test',password:'1',role:'Student',gpa},adminToken,400);
  }
  for (const [gpa,status] of [[4,200],[4.01,400],[null,200]]) {
    const response=await fetch(`${base}/users/${studentId}`,{method:'PUT',headers:{'Content-Type':'application/json',Authorization:`Bearer ${adminToken}`},body:JSON.stringify({name:'Test student',email:'student0@example.test',gpa}),signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,status); checks++;
    if (status===200) assert.equal((await response.json()).gpa,gpa);
    const [[stored]]=await connection.query('SELECT GPA FROM student WHERE UserID=?',[studentId]);
    assert.equal(stored.GPA===null ? null : Number(stored.GPA),gpa===4.01 ? 4 : gpa);
  }
  await post(`/users/${studentId}/reset-password`,{password:'1'},adminToken,400);
  await post('/auth/change-password',{currentPassword:'123',newPassword:'1'},studentToken,400);
  const resetToken=randomBytes(32).toString('hex');
  await connection.query('UPDATE user SET ResetTokenHash=?, ResetTokenExpires=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE) WHERE UserID=?',[createHash('sha256').update(resetToken).digest('hex'),studentId]);
  await post('/auth/reset-password',{token:resetToken,password:'1'},null,400);
  await post('/auth/reset-password',{token:resetToken,password:'Updated2026'},null,200);
  await post('/auth/login',{email:'student0@example.test',password:'Updated2026'},null,200);
  assert.deepEqual(checkNewPassword('123','123',{requireStrength:false}),{});
  assert(checkNewPassword('123','123').password);
  assert(checkNewPassword('123','456',{requireStrength:false}).confirm);
  assert(checkNewPassword('   ','   ',{requireStrength:false}).password);
  assert(checkNewPassword('س'.repeat(37),'س'.repeat(37),{requireStrength:false}).password);
  checks+=5;
  console.log(`PASS ${checks} admin creation, GPA, sign-in, access-control, password reset and form checks.`);
} finally {
  if (server) {server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));}
  await pool?.end();
  if (created && /^gpmp_admin_password_test_\d+_[a-f0-9]+$/.test(database)) await connection.query(`DROP DATABASE \`${database}\``);
  await connection?.end();
  // Only removes the empty directory created by this test; never recursively deletes uploads.
  await fs.rmdir(uploads);
}
