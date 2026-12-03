// Salespeople: initials and active (no names). Contacts and territories store the initials; the Sales Rep box offers active
// people only.
import type { DB } from './db';
import { UserError } from './errors';

export interface Salesperson { initials: string; active: number; contacts: number; counties: number }

export function listSalespeople(db: DB): Salesperson[] {
  return db
    .prepare(
      `SELECT s.initials, s.active,
         (SELECT COUNT(*) FROM contacts c WHERE c.sales_rep = s.initials) AS contacts,
         (SELECT COUNT(DISTINCT t.state || '|' || t.county) FROM territories t WHERE t.sales_rep = s.initials) AS counties
       FROM salespeople s ORDER BY s.active DESC, s.initials`,
    )
    .all() as Salesperson[];
}

/** Initials of the active salespeople (what the Sales Rep boxes offer). */
export function activeInitials(db: DB): string[] {
  return (db.prepare('SELECT initials FROM salespeople WHERE active = 1 ORDER BY initials').all() as { initials: string }[]).map((r) => r.initials);
}

const cleanInitials = (v: string) => v.trim().toUpperCase();

/** Checks a sales rep typed or chosen for a contact or county: '' (none) or initials on the list. */
export function checkRep(db: DB, rep: string): string {
  const i = cleanInitials(rep);
  if (i === '' || i === '---') return '';
  if (!db.prepare('SELECT 1 FROM salespeople WHERE initials = ?').get(i)) {
    throw new UserError(`${i} is not on the salespeople list. Add them on the Types & Territories tab first.`);
  }
  return i;
}

export function addSalesperson(db: DB, initials: string): void {
  const i = cleanInitials(initials);
  if (!/^[A-Z]{1,5}$/.test(i)) throw new UserError('Initials must be 1 to 5 letters.');
  if (db.prepare('SELECT 1 FROM salespeople WHERE initials = ?').get(i)) throw new UserError(`${i} is already on the list.`);
  db.prepare('INSERT INTO salespeople(initials, active) VALUES (?, 1)').run(i);
}

export function setSalespersonActive(db: DB, initials: string, active: boolean | number): void {
  if (!db.prepare('SELECT 1 FROM salespeople WHERE initials = ?').get(initials)) throw new UserError(`${initials} is not on the list.`);
  db.prepare('UPDATE salespeople SET active = ? WHERE initials = ?').run(active ? 1 : 0, initials);
}

/** Removes someone who was added by mistake. Anyone with contacts or counties is made inactive instead. */
export function deleteSalesperson(db: DB, initials: string): void {
  const p = listSalespeople(db).find((s) => s.initials === initials);
  if (!p) throw new UserError(`${initials} is not on the list.`);
  if (p.contacts || p.counties) {
    throw new UserError(`${initials} has ${p.contacts} contact(s) and ${p.counties} county(ies). Untick Active instead, so the history stays.`);
  }
  db.prepare('DELETE FROM salespeople WHERE initials = ?').run(initials);
}

/** Puts any initials found in imported data on the list (Active ticks kept for people already there). */
export function addMissingFromData(db: DB): number {
  return db
    .prepare(
      `INSERT OR IGNORE INTO salespeople(initials)
       SELECT DISTINCT sales_rep FROM territories WHERE sales_rep <> '' UNION SELECT DISTINCT sales_rep FROM contacts WHERE sales_rep <> ''`,
    )
    .run().changes;
}
