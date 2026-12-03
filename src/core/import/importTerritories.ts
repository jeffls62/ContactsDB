// Import the sales rep territory table (ZIP, State, County, Sales Rep) from a spreadsheet.
import type { DB } from '../db';
import { UserError } from '../errors';
import { cleanInitials, cleanState, cleanText, cleanZip, emptyReport, type CleanReport } from '../clean';
import type { TerritoryField } from './columns';
import type { Sheet } from './readTable';
import { setSalesTerritories } from '../settings';

export type TerritoryMapping = Record<string, TerritoryField | ''>;

export interface TerritoryReport extends CleanReport {
  source: string;
  rows: number;
  added: number;
  /** Rows already in the table (same ZIP, state and county) */
  unchanged: number;
  repChanged: number;
  skipped: number;
  salespeopleAdded: string[];
}

/**
 * mode 'add': rows are added; a row with the same ZIP, state and county gets the file's sales rep.
 * mode 'replace': the whole territory table is replaced by the file.
 */
export function importTerritories(db: DB, sheet: Sheet, mapping: TerritoryMapping, mode: 'add' | 'replace', source: string): TerritoryReport {
  const col = (f: TerritoryField) => Object.entries(mapping).find(([, v]) => v === f)?.[0];
  if (!col('state') || !col('county')) throw new UserError('Match the State and County columns (ZIP and Sales Rep are optional).');
  const r: TerritoryReport = { ...emptyReport(), source, rows: sheet.rows.length, added: 0, unchanged: 0, repChanged: 0, skipped: 0, salespeopleAdded: [] };
  const val = (cells: string[], f: TerritoryField) => {
    const c = col(f);
    return c === undefined ? '' : cells[Number(c)] ?? '';
  };
  if (mode === 'replace') db.exec('DELETE FROM territories');
  setSalesTerritories(db, true); // importing a territory table means they are wanted
  const addRep = db.prepare('INSERT OR IGNORE INTO salespeople(initials, active) VALUES (?, 1)');
  const find = db.prepare('SELECT id, sales_rep FROM territories WHERE zip = ? AND state = ? AND county = ? COLLATE NOCASE');
  const ins = db.prepare('INSERT INTO territories(zip, state, county, sales_rep) VALUES (?, ?, ?, ?)');
  const upd = db.prepare('UPDATE territories SET sales_rep = ? WHERE id = ?');
  sheet.rows.forEach((cells, i) => {
    const who = `Row ${i + 2}`;
    const state = cleanState(val(cells, 'state'));
    const county = cleanText(val(cells, 'county')).replace(/\s+county$/i, '');
    if (!state || !county) {
      r.skipped++;
      r.notes.push(`${who} skipped: no state or county.`);
      return;
    }
    const zip = cleanZip(val(cells, 'zip'), state, r, who);
    const rep = cleanInitials(val(cells, 'sales_rep'));
    if (rep && addRep.run(rep).changes) r.salespeopleAdded.push(rep);
    const hit = find.get(zip, state, county) as { id: number; sales_rep: string } | undefined;
    if (!hit) {
      ins.run(zip, state, county, rep);
      r.added++;
    } else if (rep && hit.sales_rep !== rep) {
      upd.run(rep, hit.id);
      r.repChanged++;
    } else r.unchanged++;
  });
  return r;
}
