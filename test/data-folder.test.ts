// Choosing and moving the data folder, on real database files in temporary folders.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/core/db';
import { createApi } from '../src/core/api';
import { hasContactsData, isNetworkPath, moveDataFolder, readDataLocation, writeDataLocation } from '../src/core/dataFolder';

const temps: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'contacts-folder-'));
  temps.push(d);
  return d;
};
afterEach(() => {
  for (const d of temps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A data folder like a real one: contacts.db with two contacts, a backup, an import report. */
function dataFolder() {
  const dir = path.join(tmp(), 'Contacts');
  fs.mkdirSync(path.join(dir, 'Backups'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Import reports'), { recursive: true });
  const db = openDatabase(path.join(dir, 'contacts.db'));
  const api = createApi(db);
  api.createContact({ company: 'Made-up Co', first_name: 'Ada' });
  api.createContact({ company: 'Made-up Co', first_name: 'Bo' });
  db.close();
  fs.writeFileSync(path.join(dir, 'Backups', 'contacts-startup.db'), 'backup');
  fs.writeFileSync(path.join(dir, 'Import reports', 'report.txt'), 'report');
  return dir;
}

describe('data location setting', () => {
  it('is saved and read back; a missing or broken settings file means "not chosen yet"', () => {
    const f = path.join(tmp(), 'sub', 'data-location.json');
    expect(readDataLocation(f)).toBeNull();
    writeDataLocation(f, 'D:\\Business\\Contacts');
    expect(readDataLocation(f)).toBe('D:\\Business\\Contacts');
    fs.writeFileSync(f, '{not json');
    expect(readDataLocation(f)).toBeNull();
  });
  it('recognises network folders', () => {
    expect(isNetworkPath('\\\\server\\share\\Contacts')).toBe(true);
    expect(isNetworkPath('D:\\Contacts')).toBe(false);
  });
});

describe('moving the data folder', () => {
  it('moves the data file, backups and import reports, checks the copy, and removes the old ones', () => {
    const from = dataFolder();
    const to = path.join(tmp(), 'Other drive', 'Contacts data');
    const r = moveDataFolder(from, to);
    expect(r).toMatchObject({ contacts: 2, territories: 0, leftBehind: [] });
    expect(hasContactsData(to)).toBe(true);
    expect(fs.readFileSync(path.join(to, 'Backups', 'contacts-startup.db'), 'utf8')).toBe('backup');
    expect(fs.readFileSync(path.join(to, 'Import reports', 'report.txt'), 'utf8')).toBe('report');
    expect(fs.existsSync(from)).toBe(false); // the old folder was emptied and removed
    const db = openDatabase(path.join(to, 'contacts.db'));
    expect(createApi(db).listContacts('').map((c) => c.name)).toEqual(['Ada', 'Bo']);
    db.close();
  });
  it('keeps other files in the old folder, and the folder itself', () => {
    const from = dataFolder();
    fs.writeFileSync(path.join(from, 'notes.txt'), 'mine');
    moveDataFolder(from, path.join(tmp(), 'new'));
    expect(fs.readdirSync(from)).toEqual(['notes.txt']);
  });
  it('can move into a folder that already has other files (e.g. the Access folder)', () => {
    const from = dataFolder();
    const to = tmp();
    fs.writeFileSync(path.join(to, 'Contact Database.accdb'), 'access');
    moveDataFolder(from, to);
    expect(fs.readdirSync(to).sort()).toEqual(['Backups', 'Contact Database.accdb', 'Import reports', 'contacts.db']);
  });
  it('refuses a folder that already has Contacts data, and changes nothing', () => {
    const from = dataFolder();
    const to = dataFolder();
    expect(() => moveDataFolder(from, to)).toThrow(/already has a Contacts data file/);
    expect(hasContactsData(from)).toBe(true);
  });
  it('refuses the same folder, and a folder inside its own Backups', () => {
    const from = dataFolder();
    expect(() => moveDataFolder(from, from)).toThrow(/already the folder/);
    expect(() => moveDataFolder(from, path.join(from, 'Backups', 'x'))).toThrow(/outside/);
  });
  it('if the copy fails, nothing changes and no partial copy is left', () => {
    const from = dataFolder();
    fs.writeFileSync(path.join(from, 'contacts.db'), 'this is not a database');
    const to = path.join(tmp(), 'new');
    expect(() => moveDataFolder(from, to)).toThrow();
    expect(fs.existsSync(path.join(from, 'contacts.db'))).toBe(true);
    expect(fs.existsSync(path.join(to, 'contacts.db'))).toBe(false);
  });
});
