// Contacts: list/search, edit, copy to a new contact at the same company, delete.
import type { DB } from './db';
import { UserError } from './errors';
import { normalizePhone, parsePhone } from './phone';
import { getPhoneFormat } from './settings';
import { repForCounty } from './territories';
import { checkRep } from './salespeople';

export interface Contact {
  id: number;
  email_changed: string | null;
  last_changed: string | null;
  company: string;
  name: string;
  first_name: string;
  last_name: string;
  title: string;
  website: string;
  email: string;
  cell_phone: string;
  office_phone: string;
  office_ext: string;
  other_phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  county: string;
  county_source: string;
  sales_rep: string;
  marketing_opt_out: number;
  opt_out_date: string | null;
  notes: string;
  created_at: string;
  type_ids: number[];
}

export type ContactPatch = Partial<Omit<Contact, 'id' | 'created_at' | 'type_ids' | 'last_changed'>> & { type_ids?: number[] };

export interface ContactRow {
  id: number;
  company: string;
  name: string;
  email: string;
  city: string;
  state: string;
  sales_rep: string;
  email_changed: string | null;
  last_changed: string | null;
  marketing_opt_out: number;
}

const TEXT_FIELDS = [
  'company', 'name', 'first_name', 'last_name', 'title', 'website', 'email', 'cell_phone', 'office_phone', 'office_ext',
  'other_phone', 'street', 'city', 'state', 'zip', 'county', 'county_source', 'sales_rep', 'notes',
] as const;
const ALL_FIELDS = new Set<string>([...TEXT_FIELDS, 'email_changed', 'marketing_opt_out', 'opt_out_date', 'type_ids']);

/** Fields copied by "Copy to New Contact": everything about the company and place, nothing about the person. */
export const COMPANY_FIELDS = ['company', 'website', 'street', 'city', 'state', 'zip', 'county', 'county_source', 'sales_rep'] as const;

export const FIELD_LABELS: Record<string, string> = {
  email_changed: 'Email Changed', company: 'Company', name: 'Name', first_name: 'First Name', last_name: 'Last Name', title: 'Title',
  website: 'Web Site', email: 'Email', cell_phone: 'Cell Phone', office_phone: 'Office Phone', office_ext: 'Ext',
  other_phone: 'Other Phone', street: 'Street Address', city: 'City', state: 'State', zip: 'ZIP', county: 'County',
  county_source: 'County source', sales_rep: 'Sales Rep', marketing_opt_out: 'Marketing Opt Out',
  opt_out_date: 'Opt-out date', notes: 'Notes', type_ids: 'Types',
};

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Zero-width spaces, text-direction marks and the like. */
export const stripInvisible = (s: string) => s.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g, '');

const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/;
export const isValidEmail = (e: string) => EMAIL_OK.test(e);

export function getContact(db: DB, id: number): Contact {
  const row = db.prepare('SELECT * FROM contacts WHERE id = ?').get(id) as Omit<Contact, 'type_ids'> | undefined;
  if (!row) throw new UserError('That contact no longer exists.');
  const type_ids = (db.prepare('SELECT type_id FROM contact_types WHERE contact_id = ? ORDER BY type_id').all(id) as { type_id: number }[]).map((r) => r.type_id);
  return { ...row, type_ids };
}

export function contactLabel(db: DB, id: number): string {
  const r = db.prepare('SELECT name, company FROM contacts WHERE id = ?').get(id) as { name: string; company: string } | undefined;
  if (!r) return 'contact';
  return r.name || r.company || 'contact';
}

/** Search: every word must appear in the company, name, email, city, state, ZIP, title or phone. */
export function listContacts(db: DB, search = ''): ContactRow[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `lower(company||' '||name||' '||email||' '||city||' '||state||' '||zip||' '||title||' '||sales_rep||' '||` +
    `replace(replace(replace(replace(cell_phone||' '||office_phone||' '||other_phone,'-',''),'.',''),'(',''),')',''))`;
  const where = words.map(() => `instr(${hay}, ?) > 0`).join(' AND ');
  const args = words.map((w) => (/^[\d().-]+$/.test(w) ? w.replace(/[^\d]/g, '') || w : w));
  return db
    .prepare(
      `SELECT id, company, name, email, city, state, sales_rep, email_changed, last_changed, marketing_opt_out FROM contacts
       ${where ? `WHERE ${where}` : ''} ORDER BY company COLLATE NOCASE, last_name COLLATE NOCASE, first_name COLLATE NOCASE, id`,
    )
    .all(...args) as ContactRow[];
}

/** Cleans what was typed: trims, formats phone numbers, lower-cases emails, upper-cases states. */
function clean(db: DB, patch: ContactPatch): ContactPatch {
  const out: ContactPatch = {};
  const format = getPhoneFormat(db);
  for (const [k, v] of Object.entries(patch)) {
    if (!ALL_FIELDS.has(k)) throw new Error(`Unknown contact field ${k}`);
    // Invisible characters picked up when copying from web pages or Outlook (they break emails and searches)
    (out as Record<string, unknown>)[k] = typeof v === 'string' ? stripInvisible(v).trim() : v;
  }
  if (out.email !== undefined) out.email = out.email.replace(/^mailto:/i, '').toLowerCase();
  if (out.state !== undefined) out.state = out.state.toUpperCase();
  if (out.cell_phone !== undefined) out.cell_phone = normalizePhone(out.cell_phone, format);
  if (out.other_phone !== undefined) out.other_phone = normalizePhone(out.other_phone, format);
  if (out.office_phone !== undefined) {
    const p = parsePhone(out.office_phone, format);
    out.office_phone = p.number;
    if (p.ext) out.office_ext = p.ext;
  }
  if (out.office_ext !== undefined) out.office_ext = out.office_ext.replace(/^(x|ext\.?)\s*/i, '');
  if (out.website !== undefined) out.website = out.website.replace(/\/$/, '');
  if (out.marketing_opt_out !== undefined) out.marketing_opt_out = out.marketing_opt_out ? 1 : 0;
  if (out.sales_rep !== undefined) out.sales_rep = checkRep(db, out.sales_rep);
  return out;
}

function writeTypes(db: DB, id: number, typeIds: number[]) {
  db.prepare('DELETE FROM contact_types WHERE contact_id = ?').run(id);
  const ins = db.prepare('INSERT OR IGNORE INTO contact_types(contact_id, type_id) VALUES (?, ?)');
  for (const t of typeIds) ins.run(id, t);
}

/**
 * Saves changes to a contact. Any change sets Last Changed to today; changing the email address also
 * sets Email Changed to today (the email export picks contacts by that date). Ticking Marketing Opt Out
 * records today as the opt-out date. Changing the county fills in the sales rep from the territory list.
 */
export function updateContact(db: DB, id: number, patch: ContactPatch): Contact {
  const before = getContact(db, id);
  const p = clean(db, patch);
  const { type_ids, ...fields } = p;
  const changed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) if ((before as unknown as Record<string, unknown>)[k] !== v) changed[k] = v;
  const typesChanged = type_ids !== undefined && [...type_ids].sort().join(',') !== before.type_ids.join(',');
  if (Object.keys(changed).length === 0 && !typesChanged) return before;

  if ('marketing_opt_out' in changed && !('opt_out_date' in changed)) changed.opt_out_date = changed.marketing_opt_out ? today() : null;
  if (('county' in changed || 'state' in changed) && !('sales_rep' in changed)) {
    const rep = repForCounty(db, String(changed.state ?? before.state), String(changed.county ?? before.county));
    if (rep) changed.sales_rep = rep;
  }
  if ('county' in changed && !('county_source' in changed)) changed.county_source = changed.county ? 'manual' : '';
  // Name kept in step with first/last while it still matches them
  if (('first_name' in changed || 'last_name' in changed) && !('name' in changed)) {
    const oldFull = `${before.first_name} ${before.last_name}`.trim();
    if (!before.name || before.name === oldFull) changed.name = `${changed.first_name ?? before.first_name} ${changed.last_name ?? before.last_name}`.trim();
  }
  // Only a new email address counts as an update for the email export.
  if ('email' in changed && !('email_changed' in changed)) changed.email_changed = today();
  changed.last_changed = today();

  const keys = Object.keys(changed);
  if (keys.length) db.prepare(`UPDATE contacts SET ${keys.map((k) => `"${k}" = @${k}`).join(', ')} WHERE id = @id`).run({ ...changed, id });
  if (typesChanged) writeTypes(db, id, type_ids!);
  return getContact(db, id);
}

/** A new contact, optionally filled in from a pasted signature or another contact. */
export function createContact(db: DB, values: ContactPatch = {}): Contact {
  const p = clean(db, values);
  const { type_ids, ...fields } = p;
  if (fields.name === undefined && (fields.first_name || fields.last_name)) fields.name = `${fields.first_name ?? ''} ${fields.last_name ?? ''}`.trim();
  if (fields.email_changed === undefined) fields.email_changed = fields.email ? today() : null;
  (fields as Record<string, unknown>).last_changed = today();
  if (fields.marketing_opt_out && fields.opt_out_date === undefined) fields.opt_out_date = today();
  if (fields.county && !fields.sales_rep) fields.sales_rep = repForCounty(db, fields.state ?? '', fields.county) ?? '';
  const keys = Object.keys(fields);
  const info = keys.length
    ? db.prepare(`INSERT INTO contacts(${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${keys.map((k) => `@${k}`).join(', ')})`).run(fields)
    : db.prepare('INSERT INTO contacts DEFAULT VALUES').run();
  const id = Number(info.lastInsertRowid);
  if (type_ids?.length) writeTypes(db, id, type_ids);
  return getContact(db, id);
}

/** "Copy to New Contact": same company, web site, address, county, sales rep and types; blank person fields. */
export function copyContact(db: DB, id: number): Contact {
  const src = getContact(db, id);
  const values: ContactPatch = { type_ids: src.type_ids };
  for (const f of COMPANY_FIELDS) (values as Record<string, unknown>)[f] = src[f];
  return createContact(db, values);
}

export function deleteContact(db: DB, id: number): void {
  getContact(db, id);
  db.prepare('DELETE FROM contacts WHERE id = ?').run(id);
}

/**
 * The address of another contact at the same company, used to fill in a pasted signature that has
 * no address. Matches on the email domain first (most reliable), then the company name.
 */
export function companyMatch(db: DB, company: string, email: string): Contact | null {
  const domain = (email.split('@')[1] ?? '').toLowerCase();
  const free = /^(gmail|yahoo|hotmail|outlook|aol|icloud|live|msn|comcast|att|sbcglobal|me)\./i.test(domain);
  const pick = (rows: { id: number }[]) => (rows.length ? getContact(db, rows[0].id) : null);
  const order = `ORDER BY (street <> '') DESC, email_changed DESC, id DESC LIMIT 1`;
  if (domain && !free) {
    const hit = pick(db.prepare(`SELECT id FROM contacts WHERE lower(email) LIKE ? ${order}`).all(`%@${domain}`) as { id: number }[]);
    if (hit) return hit;
  }
  const name = company.trim();
  if (name) {
    const norm = (s: string) => s.toLowerCase().replace(/[.,]/g, '').replace(/\b(inc|llc|corp|corporation|co|company|ltd)\b/g, '').replace(/\s+/g, ' ').trim();
    const target = norm(name);
    if (!target) return null;
    const rows = db.prepare(`SELECT id, company FROM contacts ${order.replace('LIMIT 1', '')}`).all() as { id: number; company: string }[];
    const hit = rows.find((r) => norm(r.company) === target);
    if (hit) return getContact(db, hit.id);
  }
  return null;
}

/** Re-formats every phone number in the database (after the format setting changes). */
export function reformatAllPhones(db: DB): number {
  const format = getPhoneFormat(db);
  const rows = db.prepare('SELECT id, cell_phone, office_phone, office_ext, other_phone FROM contacts').all() as Pick<Contact, 'id' | 'cell_phone' | 'office_phone' | 'office_ext' | 'other_phone'>[];
  const upd = db.prepare('UPDATE contacts SET cell_phone = ?, office_phone = ?, office_ext = ?, other_phone = ? WHERE id = ?');
  let n = 0;
  for (const r of rows) {
    const office = parsePhone(r.office_phone, format);
    const next = [normalizePhone(r.cell_phone, format), office.number, office.ext || r.office_ext, normalizePhone(r.other_phone, format)];
    if (next[0] !== r.cell_phone || next[1] !== r.office_phone || next[2] !== r.office_ext || next[3] !== r.other_phone) {
      upd.run(...next, r.id);
      n++;
    }
  }
  return n;
}

export function requireText(v: unknown, what: string): string {
  const s = String(v ?? '').trim();
  if (!s) throw new UserError(`${what} cannot be empty.`);
  return s;
}
