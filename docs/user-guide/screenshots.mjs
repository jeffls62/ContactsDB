// Takes the screenshots for the user guide from Contacts running in the browser on made-up data.
//
// Normally run by  npm run user-guide , which creates the made-up sample data (src/core/sample.ts), starts the
// browser test server on it, runs this script and builds the guide. The screenshots are committed to git,
// so this script stops if the server has any other data (such as a copy of the real data).
// Browser: set CHROME_PATH, or it looks for Chrome/Chromium/Edge in the usual places.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(HERE, 'screenshots');
const URL = process.env.CONTACTS_URL || 'http://localhost:5180/';
const SAMPLE_LABEL = 'Contacts made-up sample data'; // same as in scripts/build-user-guide.ts
fs.mkdirSync(OUT, { recursive: true });
const shot = (name) => path.join(OUT, name);

function findBrowser() {
  return [
    process.env.CHROME_PATH, '/opt/pw-browsers/chromium/chrome-linux/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/microsoft-edge',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((p) => p && fs.existsSync(p));
}

const exe = findBrowser();
const b = await chromium.launch(exe ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1300, height: 860 }, deviceScaleFactor: 1.5 });
const p = await ctx.newPage();
const w = (ms = 400) => p.waitForTimeout(ms);
const call = (method, ...args) => p.evaluate(async ([m, a]) => (await (await fetch(`/__contacts_api/${m}`, { method: 'POST', body: JSON.stringify(a) })).json()).value, [method, args]);

// The desktop-only parts of Settings (database folder, updates) shown with example values
await p.addInitScript(() => {
  let folder = 'D:\\Business\\Contacts';
  window.contactsApp = {
    call: async (method, ...args) => (await fetch('/__contacts_api/' + method, { method: 'POST', body: JSON.stringify(args) })).json(),
    dataFolder: async () => folder,
    moveDataFolder: async () => ({ moved: false, folder }),
    openDataFolder: async () => '',
    updates: {
      state: async () => ({ status: 'none', current: '1.0.0', auto: true, canInstall: true, lastCheck: '2026-12-01T09:15:00' }),
      check: async () => ({ status: 'none', current: '1.0.0', auto: true, canInstall: true }),
      install: async () => {},
      setAuto: async (auto) => ({ status: 'none', current: '1.0.0', auto, canInstall: true }),
      openReleasesPage: async () => {},
    },
  };
});

await p.goto(URL);
await p.getByRole('option').first().waitFor({ timeout: 30_000 });

// ---- never photograph real data: the screenshots go into git
const source = (await call('appInfo')).importedFrom;
if (source !== SAMPLE_LABEL) {
  console.error(`This data was imported from "${source}", not the made-up sample data. Use  npm run user-guide .`);
  await b.close();
  process.exit(3);
}

const open = async (name) => {
  await p.getByRole('option').filter({ hasText: name }).first().click();
  await w();
};
const tab = async (name) => {
  await p.getByRole('button', { name, exact: true }).click();
  await w(600);
};

// 1. The main window: Contacts tab with a contact open
await open('Dana Whitfield');
await p.screenshot({ path: shot('main.png') });

// 2. Searching
await p.getByLabel('Search contacts').fill('dayton');
await w(500);
{
  const box = await p.locator('.list-pane').boundingBox();
  await p.screenshot({ path: shot('search.png'), clip: { x: box.x, y: box.y, width: box.width, height: 260 } });
}
await p.getByLabel('Search contacts').fill('');
await w(400);

// 3. Paste Signature, text
await open('Dana Whitfield');
await p.getByRole('button', { name: 'Paste Signature…' }).click();
await p.getByLabel('Signature text').fill('Best regards,\n\nLee Park\nMaintenance Lead\nCell 937 555 0123\nlpark@brightline-example.com');
await w(900);
await p.getByRole('dialog').screenshot({ path: shot('signature-text.png') });
await p.getByRole('button', { name: 'Cancel' }).click();

// 4. Paste Signature, picture
await p.getByRole('button', { name: 'Paste Signature…' }).click();
await p.getByRole('dialog').getByLabel('Signature picture').setInputFiles(path.join(ROOT, 'test', 'fixtures', 'signature-picture.png'));
await p.getByText('Reading the picture…').waitFor({ state: 'detached', timeout: 60_000 });
await w(900);
await p.getByRole('dialog').screenshot({ path: shot('signature-picture.png') });
await p.getByRole('button', { name: 'Cancel' }).click();

// 5. Copy to New Contact (the copy, before the name is typed)
await open('Priya Raman');
await p.getByRole('button', { name: 'Copy to New Contact' }).click();
await w(600);
await p.locator('.detail').screenshot({ path: shot('copy.png') });
await p.getByRole('button', { name: '↶ Undo' }).click();
await w();

// 6. Address check: the county and sales rep from the street address
await open('Ann Lindqvist');
const zip = p.getByLabel('ZIP', { exact: true });
await zip.fill('46069 ');
await zip.press('Tab');
await p.getByText('Address found').waitFor({ timeout: 10_000 });
await w();
await p.locator('fieldset').filter({ hasText: 'Company and Address' }).screenshot({ path: shot('address.png') });

// 7. A contact with things to check (outlined in red)
await open('Gloria Mendez');
await p.getByRole('note', { name: 'Things to check' }).waitFor();
await w();
await p.locator('.detail').screenshot({ path: shot('problems.png') });

// 8. Opt-out and the two dates
await open('Ann Lindqvist');
await p.locator('fieldset').filter({ hasText: 'Mailing and Notes' }).screenshot({ path: shot('mailing.png') });

// 9. Email Export
await tab('Email Export');
await p.getByLabel('On or after').fill('2025-01-01');
await w(700);
await p.screenshot({ path: shot('export.png') });

// 10. Check Data
await tab('Check Data');
await p.getByText('things to check').first().waitFor();
await p.screenshot({ path: shot('checkdata.png') });

// 11. Types & Territories
await tab('Types & Territories');
await p.screenshot({ path: shot('lists.png') });

// 12. Settings
await tab('Settings');
await p.getByText('Database location').waitFor();
await w(1200);
await p.screenshot({ path: shot('settings.png'), fullPage: true });

// 13. Distribution Lists
await tab('Distribution Lists');
await p.getByRole('table', { name: 'Members' }).waitFor();
await p.screenshot({ path: shot('dlists.png') });

// 14. Import: the column matching, then the duplicate review (made-up file)
const csv = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'contacts-guide-csv-')), 'new-contacts.csv');
fs.writeFileSync(csv, [
  'Company,E-mail,First Name,Last Name,Job Title,Zip Code,State,Phone',
  'Harbor Example Foam,eve.test@harbor-example.com,Eve,Test,Buyer,2134,MA,617 555 0177',
  'Brightline Plastics,Dana.Whitfield@Brightline-Example.com,Dana,Whitfield,Director of Purchasing,,,',
].join('\n'));
await tab('Settings');
await p.getByRole('button', { name: 'Import Contacts…' }).click();
await p.getByLabel('File to import').setInputFiles(csv);
await p.getByRole('table', { name: 'Column matching' }).waitFor();
await w();
await p.getByRole('dialog').screenshot({ path: shot('import-match.png') });
await p.getByRole('button', { name: 'Preview' }).click();
await p.getByRole('table', { name: 'Import preview' }).waitFor();
await p.getByRole('button', { name: 'Next' }).click();
await p.getByRole('button', { name: 'Import', exact: true }).click();
await p.getByRole('status', { name: 'Import report' }).waitFor();
await p.getByRole('button', { name: 'Review Duplicates…' }).click();
await p.getByRole('table', { name: 'Side by side' }).waitFor();
await w();
await p.getByRole('dialog').screenshot({ path: shot('duplicates.png') });

await b.close();
console.log('Screenshots written to', OUT);
