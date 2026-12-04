// File → Export: every contact (all fields, types and lists) or the territory table, as CSV or Excel.
// The column headers are the ones the import matches automatically, so an export can be imported again.
import ExcelJS from 'exceljs';
import type { DB } from './db';
import { salesTerritoriesOn } from './settings';

const CONTACT_COLUMNS: [string, string][] = [
  ['Company', 'company'], ['Full Name', 'name'], ['First Name', 'first_name'], ['Last Name', 'last_name'], ['Title', 'title'],
  ['Email', 'email'], ['Web Site', 'website'], ['Cell Phone', 'cell_phone'], ['Office Phone', 'office_phone'], ['Ext', 'office_ext'],
  ['Other Phone', 'other_phone'], ['Street Address', 'street'], ['City', 'city'], ['State', 'state'], ['ZIP', 'zip'], ['County', 'county'],
  ['Sales Rep', 'sales_rep'], ['Types', 'types'], ['Lists', 'lists'], ['Marketing Opt Out', 'opt_out'], ['Opt-out Date', 'opt_out_date'],
  ['Email Changed', 'email_changed'], ['Last Changed', 'last_changed'], ['Date Added', 'created_at'], ['Notes', 'notes'],
];

export function contactTable(db: DB): { headers: string[]; rows: string[][] } {
  const rows = db
    .prepare(
      `SELECT c.*, CASE c.marketing_opt_out WHEN 1 THEN 'Yes' ELSE '' END AS opt_out,
         COALESCE((SELECT group_concat(name, '; ') FROM (SELECT t.name FROM contact_types ct JOIN types t ON t.id = ct.type_id WHERE ct.contact_id = c.id ORDER BY t.sort, t.id)), '') AS types,
         COALESCE((SELECT group_concat(name, '; ') FROM (SELECT l.name FROM list_members m JOIN lists l ON l.id = m.list_id WHERE m.contact_id = c.id ORDER BY l.name COLLATE NOCASE)), '') AS lists
       FROM contacts c ORDER BY c.company COLLATE NOCASE, c.last_name COLLATE NOCASE, c.first_name COLLATE NOCASE, c.id`,
    )
    .all() as Record<string, unknown>[];
  const cols = salesTerritoriesOn(db) ? CONTACT_COLUMNS : CONTACT_COLUMNS.filter(([, k]) => k !== 'sales_rep');
  return { headers: cols.map(([h]) => h), rows: rows.map((r) => cols.map(([, k]) => String(r[k] ?? ''))) };
}

interface ContactRowData extends Record<string, string> { types: string; lists: string }

function allContacts(db: DB): ContactRowData[] {
  return db
    .prepare(
      `SELECT c.*,
         COALESCE((SELECT group_concat(name, '; ') FROM (SELECT t.name FROM contact_types ct JOIN types t ON t.id = ct.type_id WHERE ct.contact_id = c.id ORDER BY t.sort, t.id)), '') AS types,
         COALESCE((SELECT group_concat(name, ' ::: ') FROM (SELECT l.name FROM list_members m JOIN lists l ON l.id = m.list_id WHERE m.contact_id = c.id ORDER BY l.name COLLATE NOCASE)), '') AS lists
       FROM contacts c ORDER BY c.company COLLATE NOCASE, c.last_name COLLATE NOCASE, c.first_name COLLATE NOCASE, c.id`,
    )
    .all() as ContactRowData[];
}

/** First and last name; a contact with only a full name gets it as the first name so it is not lost. */
const names = (c: Record<string, string>) => (c.first_name || c.last_name ? [c.first_name ?? '', c.last_name ?? ''] : [c.name ?? '', '']);
const withExt = (c: Record<string, string>) => (c.office_phone && c.office_ext ? `${c.office_phone} x${c.office_ext}` : c.office_phone ?? '');

/**
 * Contacts as the CSV Google Contacts imports (contacts.google.com → Import). Phone 1 is the office phone,
 * 2 the cell and 3 the other phone, as the import side reads them; the lists become Labels.
 */
export function googleTable(db: DB): { headers: string[]; rows: string[][] } {
  const headers = [
    'First Name', 'Last Name', 'Organization Name', 'Organization Title', 'Notes', 'Labels', 'E-mail 1 - Label', 'E-mail 1 - Value',
    'Phone 1 - Label', 'Phone 1 - Value', 'Phone 2 - Label', 'Phone 2 - Value', 'Phone 3 - Label', 'Phone 3 - Value',
    'Address 1 - Label', 'Address 1 - Street', 'Address 1 - City', 'Address 1 - Region', 'Address 1 - Postal Code', 'Website 1 - Label', 'Website 1 - Value',
  ];
  const rows = allContacts(db).map((c) => {
    const [first, last] = names(c);
    const phone = (label: string, v: string) => (v ? [label, v] : ['', '']);
    return [
      first, last, c.company, c.title, c.notes, c.lists, c.email ? 'Work' : '', c.email,
      ...phone('Work', withExt(c)), ...phone('Mobile', c.cell_phone), ...phone('Other', c.other_phone),
      c.street || c.city || c.zip ? 'Work' : '', c.street, c.city, c.state, c.zip, c.website ? 'Work' : '', c.website,
    ];
  });
  return { headers, rows };
}

/** Contacts as the CSV Outlook imports (Outlook's own column names; business phone and address; Types as Categories). */
export function outlookTable(db: DB): { headers: string[]; rows: string[][] } {
  const headers = [
    'First Name', 'Last Name', 'Company', 'Job Title', 'E-mail Address', 'Business Phone', 'Mobile Phone', 'Home Phone',
    'Business Street', 'Business City', 'Business State', 'Business Postal Code', 'Web Page', 'Notes', 'Categories',
  ];
  const rows = allContacts(db).map((c) => {
    const [first, last] = names(c);
    return [first, last, c.company, c.title, c.email, withExt(c), c.cell_phone, c.other_phone, c.street, c.city, c.state, c.zip, c.website, c.notes, c.types];
  });
  return { headers, rows };
}

export function territoryTable(db: DB): { headers: string[]; rows: string[][] } {
  const rows = db.prepare('SELECT zip, state, county, sales_rep FROM territories ORDER BY state, county, zip').all() as Record<string, string>[];
  return { headers: ['ZIP', 'State', 'County', 'Sales Rep'], rows: rows.map((r) => [r.zip, r.state, r.county, r.sales_rep]) };
}

/** A cell that starts like a formula (=, +, -, @) is quoted with ' so Excel shows it as text. */
const csvCell = (v: string) => (/[",\r\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${(/^[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""')}"` : v);

export function toCsv(t: { headers: string[]; rows: string[][] }): string {
  return '﻿' + [t.headers, ...t.rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** An .xlsx file (base64), every column as text so ZIP codes keep their leading zeros. */
export async function toXlsx(t: { headers: string[]; rows: string[][] }, sheetName: string): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.columns = t.headers.map((h) => ({ header: h, width: Math.min(40, Math.max(10, h.length + 2)), style: { numFmt: '@' } }));
  ws.addRows(t.rows);
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as ArrayBuffer).toString('base64');
}
