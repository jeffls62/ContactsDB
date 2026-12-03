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
