import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../src/core/db';
import { readExport } from '../src/core/import/readExport';
import { importAccessExport } from '../src/core/import/importAccess';
import { writeFixtureExport } from '../e2e/fixture';

/** A fresh in-memory database loaded with the made-up sample export. */
export function sampleDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contacts-test-'));
  const db = openDatabase(':memory:');
  const report = importAccessExport(db, readExport(writeFixtureExport(dir)), 'sample');
  return { db, report };
}
