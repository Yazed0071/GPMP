// Apply additive migrations to an existing database without resetting its data.
// Every numbered migration is intentionally safe to run again after interruption.
import fs from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { config } from '../src/server/config/env.js';

let connection;
try {
  connection = await mysql.createConnection({ ...config.db, multipleStatements: true });
  const folder = new URL('./migrations/', import.meta.url);
  const files = (await fs.readdir(folder)).filter((name) => /^\d+_.+\.sql$/.test(name)).sort();
  for (const name of files) {
    await connection.query(await fs.readFile(new URL(name, folder), 'utf8'));
    console.log(`Applied ${name}`);
  }
  console.log('Database migrations complete. Existing records were preserved.');
} catch (err) {
  console.error(`Database migration failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  if (connection) await connection.end();
}
