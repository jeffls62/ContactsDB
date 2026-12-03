// Browser checks: drives the real screens in Chromium against made-up data (e2e/fixture.ts) and a
// made-up Census reply. Each check starts from fresh data.
//   npm run e2e
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { chromium, type Page } from 'playwright-core';
import { openDatabase } from '../src/core/db';
import { readExport } from '../src/core/import/readExport';
import { importAccessExport } from '../src/core/import/importAccess';
import { writeFixtureExport } from './fixture';

const PORT = 5181;
const URL = `http://localhost:${PORT}`;
const outDir = path.resolve('e2e-output');
/** A Chrome-type browser already on the computer (set CHROME_PATH to choose one). */
function findBrowser() {
  return [
    process.env.CHROME_PATH, '/opt/pw-browsers/chromium/chrome-linux/chrome', '/opt/pw-browsers/chromium/chrome-linux64/chrome',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((p) => p && fs.existsSync(p));
}

function freshDb(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contacts-e2e-'));
  const file = path.join(dir, 'e2e.db');
  const db = openDatabase(file);
  importAccessExport(db, readExport(writeFixtureExport(dir)), 'made-up sample');
  db.close();
  return file;
}

async function startServer(dbFile: string): Promise<ChildProcess> {
  const p = spawn('npx', ['vite', '--port', String(PORT)], {
    env: { ...process.env, CONTACTS_DB: dbFile, CONTACTS_FAKE_CENSUS: '1', PORT: String(PORT) },
    stdio: 'pipe',
    shell: process.platform === 'win32',
    detached: process.platform !== 'win32', // own process group, so stopping it also stops Vite
  });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(URL)).ok) return p;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  stopServer(p);
  throw new Error('The test server did not start');
}

async function stopServer(p: ChildProcess) {
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F']);
  else {
    try {
      process.kill(-p.pid!, 'SIGTERM');
    } catch {
      /* already stopped */
    }
  }
  // Wait until the port is free so the next check gets a fresh server
  for (let i = 0; i < 40; i++) {
    try {
      await fetch(URL);
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

function expectEq(actual: unknown, expected: unknown, what: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

const field = (p: Page, label: string) => p.getByLabel(label, { exact: true });
async function typeInto(p: Page, label: string, text: string) {
  const f = field(p, label);
  await f.fill(text);
  await f.press('Tab');
  await p.waitForTimeout(250);
}
async function openContact(p: Page, text: string) {
  await p.getByRole('option').filter({ hasText: text }).first().click();
  await p.waitForTimeout(250);
}

const CHECKS: [string, (p: Page) => Promise<void>][] = [
  ['phone numbers typed any way are stored in one format; extension split off', async (p) => {
    await openContact(p, 'Sam Ito');
    await typeInto(p, 'Cell Phone', '+1 (614) 555.0101');
    expectEq(await field(p, 'Cell Phone').inputValue(), '614-555-0101', 'cell');
    await typeInto(p, 'Office Phone', '614 555 0190 ext. 42');
    expectEq(await field(p, 'Office Phone').inputValue(), '614-555-0190', 'office');
    expectEq(await field(p, 'Office Phone Ext').inputValue(), '42', 'ext');
  }],

  ['any change sets Last Changed; only an email change sets Email Changed; Undo puts them back', async (p) => {
    const now = new Date();
    const t = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const shown = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`;
    const last = () => p.locator('#f-lastchanged').textContent();
    await openContact(p, 'Ray Okafor');
    expectEq(await field(p, 'Email Changed').inputValue(), '2024-03-15', 'email changed before');
    expectEq(await last(), '3/15/2024', 'last changed before');
    await typeInto(p, 'Title', 'Operations Manager');
    await typeInto(p, 'Cell Phone', '937 555 0100');
    expectEq(await field(p, 'Email Changed').inputValue(), '2024-03-15', 'email changed after title and phone edits');
    expectEq(await last(), shown, 'last changed after title and phone edits');
    await typeInto(p, 'Email', 'rokafor@brightline-example.com');
    expectEq(await field(p, 'Email Changed').inputValue(), t, 'email changed after email edit');
    for (let i = 0; i < 3; i++) {
      await p.getByRole('button', { name: '↶ Undo' }).click();
      await p.waitForTimeout(250);
    }
    expectEq(await field(p, 'Email').inputValue(), 'ray.okafor@brightline-example.com', 'email after undo');
    expectEq(await field(p, 'Email Changed').inputValue(), '2024-03-15', 'email changed after undo');
    expectEq(await last(), '3/15/2024', 'last changed after undo');
  }],

  ['Copy to New Contact keeps company and address, clears the person', async (p) => {
    await openContact(p, 'Priya Raman');
    await p.getByRole('button', { name: 'Copy to New Contact' }).click();
    await p.waitForTimeout(400);
    expectEq(await field(p, 'Company').inputValue(), 'Coldwater Extrusions', 'company');
    expectEq(await field(p, 'Street Address').inputValue(), '77 Industrial Blvd.', 'street');
    expectEq(await field(p, 'County').inputValue(), 'Allen', 'county');
    expectEq(await p.locator('#f-rep').inputValue(), 'KLM', 'rep');
    expectEq(await field(p, 'First Name').inputValue(), '', 'first');
    expectEq(await field(p, 'Email').inputValue(), '', 'email');
    expectEq(await field(p, 'Office Phone').inputValue(), '', 'office');
    expectEq(await p.evaluate(() => document.activeElement?.id), 'f-first', 'cursor in First Name');
    expectEq(await p.getByRole('option').filter({ hasText: 'Coldwater Extrusions' }).count(), 2, 'two Coldwater contacts');
  }],

  ['pasting a signature fills a new contact, with the address from the same company', async (p) => {
    await p.getByRole('button', { name: 'Paste Signature…' }).click();
    await p.getByLabel('Signature text').fill('Best regards,\n\nLee Park\nMaintenance Lead\nCell 937 555 0123\nlpark@brightline-example.com');
    await p.waitForTimeout(700);
    const d = p.getByRole('dialog');
    expectEq(await d.getByLabel('First Name', { exact: true }).inputValue(), 'Lee', 'first');
    expectEq(await d.getByLabel('Cell Phone', { exact: true }).inputValue(), '937-555-0123', 'cell');
    expectEq(await d.getByLabel('Company', { exact: true }).inputValue(), 'Brightline Plastics, Inc.', 'company from match');
    expectEq(await d.getByLabel('Street Address', { exact: true }).inputValue(), '4410 Example Parkway', 'street from match');
    await d.getByRole('button', { name: 'Add as New Contact' }).click();
    await p.waitForTimeout(500);
    expectEq(await field(p, 'Full Name').inputValue(), 'Lee Park', 'saved name');
    expectEq(await p.locator('#f-rep').inputValue(), 'RST', 'rep copied');
    expectEq(await field(p, 'County').inputValue(), 'Montgomery', 'county copied');
  }],

  ['a signature with its own address gets the county and rep from the address lookup', async (p) => {
    await p.getByRole('button', { name: 'Paste Signature…' }).click();
    await p.getByLabel('Signature text').fill('Kim Osei | Engineering Manager | Example Rotomolding Inc.\n15 Example Way, Westfield, IN 46069\nO: 317.555.0170 x 3 | kosei@rotomold-example.com');
    await p.waitForTimeout(700);
    const d = p.getByRole('dialog');
    expectEq(await d.getByLabel('Office Phone', { exact: true }).inputValue(), '317-555-0170', 'office');
    expectEq(await d.getByLabel('Ext', { exact: true }).inputValue(), '3', 'ext');
    expectEq(await d.getByLabel('ZIP', { exact: true }).inputValue(), '46069', 'zip');
    await d.getByRole('button', { name: 'Add as New Contact' }).click();
    await p.waitForTimeout(600);
    // 46069 crosses county lines (Hamilton/Boone); the made-up Census reply says Boone → ABE
    expectEq(await field(p, 'County').inputValue(), 'Boone', 'county');
    expectEq(await p.locator('#f-rep').inputValue(), 'ABE', 'rep');
  }],

  ['a signature that is a picture is read and fills the fields', async (p) => {
    await p.getByRole('button', { name: 'Paste Signature…' }).click();
    const d = p.getByRole('dialog');
    await d.getByLabel('Signature picture').setInputFiles(path.resolve('test/fixtures/signature-picture.png'));
    await d.getByText('Reading the picture…').waitFor({ state: 'detached', timeout: 60000 });
    await p.waitForTimeout(700);
    expectEq(await d.getByLabel('Full Name', { exact: true }).inputValue(), 'Nora Pike', 'name');
    expectEq(await d.getByLabel('Title', { exact: true }).inputValue(), 'Plant Engineer', 'title');
    expectEq(await d.getByLabel('Office Phone', { exact: true }).inputValue(), '614-555-0148', 'phone');
    expectEq(await d.getByLabel('Email', { exact: true }).inputValue(), 'npike@wrenmolding-example.com', 'email');
    expectEq(await d.getByLabel('Company', { exact: true }).inputValue(), 'Wren Molding Example', 'company');
  }],

  ['changing the ZIP looks up the county and sales rep', async (p) => {
    await openContact(p, 'Ann Lindqvist');
    expectEq(await field(p, 'County').inputValue(), 'Hamilton', 'county before');
    await typeInto(p, 'ZIP', '46069 ');
    await p.waitForTimeout(500);
    expectEq(await field(p, 'County').inputValue(), 'Boone', 'county after');
    expectEq(await p.locator('#f-rep').inputValue(), 'ABE', 'rep after');
    await p.getByText('from the street address (Census)').waitFor();
  }],

  ['email export: since a date, opt-outs never included, CSV saved', async (p) => {
    await openContact(p, 'Tom Becker');
    await p.getByLabel('Marketing Opt Out').click();
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: 'Email Export' }).click();
    await p.getByLabel('On or after').fill('2025-01-01');
    await p.waitForTimeout(400);
    const table = await p.locator('table.data tbody td:first-child').allTextContents();
    expectEq(table.includes('tbecker@riverbend-example.com'), false, 'opted-out Tom left out');
    expectEq(table.includes('alindqvist@westfield-pack-example.com'), false, 'Ann (opted out, shared address) left out');
    expectEq(table.includes('dana.whitfield@brightline-example.com'), true, 'Dana included');
    expectEq(table.includes('ray.okafor@brightline-example.com'), false, 'Ray (updated 2024) left out');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save as CSV…' }).click()]);
    const csv = fs.readFileSync((await dl.path())!, 'utf8');
    expectEq(csv.split('\r\n')[0], '﻿Email,First Name,Last Name,Company,Title,City,State,Sales Rep,Email Changed,Last Changed', 'csv header');
    expectEq(csv.includes('tbecker@'), false, 'csv has no opt-outs');
  }],

  ['search finds by phone digits and city', async (p) => {
    await p.getByLabel('Search contacts').fill('5550123');
    await p.waitForTimeout(400);
    expectEq(await p.getByRole('option').count(), 1, 'one match by phone');
    await p.getByLabel('Search contacts').fill('dayton');
    await p.waitForTimeout(400);
    expectEq(await p.getByRole('option').count(), 2, 'two in Dayton');
  }],

  ['changing the phone format in Settings reformats every number', async (p) => {
    await p.getByRole('button', { name: 'Settings' }).click();
    await p.getByLabel('(614) 578-0434').click();
    await p.waitForTimeout(400);
    await p.getByRole('button', { name: 'Contacts', exact: true }).click();
    await openContact(p, 'Dana Whitfield');
    expectEq(await field(p, 'Office Phone').inputValue(), '(937) 555-0142', 'office');
  }],

  ['salespeople: inactive people are not offered in the Sales Rep box', async (p) => {
    await p.getByRole('button', { name: 'Types & Territories' }).click();
    await p.getByLabel('RST active').click();
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: 'Contacts', exact: true }).click();
    await openContact(p, 'Priya Raman');
    const options = await p.locator('#f-rep option').allTextContents();
    expectEq(options.includes('KLM'), true, 'KLM offered');
    expectEq(options.some((o) => o.startsWith('RST')), false, 'inactive RST not offered');
    await openContact(p, 'Tom Becker');
    expectEq(await p.locator('#f-rep option:checked').textContent(), 'RST (inactive)', 'RST still shown on his own contacts');
  }],

  ['Settings shows the database folder and moves it (desktop parts stood in for)', async (p) => {
    // In the desktop app, choosing and moving the folder happens in the main process (unit-tested in
    // test/data-folder.test.ts); here a stand-in plays that part, and the API still goes to the test server.
    await p.evaluate(`
      let folder = 'D:\\\\Business\\\\Contacts';
      window.contactsApp = {
        call: async (method, ...args) => (await fetch('/__contacts_api/' + method, { method: 'POST', body: JSON.stringify(args) })).json(),
        dataFolder: async () => folder,
        moveDataFolder: async () => { folder = '\\\\\\\\server\\\\share\\\\Contacts'; return { moved: true, folder }; },
        openDataFolder: async () => '',
      };
    `);
    await p.getByRole('button', { name: 'Settings' }).click();
    await p.getByText('D:\\Business\\Contacts').waitFor();
    await p.getByRole('button', { name: 'Move Database…' }).click();
    await p.getByText('\\\\server\\share\\Contacts').waitFor();
  }],

  ['a doubtful value asks first: Cancel goes back to fix it, OK saves it and outlines it', async (p) => {
    await openContact(p, 'Sam Ito');
    // Cancel: not saved, the text stays for fixing
    let asked = '';
    p.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
    await typeInto(p, 'Cell Phone', '614-555-010');
    expectEq(asked.startsWith('Cell Phone has 9 digits; a US number has 10.'), true, 'asked with the reason');
    expectEq(await field(p, 'Cell Phone').inputValue(), '614-555-010', 'typed text kept');
    expectEq(await p.evaluate(() => document.activeElement?.id), 'f-cell', 'back in the box');
    await openContact(p, 'Tom Becker');
    await openContact(p, 'Sam Ito');
    expectEq(await field(p, 'Cell Phone').inputValue(), '', 'nothing was saved');
    // OK: saved as typed, outlined, listed
    p.once('dialog', (d) => void d.accept());
    await typeInto(p, 'Cell Phone', '614-555-010');
    await p.waitForTimeout(300);
    expectEq(await field(p, 'Cell Phone').getAttribute('class'), 'problem', 'outlined');
    await p.getByRole('note', { name: 'Things to check' }).getByText('Cell Phone has 9 digits').waitFor();
    // A good value: no question, outline gone
    await typeInto(p, 'Cell Phone', '614 555 0101');
    expectEq(await field(p, 'Cell Phone').inputValue(), '614-555-0101', 'fixed');
    expectEq(await p.getByRole('note', { name: 'Things to check' }).count(), 0, 'nothing left to check');
  }],

  ['Check Data lists the problems; a row opens the contact; fixed problems drop off', async (p) => {
    await p.getByRole('button', { name: 'Check Data' }).click();
    const emails = p.getByRole('table', { name: 'Email addresses' });
    await emails.waitFor();
    expectEq(await emails.locator('tbody tr').count(), 1, 'one bad email');
    await emails.getByText('Gloria Mendez').click();
    await p.getByRole('note', { name: 'Things to check' }).waitFor();
    expectEq(await field(p, 'Full Name').inputValue(), 'Gloria Mendez', 'opened the contact');
    expectEq(await field(p, 'Email').getAttribute('class'), 'problem', 'email outlined');
    await p.waitForTimeout(400);
    expectEq(await p.getByRole('option').count() > 5, true, 'the contact list is still there');
    await typeInto(p, 'Email', 'gmendez@lakeshore-example.com');
    await p.getByRole('button', { name: 'Check Data' }).click();
    await p.getByRole('table', { name: 'Phone numbers' }).waitFor();
    expectEq(await p.getByRole('table', { name: 'Email addresses' }).count(), 0, 'fixed email dropped off');
  }],

  ['delete asks first and can be undone', async (p) => {
    await openContact(p, 'Jo Price');
    p.once('dialog', (d) => void d.accept());
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.waitForTimeout(300);
    expectEq(await p.getByRole('option').filter({ hasText: 'Jo Price' }).count(), 0, 'deleted');
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(300);
    expectEq(await p.getByRole('option').filter({ hasText: 'Jo Price' }).count(), 1, 'back after undo');
  }],
];

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const exe = findBrowser();
  if (!exe) throw new Error('No Chrome/Chromium/Edge found: set CHROME_PATH.');
  const browser = await chromium.launch({ executablePath: exe });
  let failed = 0;
  const only = process.argv[2];
  for (const [name, check] of CHECKS) {
    if (only && !name.includes(only)) continue;
    const server = await startServer(freshDb());
    const page = await browser.newPage({ viewport: { width: 1300, height: 860 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(URL);
      await page.getByRole('option').first().waitFor();
      await check(page);
      if (errors.length) throw new Error(`Page errors: ${errors.join('; ')}`);
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed++;
      console.log(`  ✗ ${name}\n      ${err instanceof Error ? err.message : String(err)}`);
      await page.screenshot({ path: path.join(outDir, `${name.replace(/\W+/g, '-').slice(0, 60)}.png`) });
    } finally {
      await page.close();
      await stopServer(server);
    }
  }
  await browser.close();
  console.log(failed ? `\n${failed} check(s) failed (screenshots in e2e-output/)` : '\nAll browser checks passed.');
  process.exit(failed ? 1 : 0);
}

void main();
