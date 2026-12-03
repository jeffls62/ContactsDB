// Email list for marketing blasts: contacts whose email changed (or, if chosen, anything changed) on or
// after a date. Never anyone who opted out.
import type { DB } from './db';
import { isValidEmail } from './contacts';

export interface ExportFilter {
  /** Changed on or after this date (YYYY-MM-DD); empty = everyone. */
  since: string;
  /** Which date `since` applies to: when the email changed (default) or when anything changed. */
  dateField?: 'email' | 'any';
  salesRep?: string;
  state?: string;
  typeId?: number | null;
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
  if (f.salesRep) {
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
  const all = db
    .prepare(
      `SELECT c.email, c.first_name, c.last_name, c.name, c.company, c.title, c.city, c.state, c.sales_rep, COALESCE(c.email_changed, '') AS email_changed, COALESCE(c.last_changed, '') AS last_changed, c.marketing_opt_out
       FROM contacts c ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${f.dateField === 'any' ? 'c.last_changed' : 'c.email_changed'} DESC, c.id DESC`,
    )
    .all(...args) as (ExportRow & { name: string; marketing_opt_out: number })[];

  // Anyone who opted out is left out by address too, even if another record has the same email without the flag.
  const optedOutEmails = new Set(
    (db.prepare("SELECT lower(email) AS e FROM contacts WHERE marketing_opt_out = 1 AND email <> ''").all() as { e: string }[]).map((r) => r.e),
  );
  const out: ExportResult = { rows: [], optedOut: 0, noEmail: 0, badEmail: [], duplicates: 0 };
  const seen = new Set<string>();
  for (const r of all) {
    const e = r.email.trim().toLowerCase();
    if (r.marketing_opt_out || optedOutEmails.has(e)) out.optedOut++;
    else if (!e) out.noEmail++;
    else if (!isValidEmail(e)) out.badEmail.push({ name: r.name || r.company, email: r.email });
    else if (seen.has(e)) out.duplicates++;
    else {
      seen.add(e);
      const { name: _n, marketing_opt_out: _o, ...row } = r;
      out.rows.push({ ...row, email: e });
    }
  }
  return out;
}

const csvCell = (v: string) => (/[",\r\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${(/^[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""')}"` : v);

/** CSV that opens in Excel and imports into Mailchimp/Constant Contact (Email first). */
export function emailListCsv(db: DB, f: ExportFilter): string {
  const { rows } = emailList(db, f);
  const header = ['Email', 'First Name', 'Last Name', 'Company', 'Title', 'City', 'State', 'Sales Rep', 'Email Changed', 'Last Changed'];
  const lines = rows.map((r) => [r.email, r.first_name, r.last_name, r.company, r.title, r.city, r.state, r.sales_rep, r.email_changed, r.last_changed].map(csvCell).join(','));
  return '﻿' + [header.join(','), ...lines].join('\r\n') + '\r\n';
}
