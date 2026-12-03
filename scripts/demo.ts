// Opens the screens in a browser on made-up data (no Electron needed):
//   npm run demo        then open http://localhost:5180
// Address lookups answer from a made-up reply unless CONTACTS_REAL_CENSUS=1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openDatabase } from '../src/core/db';
import { loadSampleData } from '../src/core/sample';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contacts-demo-'));
const file = path.join(dir, 'demo.db');
const db = openDatabase(file);
loadSampleData(db);
db.close();
console.log(`Made-up data in ${file}`);
const env = { ...process.env, CONTACTS_DB: file, ...(process.env.CONTACTS_REAL_CENSUS ? {} : { CONTACTS_FAKE_CENSUS: '1' }) };
spawn('npx', ['vite'], { stdio: 'inherit', env, shell: process.platform === 'win32' });
