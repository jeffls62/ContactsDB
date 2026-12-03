// Distribution lists: named lists of contacts, filled by hand (no self-updating rules). A contact can be
// in any number of lists.
//
// Opt-outs: the contact's Marketing Opt Out is for every list and always wins. Each membership also has
// its own opt-out, copied from Marketing Opt Out when the contact is added and changed on its own after
// that. A contact is sent mail from a list only when neither is set. When Marketing Opt Out is on but a
// list's opt-out is off, the screens show a warning (nothing is changed automatically).
import type { DB } from './db';
import { UserError } from './errors';
import { today } from './contacts';

export interface ListRow {
  id: number;
  name: string;
  description: string;
  created_at: string;
  members: number;
  /** Members who would be sent mail (neither opt-out set) */
  active: number;
  /** Members opted out of this list */
  optedOut: number;
  /** Members opted out of all marketing whose list opt-out is off (shown as a warning) */
  globalOnly: number;
}

export interface MemberRow {
  contact_id: number;
  name: string;
  company: string;
  email: string;
  added_at: string;
  opted_out: number;
  opt_out_date: string | null;
  marketing_opt_out: number;
}

/** A contact's membership, for the Lists field on the contact screen. */
export interface ContactListRow { list_id: number; name: string; opted_out: number }

const COUNTS = `
  (SELECT COUNT(*) FROM list_members m WHERE m.list_id = l.id) AS members,
  (SELECT COUNT(*) FROM list_members m JOIN contacts c ON c.id = m.contact_id WHERE m.list_id = l.id AND m.opted_out = 0 AND c.marketing_opt_out = 0) AS active,
  (SELECT COUNT(*) FROM list_members m WHERE m.list_id = l.id AND m.opted_out = 1) AS optedOut,
  (SELECT COUNT(*) FROM list_members m JOIN contacts c ON c.id = m.contact_id WHERE m.list_id = l.id AND m.opted_out = 0 AND c.marketing_opt_out = 1) AS globalOnly`;

export function listLists(db: DB): ListRow[] {
  return db.prepare(`SELECT l.id, l.name, l.description, l.created_at, ${COUNTS} FROM lists l ORDER BY l.name COLLATE NOCASE`).all() as ListRow[];
}

export function getList(db: DB, id: number): ListRow {
  const row = db.prepare(`SELECT l.id, l.name, l.description, l.created_at, ${COUNTS} FROM lists l WHERE l.id = ?`).get(id) as ListRow | undefined;
  if (!row) throw new UserError('That list no longer exists.');
  return row;
}

export const listName = (db: DB, id: number) => (db.prepare('SELECT name FROM lists WHERE id = ?').get(id) as { name: string } | undefined)?.name ?? 'list';

function checkName(db: DB, name: string, exceptId = 0): string {
  const n = name.replace(/\s+/g, ' ').trim();
  if (!n) throw new UserError('A list needs a name.');
  if (db.prepare('SELECT 1 FROM lists WHERE name = ? COLLATE NOCASE AND id <> ?').get(n, exceptId)) throw new UserError(`There is already a list called ${n}.`);
  return n;
}

export function createList(db: DB, name: string, description = ''): number {
  return Number(db.prepare('INSERT INTO lists(name, description) VALUES (?, ?)').run(checkName(db, name), description.trim()).lastInsertRowid);
}

/** The list with this name, created if it does not exist yet (imports). */
export function listByName(db: DB, name: string): number {
  const n = name.replace(/\s+/g, ' ').trim();
  const row = db.prepare('SELECT id FROM lists WHERE name = ? COLLATE NOCASE').get(n) as { id: number } | undefined;
  return row ? row.id : createList(db, n);
}

export function renameList(db: DB, id: number, name: string, description?: string): void {
  getList(db, id);
  db.prepare('UPDATE lists SET name = ? WHERE id = ?').run(checkName(db, name, id), id);
  if (description !== undefined) db.prepare('UPDATE lists SET description = ? WHERE id = ?').run(description.trim(), id);
}

/** A copy of a list with the same members and the same list opt-outs. */
export function duplicateList(db: DB, id: number, name: string): number {
  const src = getList(db, id);
  const copy = createList(db, name, src.description);
  db.prepare('INSERT INTO list_members(list_id, contact_id, added_at, opted_out, opt_out_date) SELECT ?, contact_id, added_at, opted_out, opt_out_date FROM list_members WHERE list_id = ?').run(copy, id);
  return copy;
}

export function deleteList(db: DB, id: number): void {
  getList(db, id);
  db.prepare('DELETE FROM lists WHERE id = ?').run(id);
}

export function listMembers(db: DB, listId: number, search = ''): MemberRow[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `lower(c.company||' '||c.name||' '||c.email||' '||c.city||' '||c.state)`;
  return db
    .prepare(
      `SELECT m.contact_id, c.name, c.company, c.email, m.added_at, m.opted_out, m.opt_out_date, c.marketing_opt_out
       FROM list_members m JOIN contacts c ON c.id = m.contact_id
       WHERE m.list_id = ? ${words.map(() => `AND instr(${hay}, ?) > 0`).join(' ')}
       ORDER BY c.company COLLATE NOCASE, c.last_name COLLATE NOCASE, c.first_name COLLATE NOCASE, c.id`,
    )
    .all(listId, ...words) as MemberRow[];
}

/**
 * Adds contacts to a list. Each new member's list opt-out starts as a copy of their Marketing Opt Out.
 * Contacts already in the list are left as they are. Returns how many were added.
 */
export function addToList(db: DB, listId: number, contactIds: number[]): number {
  getList(db, listId);
  const ins = db.prepare(
    `INSERT OR IGNORE INTO list_members(list_id, contact_id, opted_out, opt_out_date)
     SELECT ?, id, marketing_opt_out, CASE WHEN marketing_opt_out = 1 THEN COALESCE(opt_out_date, ?) END FROM contacts WHERE id = ?`,
  );
  let n = 0;
  for (const id of new Set(contactIds)) n += ins.run(listId, today(), id).changes;
  return n;
}

export function removeFromList(db: DB, listId: number, contactIds: number[]): number {
  const del = db.prepare('DELETE FROM list_members WHERE list_id = ? AND contact_id = ?');
  let n = 0;
  for (const id of new Set(contactIds)) n += del.run(listId, id).changes;
  return n;
}

export function setListOptOut(db: DB, listId: number, contactId: number, optedOut: boolean): void {
  const r = db
    .prepare('UPDATE list_members SET opted_out = ?, opt_out_date = ? WHERE list_id = ? AND contact_id = ?')
    .run(optedOut ? 1 : 0, optedOut ? today() : null, listId, contactId);
  if (!r.changes) throw new UserError('That contact is not in this list.');
}

export function contactLists(db: DB, contactId: number): ContactListRow[] {
  return db
    .prepare('SELECT m.list_id, l.name, m.opted_out FROM list_members m JOIN lists l ON l.id = m.list_id WHERE m.contact_id = ? ORDER BY l.name COLLATE NOCASE')
    .all(contactId) as ContactListRow[];
}

/** Puts a contact in exactly these lists (the tick boxes on the contact screen). */
export function setContactLists(db: DB, contactId: number, listIds: number[]): void {
  const want = new Set(listIds);
  for (const row of contactLists(db, contactId)) if (!want.has(row.list_id)) removeFromList(db, row.list_id, [contactId]);
  for (const id of want) addToList(db, id, [contactId]);
}

/**
 * The lists that will start sending to a contact if their Marketing Opt Out is turned off: those whose
 * own opt-out is off. Shown when someone turns the global opt-out off.
 */
export function listsThatWouldSend(db: DB, contactId: number): string[] {
  return (db
    .prepare('SELECT l.name FROM list_members m JOIN lists l ON l.id = m.list_id WHERE m.contact_id = ? AND m.opted_out = 0 ORDER BY l.name COLLATE NOCASE')
    .all(contactId) as { name: string }[]).map((r) => r.name);
}

export interface MatchFilter {
  salesRep?: string;
  state?: string;
  typeId?: number | null;
  /** Email changed on or after (YYYY-MM-DD) */
  since?: string;
  search?: string;
}

/** The contacts a filter picks (for "Add all matching…": a one-time fill, not saved). */
export function matchingContacts(db: DB, f: MatchFilter): number[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.salesRep) (where.push('c.sales_rep = ?'), args.push(f.salesRep));
  if (f.state) (where.push('c.state = ?'), args.push(f.state.trim().toUpperCase()));
  if (f.typeId) (where.push('EXISTS (SELECT 1 FROM contact_types ct WHERE ct.contact_id = c.id AND ct.type_id = ?)'), args.push(f.typeId));
  if (f.since) (where.push('c.email_changed >= ?'), args.push(f.since));
  for (const w of (f.search ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)) {
    where.push(`instr(lower(c.company||' '||c.name||' '||c.email||' '||c.city||' '||c.state||' '||c.title), ?) > 0`);
    args.push(w);
  }
  return (db.prepare(`SELECT c.id FROM contacts c ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`).all(...args) as { id: number }[]).map((r) => r.id);
}
