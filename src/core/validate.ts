// The rules for what a good value looks like, used in three places so they always agree:
// - typing: the screen asks before saving a value that breaks a rule, and the person decides;
// - the contact screen: fields saved anyway stay marked;
// - Check Data: every problem in the database, with a link to the contact.
// (The Access import reports the same problems in its own words when it brings the data in.)
import type { DB } from './db';
import type { Contact, ContactPatch } from './contacts';
import { parsePhone } from './phone';
import { STATE_CODES } from './signature';
import { closestCounty, repsForCounty } from './territories';
import { salesTerritoriesOn } from './settings';

export interface Problem {
  field: string;
  message: string;
  /** The group it is listed under on the Check Data screen */
  kind: string;
}

/** Check Data groups, in the order shown. */
export const KINDS = [
  'Email addresses', 'Phone numbers', 'ZIP codes', 'States', 'Same email on more than one contact',
  "Sales rep differs from the county's rep", 'No sales rep', 'No county', 'County not in the territory list',
] as const;

const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/;
/** Also US territories and military mail codes. */
const EXTRA_STATES = new Set(['PR', 'VI', 'GU', 'AS', 'MP', 'AA', 'AE', 'AP']);

export function emailProblem(email: string): string | null {
  const e = email.trim();
  if (!e) return null;
  if (/\s/.test(e)) return 'has a space in it';
  if (!EMAIL_OK.test(e)) return 'does not look like an email address (name@company.com)';
  return null;
}

/** 10 digits (any punctuation, an extension allowed), or an overseas number starting with + */
export function phoneProblem(phone: string): string | null {
  const p = phone.trim();
  if (!p) return null;
  if (/^\+/.test(p)) {
    const digits = p.replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 15 ? null : 'an overseas number needs its country code and 8 to 15 digits';
  }
  if (parsePhone(p).valid) return null;
  const n = p.replace(/\s*(x|ext\.?|extension|#)\s*\d+\s*$/i, '').replace(/\D/g, '').length;
  return n < 10 ? `has ${n} digits; a US number has 10` : n > 11 ? `has ${n} digits; a US number has 10 (an overseas number starts with +)` : 'is not a US phone number (an overseas number starts with +)';
}

export function zipProblem(zip: string): string | null {
  const z = zip.trim();
  if (!z) return null;
  if (/^\d{5}(-\d{4})?$/.test(z)) return null;
  const n = z.replace(/\D/g, '').length;
  return n && !/[^\d-]/.test(z) ? `has ${n} digits; a ZIP code has 5` : 'is not a ZIP code (5 digits, or ZIP+4)';
}

export function stateProblem(state: string): string | null {
  const s = state.trim().toUpperCase();
  if (!s) return null;
  return STATE_CODES.has(s) || EXTRA_STATES.has(s) ? null : 'is not a US state or Canadian province code';
}

export function extProblem(ext: string): string | null {
  const e = ext.trim().replace(/^(x|ext\.?)\s*/i, '');
  return !e || /^\d{1,6}$/.test(e) ? null : 'should be digits only';
}

const LABEL: Record<string, string> = {
  email: 'Email', cell_phone: 'Cell Phone', office_phone: 'Office Phone', other_phone: 'Other Phone',
  office_ext: 'Ext', zip: 'ZIP', state: 'State',
};

/** Problems in the values about to be saved (only the fields given). */
export function checkValues(values: ContactPatch): Problem[] {
  const out: Problem[] = [];
  const KIND: Record<string, (typeof KINDS)[number]> = {
    email: 'Email addresses', cell_phone: 'Phone numbers', office_phone: 'Phone numbers', other_phone: 'Phone numbers',
    office_ext: 'Phone numbers', zip: 'ZIP codes', state: 'States',
  };
  const add = (field: string, msg: string | null) => msg && out.push({ field, message: `${LABEL[field]} ${msg}.`, kind: KIND[field] });
  if (values.email !== undefined) add('email', emailProblem(values.email));
  for (const f of ['cell_phone', 'office_phone', 'other_phone'] as const) if (values[f] !== undefined) add(f, phoneProblem(values[f]!));
  if (values.office_ext !== undefined) add('office_ext', extProblem(values.office_ext));
  if (values.zip !== undefined) add('zip', zipProblem(values.zip));
  if (values.state !== undefined) add('state', stateProblem(values.state));
  return out;
}

/** What the checks need from the rest of the data (built once for Check Data, so it stays quick). */
export interface CheckContext {
  /** How many contacts have each email (lower case) */
  emailCount: (email: string) => number;
  repsFor: (state: string, county: string) => string[];
  /** States that have a sales rep territory */
  covered: Set<string>;
}

export function checkContext(db: DB): CheckContext {
  const counts = new Map<string, number>();
  for (const r of db.prepare("SELECT lower(trim(email)) AS e, COUNT(*) AS n FROM contacts WHERE trim(email) <> '' GROUP BY 1").all() as { e: string; n: number }[]) counts.set(r.e, r.n);
  const memo = new Map<string, string[]>();
  return {
    emailCount: (e) => counts.get(e.trim().toLowerCase()) ?? 0,
    repsFor: (state, county) => {
      const k = `${state}|${county}`.toUpperCase();
      if (!memo.has(k)) memo.set(k, repsForCounty(db, state, county));
      return memo.get(k)!;
    },
    // With sales reps and territories turned off, no state is covered: no county or rep checks
    covered: salesTerritoriesOn(db) ? new Set((db.prepare('SELECT DISTINCT upper(state) AS s FROM territories').all() as { s: string }[]).map((r) => r.s)) : new Set(),
  };
}

/** Everything wrong with one saved contact: its values, plus how it fits the rest of the data. */
export function contactProblems(db: DB, c: Contact, ctx: CheckContext = checkContext(db)): Problem[] {
  const out = checkValues(c);
  if (c.email.trim()) {
    const others = { n: ctx.emailCount(c.email) - 1 };
    if (others.n > 0) out.push({ field: 'email', message: `Email is also on ${others.n} other contact${others.n === 1 ? '' : 's'}.`, kind: 'Same email on more than one contact' });
  }
  // County and sales rep: only in states that have sales rep territories
  const covered = ctx.covered.has(c.state.toUpperCase());
  if (covered && c.county) {
    const reps = ctx.repsFor(c.state, c.county);
    if (reps.length === 0) {
      const guess = closestCounty(db, c.state, c.county);
      out.push({ field: 'county', message: `${c.county} County, ${c.state} is not in the Sales Rep by County list${guess ? ` (did you mean ${guess}?)` : ''}.`, kind: 'County not in the territory list' });
    }
    else if (reps.length === 1 && c.sales_rep && c.sales_rep !== reps[0]) out.push({ field: 'sales_rep', message: `Sales rep is ${c.sales_rep}, but ${c.county} County is ${reps[0]}'s.`, kind: "Sales rep differs from the county's rep" });
  }
  if (covered && !c.county) out.push({ field: 'county', message: 'County is empty (Check Address can find it).', kind: 'No county' });
  if (covered && !c.sales_rep) out.push({ field: 'sales_rep', message: 'Sales rep is empty.', kind: 'No sales rep' });
  return out;
}

export interface DataProblem extends Problem {
  contactId: number;
  name: string;
  company: string;
}

/** Check Data: every problem in the database, grouped by kind (groups with no problems are left out). */
export function checkData(db: DB, getContact: (id: number) => Contact): { kind: string; problems: DataProblem[] }[] {
  const ids = (db.prepare('SELECT id FROM contacts ORDER BY company COLLATE NOCASE, last_name COLLATE NOCASE, id').all() as { id: number }[]).map((r) => r.id);
  const groups = new Map<string, DataProblem[]>(KINDS.map((k) => [k, []]));
  const ctx = checkContext(db);
  for (const id of ids) {
    const c = getContact(id);
    for (const p of contactProblems(db, c, ctx)) {
      groups.get(p.kind)!.push({ ...p, contactId: c.id, name: c.name || `${c.first_name} ${c.last_name}`.trim(), company: c.company });
    }
  }
  return [...groups.entries()].filter(([, ps]) => ps.length).map(([kind, problems]) => ({ kind, problems }));
}
