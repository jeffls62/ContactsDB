// Automatic backups: a copy of the database is made every time the app starts (and on request).
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db';

export const KEEP_BACKUPS = 30;

const stamp = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-` +
  `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;

/** Writes a consistent copy of the open database into `dir` and removes the oldest copies beyond `keep`. */
export async function backupDatabase(db: DB, dir: string, label = 'auto', keep = KEEP_BACKUPS, now = new Date()): Promise<string> {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `contacts-${stamp(now)}-${label}.db`);
  await db.backup(file);
  const old = fs
    .readdirSync(dir)
    .filter((f) => /^contacts-\d{8}-\d{6}-.*\.db$/.test(f))
    .sort()
    .reverse()
    .slice(keep);
  for (const f of old) fs.rmSync(path.join(dir, f));
  return file;
}
