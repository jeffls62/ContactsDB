// Builds the complete user guide (Word and PDF) from made-up sample data, in one command:
//
//   npm run user-guide
//
// 1. Creates the made-up sample data (e2e/fixture.ts) in a temporary folder.
// 2. Starts the browser test server on it and takes the screenshots (docs/user-guide/screenshots.mjs).
// 3. Builds docs/Contacts-User-Guide.docx and docs/Contacts-User-Guide.pdf (docs/user-guide/build.py).
//
// Needs Chrome/Chromium/Edge (or CHROME_PATH), Python 3 with Pillow, and LibreOffice + pdftotext for the
// PDF and page numbers. Real business data is never used, so the screenshots and the guide are safe to commit.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { openDatabase } from '../src/core/db';
import { readExport } from '../src/core/import/readExport';
import { importAccessExport } from '../src/core/import/importAccess';
import { writeFixtureExport } from '../e2e/fixture';

const ROOT = path.resolve(__dirname, '..');
const GUIDE = path.join(ROOT, 'docs', 'user-guide');
export const SAMPLE_LABEL = 'Contacts made-up sample data'; // checked by screenshots.mjs

function run(cmd: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', cwd: ROOT, env: { ...process.env, ...env } });
    child.on('error', reject);
    child.on('exit', (code, signal) => (code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} failed (exit ${code ?? signal})`))));
  });
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'contacts-guide-'));
  try {
    const dbFile = path.join(tmp, 'contacts.db');
    const db = openDatabase(dbFile);
    importAccessExport(db, readExport(writeFixtureExport(tmp)), SAMPLE_LABEL);
    db.close();

    process.env.CONTACTS_DB = dbFile;
    process.env.CONTACTS_FAKE_CENSUS = '1'; // address lookups answered from a made-up reply
    const server = await createServer({ configFile: path.join(ROOT, 'vite.config.mts'), logLevel: 'error', server: { port: 0, strictPort: false, host: '127.0.0.1' } });
    await server.listen();
    try {
      fs.rmSync(path.join(GUIDE, 'screenshots'), { recursive: true, force: true }); // no old (or real-data) picture left behind
      await run(process.execPath, [path.join(GUIDE, 'screenshots.mjs')], { CONTACTS_URL: server.resolvedUrls!.local[0] });
    } finally {
      await server.close();
    }
    await run(process.platform === 'win32' ? 'python' : 'python3', [path.join(GUIDE, 'build.py')]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().then(() => process.exit(0), (err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
