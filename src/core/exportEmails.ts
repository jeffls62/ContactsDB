// Email list for marketing blasts: contacts whose email changed (or, if chosen, anything changed) on or
// after a date. Never anyone who opted out.
import type { DB } from './db';
import { salesTerritoriesOn } from './settings';
import { isValidEmail } from './contacts';

export interface ExportFilter {
  /** Changed on or after this date (YYYY-MM-DD); empty = everyone. */
  since: string;
  /** Which date `since` applies to: when the email changed (default) or when anything changed. */
  dateField?: 'email' | 'any';
  salesRep?: string;
  state?: string;
  typeId?: number | null;
  /** Only members of these distribution lists (any of them). A contact opted out of a list is not sent mail from it. */
  listIds?: number[];
}

export interface ExportRow { email: string; first_name: string; last_name: string; company: string; title: string; city: string; state: string; sales_rep: string; email_changed: string; last_changed: string }

export interface ExportResult {
  rows: ExportRow[];
  /** Left out, with how many of each */
  optedOut: number;
  noEmail: number;
  badEmail: { name: string; email: string }[];
  duplicates: number;
}

export function emailList(db: DB, f: ExportFilter): ExportResult {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.since) {
    where.push(f.dateField === 'any' ? 'c.last_changed >= ?' : 'c.email_changed >= ?');
    args.push(f.since);
  }
  const reps = salesTerritoriesOn(db);
  if (reps && f.salesRep) {
    where.push('c.sales_rep = ?');
    args.push(f.salesRep);
  }
  if (f.state) {
    where.push('c.state = ?');
    args.push(f.state.toUpperCase());
  }
  if (f.typeId) {
    where.push('EXISTS (SELECT 1 FROM contact_types ct WHERE ct.contact_id = c.id AND ct.type_id = ?)');
    args.push(f.typeId);
  }
  const lists = (f.listIds ?? []).filter(Boolean);
  if (lists.length) {
    where.push(`EXISTS (SELECT 1 FROM list_members m WHERE m.contact_id = c.id AND m.list_id IN (${lists.map(() => '?').join(',')}))`);
    args.push(...lists);
  }
  const all = db
    .prepare(
      `SELECT c.id, c.email, c.first_name, c.last_name, c.name, c.company, c.title, c.city, c.state, c.sales_rep, COALESCE(c.email_changed, '') AS email_changed, COALESCE(c.last_changed, '') AS last_changed, c.marketing_opt_out
       FROM contacts c ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${f.dateField === 'any' ? 'c.last_changed' : 'c.email_changed'} DESC, c.id DESC`,
    )
    .all(...args) as (ExportRow & { id: number; name: string; marketing_opt_out: number })[];

  // Anyone who opted out is left out by address too, even if another record has the same email without the flag.
  const optedOutEmails = new Set(
    (db.prepare("SELECT lower(email) AS e FROM contacts WHERE marketing_opt_out = 1 AND email <> ''").all() as { e: string }[]).map((r) => r.e),
  );
  // With lists: sent from a list only when not opted out of it (also by address: someone else with the
  // same email opted out of that list counts too).
  const inList = (id: number, e: string) => {
    if (!lists.length) return true;
    const mine = db.prepare(`SELECT list_id FROM list_members WHERE contact_id = ? AND opted_out = 0 AND list_id IN (${lists.map(() => '?').join(',')})`).all(id, ...lists) as { list_id: number }[];
    return mine.some((m) => !listOptOuts.has(`${e}|${m.list_id}`));
  };
  const listOptOuts = new Set(
    lists.length
      ? (db.prepare(`SELECT lower(c.email) || '|' || m.list_id AS k FROM list_members m JOIN contacts c ON c.id = m.contact_id WHERE m.opted_out = 1 AND c.email <> ''`).all() as { k: string }[]).map((r) => r.k)
      : [],
  );
  const out: ExportResult = { rows: [], optedOut: 0, noEmail: 0, badEmail: [], duplicates: 0 };
  const seen = new Set<string>();
  for (const r of all) {
    const e = r.email.trim().toLowerCase();
    if (r.marketing_opt_out || optedOutEmails.has(e) || !inList(r.id, e)) out.optedOut++;
    else if (!e) out.noEmail++;
    else if (!isValidEmail(e)) out.badEmail.push({ name: r.name || r.company, email: r.email });
    else if (seen.has(e)) out.duplicates++;
    else {
      seen.add(e);
      const { id: _i, name: _n, marketing_opt_out: _o, ...row } = r;
      out.rows.push({ ...row, email: e });
    }
  }
  return out;
}

const csvCell = (v: string) => (/[",\r\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${(/^[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""')}"` : v);

/** CSV that opens in Excel and imports into Mailchimp/Constant Contact (Email first). */
export function emailListCsv(db: DB, f: ExportFilter): string {
  const { rows } = emailList(db, f);
  const reps = salesTerritoriesOn(db); // the Sales Rep column only when sales reps are in use
  const header = ['Email', 'First Name', 'Last Name', 'Company', 'Title', 'City', 'State', ...(reps ? ['Sales Rep'] : []), 'Email Changed', 'Last Changed'];
  const lines = rows.map((r) => [r.email, r.first_name, r.last_name, r.company, r.title, r.city, r.state, ...(reps ? [r.sales_rep] : []), r.email_changed, r.last_changed].map(csvCell).join(','));
  return '﻿' + [header.join(','), ...lines].join('\r\n') + '\r\n';
}
