// Where Contacts keeps its data (contacts.db, its Backups and Import reports), and moving it to another folder.
// No screens here: the desktop app asks for the folder and calls these; they are unit-tested on real
// database files.
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { UserError } from './errors';

export const DATA_FILE = 'contacts.db';
/** Folders kept next to the data file, which move with it. */
export const DATA_SUBFOLDERS = ['Backups', 'Import reports'];

export const hasContactsData = (dir: string) => fs.existsSync(path.join(dir, DATA_FILE));

/** The data folder saved in the settings file, or null if none was chosen yet. */
export function readDataLocation(settingsFile: string): string | null {
  try {
    const v = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) as { dataDir?: unknown };
    return typeof v.dataDir === 'string' && v.dataDir ? v.dataDir : null;
  } catch {
    return null;
  }
}

export function writeDataLocation(settingsFile: string, dataDir: string): void {
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({ dataDir }, null, 2));
}

/** True for a folder on another computer (\\server\share): fine for one user, but see the warning. */
export const isNetworkPath = (dir: string) => /^(\\\\|\/\/)/.test(dir);

function counts(file: string) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const ok = db.pragma('integrity_check', { simple: true });
    if (ok !== 'ok') throw new Error(`the data file failed its integrity check (${String(ok)})`);
    const n = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    return { contacts: n('contacts'), territories: n('territories') };
  } finally {
    db.close();
  }
}

export interface MoveResult {
  from: string;
  to: string;
  contacts: number;
  territories: number;
  /** Old files or folders that could not be removed (e.g. open in another program); harmless. */
  leftBehind: string[];
}

/**
 * Moves contacts.db and its Backups / Import reports folders from `from` to `to`. The database must be
 * closed first. Copies, checks the copy (integrity, same number of contacts and territory rows), and only then
 * removes the old files. If anything fails before that, the new copies are removed and nothing changes.
 */
export function moveDataFolder(from: string, to: string): MoveResult {
  const src = path.resolve(from);
  const dst = path.resolve(to);
  const same = (a: string, b: string) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  const inside = (child: string, parent: string) => {
    const rel = path.relative(parent, child);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  };
  if (same(src, dst)) throw new UserError('That is already the folder where Contacts keeps its data.');
  if (DATA_SUBFOLDERS.some((f) => same(dst, path.join(src, f)) || inside(dst, path.join(src, f))))
    throw new UserError(`Choose a folder outside Contacts' ${DATA_SUBFOLDERS.join(' and ')} folders.`);
  if (!hasContactsData(src)) throw new UserError(`There is no Contacts data file in ${src}.`);
  if (hasContactsData(dst)) throw new UserError(`${dst} already has a Contacts data file (${DATA_FILE}). Choose an empty folder, or move that file away first.`);

  const before = counts(path.join(src, DATA_FILE));
  fs.mkdirSync(dst, { recursive: true });
  const created: string[] = [];
  try {
    fs.copyFileSync(path.join(src, DATA_FILE), path.join(dst, DATA_FILE), fs.constants.COPYFILE_EXCL);
    created.push(path.join(dst, DATA_FILE));
    for (const f of DATA_SUBFOLDERS) {
      const s = path.join(src, f);
      const d = path.join(dst, f);
      if (!fs.existsSync(s)) continue;
      const existed = fs.existsSync(d);
      fs.cpSync(s, d, { recursive: true, force: false, errorOnExist: false });
      if (!existed) created.push(d);
    }
    const after = counts(path.join(dst, DATA_FILE));
    if (after.contacts !== before.contacts || after.territories !== before.territories)
      throw new Error(`the copy does not match (contacts ${after.contacts}/${before.contacts}, territory rows ${after.territories}/${before.territories})`);
  } catch (err) {
    for (const c of created.reverse()) fs.rmSync(c, { recursive: true, force: true });
    throw err instanceof UserError ? err : new UserError(`The data could not be moved: ${err instanceof Error ? err.message : String(err)}. Nothing was changed.`);
  }

  // The copy is good: remove the old files.
  const leftBehind: string[] = [];
  for (const name of [DATA_FILE, `${DATA_FILE}-journal`, ...DATA_SUBFOLDERS]) {
    const p = path.join(src, name);
    if (!fs.existsSync(p)) continue;
    try {
      fs.rmSync(p, { recursive: true, force: true });
    } catch {
      leftBehind.push(p);
    }
  }
  try {
    if (fs.readdirSync(src).length === 0) fs.rmdirSync(src);
  } catch {
    /* leave the empty folder */
  }
  return { from: src, to: dst, ...before, leftBehind };
}
