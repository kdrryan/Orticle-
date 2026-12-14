import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.ts';

const dbPath = path.resolve(process.env['SQLITE_DB_PATH'] || './data/orticle.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const sqlite = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export function runMigrations(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const migrationsDir = path.resolve('./src/db/migrations');
  if (!fs.existsSync(migrationsDir)) {
    return;
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const appliedStmt = sqlite.prepare('SELECT 1 FROM _migrations WHERE name = ?');
  const insertStmt = sqlite.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)');

  for (const file of files) {
    const alreadyApplied = appliedStmt.get(file);
    if (alreadyApplied) {
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const applyTransaction = sqlite.transaction(() => {
      sqlite.exec(sql);
      insertStmt.run(file, new Date().toISOString());
    });
    applyTransaction();
  }
}

runMigrations();

export const db = drizzle(sqlite, { schema });
