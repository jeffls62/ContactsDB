// The cleaning rules every import uses (Excel/CSV contacts, territories, sample data): text, emails,
// phones, ZIP codes, states, yes/no values, dates and names. Each rule says what it changed so the
// import report can list it, and what it could not fix so a person can look at it.
import { normalizePhone, parsePhone, type PhoneFormat } from './phone';
import { isValidEmail, stripInvisible } from './contacts';

export interface CleanReport {
  /** Changes made automatically, with how many values each touched */
  cleaned: Record<string, number>;
  /** Values a person should look at */
  notes: string[];
}

export const emptyReport = (): CleanReport => ({ cleaned: {}, notes: [] });

/** Trims, removes invisible characters and squeezes runs of spaces/tabs/line breaks into one space. */
export const cleanText = (v: unknown): string => stripInvisible(v == null ? '' : String(v)).replace(/\s+/g, ' ').trim();

/** Numbers that came through Excel as "12.0". */
const dropDecimal = (s: string) => s.replace(/\.0+$/, '');

/** ZIP codes starting with 0 (and the states that use them): 005 NY, 006-009 PR/VI/military, 010-027 MA, 028-029 RI, 030-038 NH, 039-049 ME, 050-059 VT, 060-069 CT, 070-089 NJ. */
const ZERO_ZIP_STATES: Record<string, [string, string]> = {
  NY: ['00500', '00599'], PR: ['00600', '00999'], VI: ['00800', '00899'], AE: ['09000', '09999'],
  MA: ['01000', '02799'], RI: ['02800', '02999'], NH: ['03000', '03899'], ME: ['03900', '04999'],
  VT: ['05000', '05999'], CT: ['06000', '06999'], NJ: ['07000', '08999'],
};

/** "--" or "---" means no state (overseas). */
export function cleanState(v: unknown): string {
  const s = cleanText(v);
  return /^-+$/.test(s) ? '' : s.toUpperCase();
}

/**
 * A ZIP code as text. Spreadsheets often store ZIPs as numbers, so 08837 arrives as 8837: the zero is
 * put back only when the padded ZIP belongs to the contact's state (only a few states have ZIPs
 * starting with 0); anywhere else a short ZIP is missing a digit and is kept as typed for a person to check.
 */
export function cleanZip(v: unknown, state: string, r: CleanReport, who: string): string {
  let zip = dropDecimal(cleanText(v));
  if (/^\d{5}-?\d{4}$/.test(zip)) zip = `${zip.slice(0, 5)}-${zip.slice(-4)}`;
  if (/^\d{3,4}$/.test(zip)) {
    const padded = zip.padStart(5, '0');
    const range = ZERO_ZIP_STATES[state];
    if (range && padded >= range[0] && padded <= range[1]) {
      bump(r, 'ZIPs given back their leading zero (stored as numbers in the file)');
      return padded;
    }
    r.notes.push(`${who}: ZIP ${zip}${state ? ` (${state})` : ''} is missing a digit; kept as typed.`);
    return zip;
  }
  if (zip && !/^\d{5}(-\d{4})?$/.test(zip) && !/^[A-Z]\d[A-Z] ?\d[A-Z]\d$/i.test(zip)) r.notes.push(`${who}: ZIP "${zip}" is not 5 digits; kept as typed.`);
  return zip;
}

/** Lower-cased, "mailto:" removed. Invalid addresses are kept and noted (they are left out of email exports). */
export function cleanEmail(v: unknown, r: CleanReport, who: string): string {
  const raw = cleanText(v);
  const email = raw.replace(/^mailto:/i, '').replace(/\s/g, '').toLowerCase();
  if (email !== raw) bump(r, 'Emails trimmed or lower-cased');
  if (email && !isValidEmail(email)) r.notes.push(`${who}: email "${raw}" does not look like an email address (left out of email exports).`);
  return email;
}

/** A phone in the chosen format; with `withExt`, an extension is returned separately (office phone). */
export function cleanPhone(v: unknown, format: PhoneFormat, r: CleanReport, who: string, field: string): string {
  const raw = dropDecimal(cleanText(v));
  if (!raw) return '';
  const out = normalizePhone(raw, format);
  if (!parsePhone(raw, format).valid) r.notes.push(`${who}: ${field} "${raw}" is not a 10-digit number; kept as typed.`);
  else if (out !== raw) bump(r, 'Phone numbers put into the standard format');
  return out;
}

export function cleanOfficePhone(v: unknown, extIn: unknown, format: PhoneFormat, r: CleanReport, who: string): { number: string; ext: string } {
  const raw = dropDecimal(cleanText(v));
  let ext = dropDecimal(cleanText(extIn)).replace(/^(x|ext\.?)\s*/i, '');
  if (!raw) return { number: '', ext };
  const p = parsePhone(raw, format);
  if (!p.valid) r.notes.push(`${who}: Office Phone "${raw}" is not a 10-digit number; kept as typed.`);
  else if (p.number !== raw) bump(r, 'Phone numbers put into the standard format');
  if (p.ext && !ext) ext = p.ext;
  return { number: p.number, ext };
}

/** Yes/no in any common spelling: yes, y, x, true, 1, -1 (Access) count as yes. */
export const cleanFlag = (v: unknown): number => (/^(1|-1|true|yes|y|x|✓|✔)$/i.test(cleanText(v)) ? 1 : 0);

/** A date as YYYY-MM-DD, from 2025-07-08, 2025-07-08 00:00:00, 7/8/2025, 7/8/25 or a spreadsheet date. Null if not a date. */
export function cleanDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = cleanText(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  }
  return null;
}

/** "Dana Whitfield" → Dana / Whitfield; "Whitfield, Dana" → Dana / Whitfield; "Marcus T. Ollander, PE" → Marcus / Ollander. */
export function splitName(full: string): { first: string; last: string } {
  let s = cleanText(full).replace(/^(mr|mrs|ms|miss|dr|prof)\.?\s+/i, '');
  const comma = /^([^,]+),\s*(.+)$/.exec(s);
  if (comma && !/^(jr|sr|ii|iii|iv|phd|pe|md|cpa|esq|mba)\.?$/i.test(comma[2].trim().split(/\s+/)[0])) s = `${comma[2]} ${comma[1]}`;
  s = s.replace(/,?\s+(jr|sr|ii|iii|iv|phd|ph\.d\.|pe|p\.e\.|md|cpa|esq|mba)\.?$/i, '').replace(/,$/, '');
  const words = s.split(' ').filter(Boolean);
  if (words.length === 0) return { first: '', last: '' };
  if (words.length === 1) return { first: words[0], last: '' };
  return { first: words[0], last: words[words.length - 1] };
}

/** Initials of a salesperson; "---" or blank means none. */
export const cleanInitials = (v: unknown): string => {
  const s = cleanText(v).toUpperCase();
  return /^-*$/.test(s) ? '' : s;
};

/** Splits a cell holding several values ("Injection Molding; Thermoforming", or Google's "A ::: B"). */
export const splitList = (v: unknown): string[] =>
  cleanText(v)
    .split(/\s*(?:[;|\n]|:::)\s*/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('* ')); // Google's own labels ("* myContacts") are not lists

export function bump(r: CleanReport, what: string, n = 1) {
  r.cleaned[what] = (r.cleaned[what] ?? 0) + n;
}
