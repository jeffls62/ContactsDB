import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { sampleDb } from './helpers';
import { createApi } from '../src/core/api';
import { openDatabase } from '../src/core/db';
import { readCsv, readTable } from '../src/core/import/readTable';
import { autoMatch, CONTACT_FIELDS, MULTI_FIELDS } from '../src/core/import/columns';
import { cleanDate, cleanFlag, splitName } from '../src/core/clean';

const csv = (lines: string[]) => Buffer.from(lines.join('\r\n'), 'utf8').toString('base64');
const match = (headers: string[]) => autoMatch(headers, CONTACT_FIELDS, MULTI_FIELDS) as Record<string, never>;

describe('reading files', () => {
  it('reads CSV with commas, semicolons or tabs, and a BOM', () => {
    expect(readCsv('a.csv', '﻿Name,Email\r\nAl,a@x.com\r\n').headers).toEqual(['Name', 'Email']);
    expect(readCsv('a.csv', 'Name;Email\nAl;a@x.com\n').rows).toEqual([['Al', 'a@x.com']]);
    expect(readCsv('a.csv', 'Name\tEmail\nAl\ta@x.com\n').rows).toEqual([['Al', 'a@x.com']]);
  });

  it('skips blank rows, names blank and repeated headers', () => {
    const s = readCsv('a.csv', '\n,,\nName,,Name\nAl,1,2\n,,\n');
    expect(s.headers).toEqual(['Name', 'Column 2', 'Name (2)']);
    expect(s.rows).toEqual([['Al', '1', '2']]);
  });

  it('reads every sheet of an .xlsx, with dates and numbers as text', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('People');
    ws.addRow(['Full Name', 'Postal Code', 'Created']);
    ws.addRow(['Dana Whitfield', 8837, new Date(Date.UTC(2025, 6, 8))]);
    wb.addWorksheet('Empty');
    const book = await readTable('list.xlsx', Buffer.from(await wb.xlsx.writeBuffer()));
    expect(book.sheets.map((s) => s.name)).toEqual(['People']);
    expect(book.sheets[0].rows[0]).toEqual(['Dana Whitfield', '8837', '2025-07-08']);
  });

  it('explains .xls and other files', async () => {
    await expect(readTable('old.xls', Buffer.from(''))).rejects.toThrow(/save it as .xlsx/);
    await expect(readTable('notes.docx', Buffer.from(''))).rejects.toThrow(/Excel workbook/);
  });
});

describe('matching columns', () => {
  it('matches header variants', () => {
    const headers = ['E-mail', 'Email Address 2', 'Mobile', 'Cell', 'Postal Code', 'Organization', 'Full Name', 'Type 1', 'Type 2', 'Whatever'];
    expect(Object.values(match(headers))).toEqual(['email', '', 'cell_phone', '', 'zip', 'company', 'name', 'types', 'types', '']);
  });

  it('a preset matches by header name, in any column order', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    api.savePreset('contacts', 'My CRM', { 'Customer': 'company', 'Mail': 'email' });
    expect(api.listPresets('contacts')).toEqual(['My CRM']);
    expect(api.matchColumns('contacts', ['Mail', 'City', 'Customer'], 'My CRM')).toEqual({ 0: 'email', 1: 'city', 2: 'company' });
  });
});

describe('cleaning', () => {
  it('names, dates and yes/no', () => {
    expect(splitName('Whitfield, Dana')).toEqual({ first: 'Dana', last: 'Whitfield' });
    expect(splitName('Dr. Marcus T. Ollander, PE')).toEqual({ first: 'Marcus', last: 'Ollander' });
    expect(cleanDate('7/8/2025')).toBe('2025-07-08');
    expect(cleanDate('2025-07-08 00:00:00')).toBe('2025-07-08');
    expect(cleanDate('soon')).toBeNull();
    expect(['yes', 'X', '1', '-1', 'TRUE', 'y'].map(cleanFlag)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(['no', '', '0', 'false'].map(cleanFlag)).toEqual([0, 0, 0, 0]);
  });
});

describe('importing contacts', () => {
  const file = [
    'Full Name,E-mail,Phone,Postal Code,State,Organization,Category,Mailing List,Opt Out,Rep',
    'Pat Quill,PAT@quill-example.com ,(614) 555-0134 x12,8837,NJ,Quill Example Co,Widgets,Spring Mailing,,ZZ',
    'Lee Ross,lee@ross-example.com,614.555.0135,43215,OH,Ross Example,Widgets; Gadgets,Spring Mailing,yes,',
    ',,,,,,Widgets,,,',
    'Dana W.,dana.whitfield@brightline-example.com,937-555-0999,45414,OH,Brightline,,Spring Mailing,,',
    'Pat Again,pat@quill-example.com,,,,,,,,',
  ];

  it('previews the rows as they will be saved, with duplicates marked; changes nothing', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const sheet = (await api.readImportFile('people.csv', csv(file))).sheets[0];
    const before = api.countContacts();
    const p = api.previewImport(sheet, match(sheet.headers));
    expect(api.countContacts()).toBe(before);
    expect(p).toMatchObject({ total: 5, empty: 1, duplicates: 2 });
    expect(p.rows[0].values).toMatchObject({ first_name: 'Pat', last_name: 'Quill', email: 'pat@quill-example.com', office_phone: '614-555-0134', office_ext: '12', zip: '08837' });
    expect(p.rows[3].duplicateOf).toBe('Dana Whitfield');
    expect(p.rows[4].duplicateOf).toBe('row 2 of this file');
  });

  it('adds new contacts, holds duplicates, creates types, lists and salespeople, and is one undo step', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const before = api.countContacts();
    const sheet = (await api.readImportFile('people.csv', csv(file))).sheets[0];
    const { report } = await api.importContacts(sheet, match(sheet.headers), { mode: 'add', source: 'people.csv', newListName: 'Imported Dec' });
    expect(report).toMatchObject({ rows: 5, added: 2, held: 2, skipped: 1, typesCreated: ['Widgets', 'Gadgets'], listsCreated: ['Imported Dec', 'Spring Mailing'], salespeopleAdded: ['ZZ'] });
    expect(api.countContacts()).toBe(before + 2);
    const lee = api.getContact(api.listContacts('ross')[0].id);
    expect(lee.marketing_opt_out).toBe(1);
    // Lee opted out of everything, so the list opt-out starts on too
    expect(api.contactLists(lee.id)).toEqual([
      { list_id: expect.any(Number), name: 'Imported Dec', opted_out: 1 },
      { list_id: expect.any(Number), name: 'Spring Mailing', opted_out: 1 },
    ]);
    expect(api.countHeld()).toBe(2);
    api.undo();
    expect(api.countContacts()).toBe(before);
    expect(api.countHeld()).toBe(0);
    expect(api.listLists().map((l) => l.name)).not.toContain('Spring Mailing');
  });

  it('settles held duplicates: keep, use imported, keep both, fill blanks, merge', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const rows = (n: number) => ['Full Name,E-mail,Phone,Title,Mailing List', ...Array.from({ length: n }, () => 'Dana W.,dana.whitfield@brightline-example.com,937-555-0999,,Spring Mailing')];
    const sheet = (await api.readImportFile('d.csv', csv(rows(4)))).sheets[0];
    await api.importContacts(sheet, match(sheet.headers), { mode: 'add', source: 'd.csv' });
    const held = api.listHeld();
    expect(held).toHaveLength(4);
    expect(held[0].differs).toEqual(['name', 'last_name', 'office_phone']);
    const dana = held[0].existing.id;

    api.resolveHeld(held[0].id, 'keep');
    expect(api.getContact(dana).office_phone).toBe('937-555-0142');
    expect(api.contactLists(dana).map((l) => l.name)).toContain('Spring Mailing'); // the file's list is applied whatever is decided

    api.resolveHeld(held[1].id, 'merge', { office_phone: '937-555-0999' });
    expect(api.getContact(dana)).toMatchObject({ office_phone: '937-555-0999', name: 'Dana Whitfield' });

    const n = api.countContacts();
    api.resolveHeld(held[2].id, 'both');
    expect(api.countContacts()).toBe(n + 1);

    api.resolveHeld(held[3].id, 'imported');
    expect(api.getContact(dana)).toMatchObject({ name: 'Dana W.', title: 'Purchasing Manager' }); // blank title in the file changes nothing
    expect(api.countHeld()).toBe(0);
    expect(() => api.resolveHeld(held[0].id, 'keep')).toThrow(/already been dealt with/);
  });

  it('"fill" only fills blank fields; resolve all at once', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const sheet = (await api.readImportFile('d.csv', csv(['Email,Title,Notes', 'praman@coldwaterext-example.com,CEO,Met at a show', 'tbecker@riverbend-example.com,Boss,']))).sheets[0];
    await api.importContacts(sheet, match(sheet.headers), { mode: 'add', source: 'd.csv' });
    expect(api.resolveAllHeld('fill')).toBe(2);
    expect(api.getContact(api.listContacts('raman')[0].id)).toMatchObject({ title: 'Quality Director', notes: 'Met at a show' });
  });

  it('replace deletes every contact first', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const sheet = (await api.readImportFile('p.csv', csv(file))).sheets[0];
    const { report } = await api.importContacts(sheet, match(sheet.headers), { mode: 'replace', source: 'p.csv' });
    expect(report).toMatchObject({ added: 3, held: 1 });
    expect(api.countContacts()).toBe(3);
  });

  it('needs a name, company or email column, and a field only once', () => {
    const api = createApi(openDatabase(':memory:'));
    const sheet = { name: 's', headers: ['City', 'Town'], rows: [['A', 'B']] };
    expect(() => api.previewImport(sheet, { 0: 'city' })).toThrow(/at least one/);
    expect(() => api.previewImport({ ...sheet, headers: ['Email', 'Mail'] }, { 0: 'email', 1: 'email' })).toThrow(/more than one column/);
  });
});

describe('territories', () => {
  it('imports, adds rows, changes reps, and can replace everything', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const sheet = (await api.readImportFile('t.csv', csv(['Zip Code,State,County,Rep', '45414,OH,MONTGOMERY,MNO', '45040,OH,Warren County,QQ', ',,Nowhere,']))).sheets[0];
    const mapping = api.matchColumns('territories', sheet.headers);
    expect(mapping).toEqual({ 0: 'zip', 1: 'state', 2: 'county', 3: 'sales_rep' });
    const r = await api.importTerritories(sheet, mapping as never, 'add', 't.csv');
    expect(r).toMatchObject({ added: 1, repChanged: 1, skipped: 1, salespeopleAdded: ['QQ'] });
    expect(api.repForCounty('OH', 'Warren')).toEqual(['QQ']);
    await api.importTerritories(sheet, mapping as never, 'replace', 't.csv');
    expect(api.countTerritories()).toBe(2);
  });

  it('adds and deletes counties by hand', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    api.addTerritory({ state: 'oh', county: 'Greene County', sales_rep: 'RST' });
    expect(api.repForCounty('OH', 'Greene')).toEqual(['RST']);
    expect(() => api.addTerritory({ state: 'OH', county: 'greene' })).toThrow(/already in the list/);
    expect(() => api.addTerritory({ state: 'Ohio', county: 'X' })).toThrow(/2-letter/);
    expect(api.deleteCounty('OH', 'Franklin')).toBe(2);
    api.undo();
    expect(api.repForCounty('OH', 'Franklin')).toEqual(['MNO']);
  });
});

describe('export all', () => {
  it('exports every contact and the territories as CSV and Excel, and the export imports again', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const f = await api.exportContacts('csv');
    const text = Buffer.from(f.base64, 'base64').toString('utf8');
    expect(text.split('\r\n')[0]).toMatch(/^﻿Company,Full Name,First Name/);
    expect(text).toContain('Injection Molding; Thermoforming');
    expect(text).toContain('02134');
    const x = await api.exportContacts('xlsx');
    const back = (await api.readImportFile(x.fileName, x.base64)).sheets[0];
    expect(back.rows).toHaveLength(api.countContacts());
    expect(back.rows.some((r) => r.includes('02134'))).toBe(true);
    const fresh = createApi(openDatabase(':memory:'));
    const { report } = await fresh.importContacts(back, fresh.matchColumns('contacts', back.headers) as never, { mode: 'add', source: x.fileName });
    expect(report.added + report.held).toBe(api.countContacts());
    const t = await api.exportTerritories('csv');
    expect(Buffer.from(t.base64, 'base64').toString('utf8')).toContain('ZIP,State,County,Sales Rep');
  });
});

describe('Google Contacts and Outlook files', () => {
  const googleHeaders = ['First Name', 'Last Name', 'Organization Name', 'Organization Title', 'Notes', 'Labels', 'E-mail 1 - Label', 'E-mail 1 - Value', 'E-mail 2 - Value', 'Phone 1 - Label', 'Phone 1 - Value', 'Phone 2 - Value', 'Address 1 - Street', 'Address 1 - City', 'Address 1 - Region', 'Address 1 - Postal Code', 'Website 1 - Value'];
  const outlookHeaders = ['First Name', 'Last Name', 'Title', 'Company', 'Job Title', 'E-mail Address', 'Business Phone', 'Mobile Phone', 'Business Street', 'Business City', 'Business State', 'Business Postal Code', 'Categories'];

  it('recognises each format from its headings, and nothing else', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    expect(api.detectPreset(googleHeaders)).toBe('Google Contacts');
    expect(api.detectPreset(outlookHeaders)).toBe('Outlook');
    expect(api.detectPreset(['Company', 'E-mail', 'Name'])).toBeNull();
    expect(api.builtinPresets('contacts')).toEqual(['Google Contacts', 'Outlook']);
    expect(api.builtinPresets('territories')).toEqual([]);
  });

  it('matches the Google columns: phones by their label, a second email kept in the notes', () => {
    const { db } = sampleDb();
    const m = createApi(db).matchColumns('contacts', googleHeaders, 'Google Contacts') as Record<number, string>;
    expect(googleHeaders.map((_h, i) => m[i])).toEqual(['first_name', 'last_name', 'company', 'title', 'notes', 'lists', '', 'email', 'email_2', '', 'phone_by_label', 'phone_by_label', 'street', 'city', 'state', 'zip', 'website']);
  });

  it("Outlook's Title (Mr./Dr.) is not taken as the job title", () => {
    const { db } = sampleDb();
    const m = createApi(db).matchColumns('contacts', outlookHeaders, 'Outlook') as Record<number, string>;
    expect(m[2]).toBe('name_prefix');
    expect(m[4]).toBe('title');
    expect(m[6]).toBe('office_phone');
    expect(m[7]).toBe('cell_phone');
    expect(m[12]).toBe('types');
  });

  it("Google's labels become lists, without its own * labels", async () => {
    const db = openDatabase(':memory:');
    const api = createApi(db);
    const wb = await api.readImportFile('g.csv', csv([googleHeaders.join(','), 'Eve,Test,Acme,Buyer,,* myContacts ::: Spring Show ::: Clients,Work,eve@acme-example.com,,Work,614 555 0100,,1 Main St,Dayton,OH,45414,acme-example.com']));
    const mapping = api.matchColumns('contacts', wb.sheets[0].headers, 'Google Contacts') as never;
    const r = await api.importContacts(wb.sheets[0], mapping, { mode: 'add', source: 'g.csv' });
    expect(r.report.added).toBe(1);
    expect(api.listLists().map((l) => l.name).sort()).toEqual(['Clients', 'Spring Show']);
    expect(api.getContact(1).office_phone).toBe('614-555-0100');
  });

  it('exports files in the other service\'s format, and they import back', async () => {
    const { db } = sampleDb();
    const api = createApi(db);
    for (const [format, preset] of [['google', 'Google Contacts'], ['outlook', 'Outlook']] as const) {
      const f = await api.exportContacts(format);
      const wb = await api.readImportFile(f.fileName, f.base64);
      const sheet = wb.sheets[0];
      expect(api.detectPreset(sheet.headers)).toBe(preset);
      const preview = api.previewImport(sheet, api.matchColumns('contacts', sheet.headers, preset) as never, 'add');
      expect(preview.total).toBe(api.countContacts());
      expect(preview.rows.some((r) => r.values.email === 'dana.whitfield@brightline-example.com' && r.values.office_phone === '937-555-0142')).toBe(true);
    }
  });
});

describe('Google rows as Google really writes them', () => {
  it('phones go by their label, several values in a cell take the first, names and a second email are kept', async () => {
    const db = openDatabase(':memory:');
    const api = createApi(db);
    const h = ['First Name', 'Middle Name', 'Last Name', 'Name Prefix', 'Name Suffix', 'Labels', 'E-mail 1 - Value', 'E-mail 2 - Value', 'Phone 1 - Label', 'Phone 1 - Value', 'Phone 2 - Label', 'Phone 2 - Value', 'Phone 3 - Label', 'Phone 3 - Value'];
    const rows = [
      'Dana,Q,Example,Dr,PE,Family ::: * family ::: * myContacts,a@x-example.com ::: b@x-example.com,home@x-example.com,Mobile,+1 317-223-8276 ::: 317-223-8276,Work,317 489 0663,Home,(317) 555-0101',
      'Fax,,Person,,,* myContacts,f@x-example.com,,Work Fax,317 555 0102,Mobile,317 555 0103,Mobile,317 555 0104',
    ];
    const wb = await api.readImportFile('g.csv', csv([h.join(','), ...rows]));
    const sheet = wb.sheets[0];
    const mapping = api.matchColumns('contacts', sheet.headers, 'Google Contacts') as never;
    await api.importContacts(sheet, mapping, { mode: 'add', source: 'g.csv' });
    const [a, b] = [api.getContact(1), api.getContact(2)];
    expect([a.cell_phone, a.office_phone, a.other_phone]).toEqual(['317-223-8276', '317-489-0663', '317-555-0101']);
    expect(a.email).toBe('a@x-example.com');
    expect(a.name).toBe('Dr Dana Q Example PE');
    expect(a.notes).toBe('Email 2: home@x-example.com');
    expect(api.listLists().map((l) => l.name)).toEqual(['Family']);
    // fax is not imported; a second Mobile goes to Other Phone
    expect([b.cell_phone, b.office_phone, b.other_phone]).toEqual(['317-555-0103', '', '317-555-0104']);
  });
});
