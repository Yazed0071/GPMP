// Initialize a database already created by a hosting provider. Never reset data.
// Add --demo only for an installation intended to contain sample users and files.
import fs from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { config } from '../src/server/config/env.js';
import { pool } from '../src/server/config/db.js';
import { seed } from './seed.js';

let connection;
try {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--demo')) throw new Error('Usage: npm run db:init -- [--demo]');
  connection = await mysql.createConnection({ ...config.db, multipleStatements: true });
  const [tables] = await connection.query('SHOW TABLES');
  if (tables.length) {
    throw new Error('Database is not empty. Initialization stopped without changing it. Use npm run db:migrate for an existing installation.');
  }
  const schema = await fs.readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const start = schema.indexOf('CREATE TABLE');
  if (start < 0) throw new Error('No table definitions found in schema.sql.');
  // Skip the reset statements at the top of schema.sql entirely.
  await connection.query(schema.slice(start));
  if (args.includes('--demo')) await seed(pool);
  console.log(`Initialized the empty database${args.includes('--demo') ? ' with sample data' : ''}.`);
} catch (err) {
  console.error(`Database initialization failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  if (connection) await connection.end();
  await pool.end();
}
