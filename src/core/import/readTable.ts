// Reads a spreadsheet the person chose: .xlsx (every sheet) or .csv/.txt (comma, semicolon or tab
// separated). The first row with text is the header row. Values come back as text, except dates from
// Excel, which become YYYY-MM-DD. Old .xls files must be saved as .xlsx or .csv first.
import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { UserError } from '../errors';

export interface Sheet {
  name: string;
  headers: string[];
  /** Data rows (after the header row), one string per header; blank rows left out */
  rows: string[][];
}

export interface Workbook {
  fileName: string;
  sheets: Sheet[];
}

const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();

export async function readTable(fileName: string, data: Buffer): Promise<Workbook> {
  const ext = extOf(fileName);
  if (ext === 'xls') throw new UserError('Old Excel files (.xls) cannot be read. Open it in Excel and save it as .xlsx (Excel Workbook) or .csv, then import that.');
  if (ext === 'xlsx' || ext === 'xlsm') return { fileName, sheets: await readXlsx(data) };
  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') return { fileName, sheets: [readCsv(fileName, data)] };
  throw new UserError('Choose an Excel workbook (.xlsx) or a CSV file (.csv).');
}

function decode(data: Buffer): string {
  // UTF-8 (with or without BOM) is the norm; a file that is not valid UTF-8 is most likely Windows-1252 from Excel.
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(data);
  if (!utf8.includes('�')) return utf8.replace(/^﻿/, '');
  return new TextDecoder('windows-1252').decode(data);
}

export function readCsv(fileName: string, data: Buffer | string): Sheet {
  const text = typeof data === 'string' ? data.replace(/^﻿/, '') : decode(data);
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const count = (c: string) => firstLine.split(c).length - 1;
  const delimiter = [',', ';', '\t'].reduce((best, c) => (count(c) > count(best) ? c : best), ',');
  let records: string[][];
  try {
    records = parse(text, { delimiter, relax_column_count: true, relax_quotes: true, skip_empty_lines: true, bom: true }) as string[][];
  } catch (err) {
    throw new UserError(`This file could not be read as CSV: ${err instanceof Error ? err.message : String(err)}`);
  }
  return toSheet(fileName.replace(/\.[^.]+$/, ''), records);
}

async function readXlsx(data: Buffer): Promise<Sheet[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data as unknown as ArrayBuffer);
  } catch {
    throw new UserError('This file could not be read as an Excel workbook. Open it in Excel and save it as .xlsx or .csv.');
  }
  const sheets: Sheet[] = [];
  wb.eachSheet((ws) => {
    const records: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const out: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) out.push(cellText(row.getCell(c).value));
      records.push(out);
    });
    const sheet = toSheet(ws.name, records);
    if (sheet.headers.length) sheets.push(sheet);
  });
  if (!sheets.length) throw new UserError('This workbook has no sheets with data.');
  return sheets;
}

/** Excel cell → text: dates as YYYY-MM-DD, formulas as their result, rich text and links as their text. */
function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return String(v.text);
    if ('error' in v) return '';
    return '';
  }
  return String(v);
}

function toSheet(name: string, records: string[][]): Sheet {
  const isBlank = (r: string[]) => r.every((v) => !String(v ?? '').trim());
  const start = records.findIndex((r) => !isBlank(r));
  if (start < 0) return { name, headers: [], rows: [] };
  const raw = records[start].map((h) => String(h ?? '').trim());
  // Blank or repeated headers get a name, so every column can be matched.
  const seen = new Map<string, number>();
  const headers = raw.map((h, i) => {
    const base = h || `Column ${i + 1}`;
    const n = (seen.get(base.toLowerCase()) ?? 0) + 1;
    seen.set(base.toLowerCase(), n);
    return n > 1 ? `${base} (${n})` : base;
  });
  let width = headers.length;
  const rows = records.slice(start + 1).filter((r) => !isBlank(r));
  for (const r of rows) width = Math.max(width, r.length);
  while (headers.length < width) headers.push(`Column ${headers.length + 1}`);
  return { name, headers, rows: rows.map((r) => headers.map((_h, i) => String(r[i] ?? ''))) };
}
