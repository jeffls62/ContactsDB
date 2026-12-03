// Reads the folder or .zip produced by the modExportAll VBA script and returns the
// data\*.csv tables as arrays of row objects (all values are strings).
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { parse } from 'csv-parse/sync';

export type Row = Record<string, string>;
export type ExportTables = Record<string, Row[]>;

/** The Access tables the import needs (Contact Database). */
export const REQUIRED_TABLES = ['Customer Contact List', 'Sales Rep by County', 'Type'];

function parseCsv(text: string): Row[] {
  return parse(text, { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true }) as Row[];
}

/** Matches ".../data/<Table>.csv" inside the export. */
const DATA_FILE = /(?:^|[\\/])data[\\/]([^\\/]+)\.csv$/i;
/** Matches ".../summary.txt" inside the export. */
const SUMMARY_FILE = /(?:^|[\\/])summary\.txt$/i;
/** The line ExportStructureOnly writes into summary.txt. */
const STRUCTURE_ONLY = /^Mode: structure only/im;

export function readExport(source: string, required: string[] = REQUIRED_TABLES): ExportTables {
  const tables: ExportTables = {};
  let structureOnly = false;
  if (fs.statSync(source).isDirectory()) {
    for (const file of walk(source)) {
      const m = DATA_FILE.exec(file);
      if (m) tables[m[1]] = parseCsv(fs.readFileSync(file, 'utf8'));
      else if (SUMMARY_FILE.test(file)) structureOnly ||= STRUCTURE_ONLY.test(fs.readFileSync(file, 'utf8'));
    }
  } else {
    const zip = new AdmZip(source);
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const m = DATA_FILE.exec(entry.entryName);
      if (m) tables[m[1]] = parseCsv(entry.getData().toString('utf8'));
      else if (SUMMARY_FILE.test(entry.entryName)) structureOnly ||= STRUCTURE_ONLY.test(entry.getData().toString('utf8'));
    }
  }
  if (structureOnly && Object.keys(tables).length === 0) {
    throw new Error(
      'This is a structure-only export (made with ExportStructureOnly): it has no table data, so there is ' +
        'nothing to import. Run ExportEverything in Access to make an export with the data.',
    );
  }
  const missing = required.filter((t) => !(t in tables));
  if (missing.length > 0) {
    throw new Error(
      `This does not look like an export of the Contact Database. Missing data files: ${missing.join(', ')}. ` +
        'Choose the .zip (or folder) created by the export script.',
    );
  }
  return tables;
}

function* walk(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}
