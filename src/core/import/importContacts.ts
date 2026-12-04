// Import contacts from a spreadsheet (one sheet of a workbook, or a CSV), with the columns matched to
// fields by the person (or a saved preset). Every value goes through the shared cleaning rules.
//
// Duplicates: a row whose email is already on a contact is not saved. It is held (held_duplicates) until
// someone decides: keep the existing contact, use the imported values, keep both, or merge field by field.
// The rest of the import is saved straight away; held rows stay until each one is resolved.
import type { DB } from '../db';
import { setMeta } from '../db';
import { UserError } from '../errors';
import * as contacts from '../contacts';
import type { Contact, ContactPatch } from '../contacts';
import { getPhoneFormat, setSalesTerritories } from '../settings';
import {
  bump, cleanDate, cleanEmail, cleanFlag, cleanInitials, cleanOfficePhone, cleanPhone, cleanState, cleanText, cleanZip,
  emptyReport, splitList, splitName, type CleanReport,
} from '../clean';
import { CONTACT_FIELDS, type ContactField } from './columns';
import type { Sheet } from './readTable';
import { addToList, listByName } from '../lists';

/** Column index (as text, from JSON) → field */
export type ContactMapping = Record<string, ContactField | ''>;

export interface PreparedRow {
  /** Row number in the file (the header row is 1) */
  row: number;
  values: ContactPatch;
  types: string[];
  lists: string[];
  /** The date the file gives (Date Added), or null */
  date: string | null;
  /** What a person should look at in this row */
  problems: string[];
  /** Nothing to import (no name, company or email) */
  empty: boolean;
}

export interface ImportOptions {
  /** 'add' keeps the contacts already there; 'replace' deletes them all first */
  mode: 'add' | 'replace';
  /** Also put every imported contact in this list (an existing list id, or a new list's name) */
  listId?: number | null;
  newListName?: string;
  /** File name, shown in the report and on held duplicates */
  source: string;
}

export interface ImportReport extends CleanReport {
  source: string;
  rows: number;
  added: number;
  held: number;
  skipped: number;
  typesCreated: string[];
  listsCreated: string[];
  salespeopleAdded: string[];
}

/** Which phone box a label belongs in: Mobile/Cell → Cell Phone, Work/Main/Company → Office Phone, fax → not imported, the rest → Other Phone. */
export function phoneKind(label: string): 'cell_phone' | 'office_phone' | 'other_phone' | 'fax' {
  const l = label.toLowerCase();
  if (/fax/.test(l)) return 'fax';
  if (/mobile|cell|iphone|android/.test(l)) return 'cell_phone';
  if (/work|main|company|office|business/.test(l)) return 'office_phone';
  return 'other_phone';
}

const labelOf = (f: ContactField) => CONTACT_FIELDS.find((x) => x.field === f)?.label ?? f;

/** Checks a mapping makes sense before anything is read. */
export function checkMapping(mapping: ContactMapping): void {
  const used = Object.values(mapping).filter(Boolean) as ContactField[];
  if (!used.some((f) => ['email', 'name', 'first_name', 'last_name', 'company'].includes(f))) {
    throw new UserError('Match at least one of these columns: Email, Full Name, First Name, Last Name or Company.');
  }
  const once = used.filter((f) => !['types', 'lists', 'notes', 'phone_by_label', 'email_2'].includes(f));
  const twice = once.filter((f, i) => once.indexOf(f) !== i);
  if (twice.length) throw new UserError(`${labelOf(twice[0])} is matched to more than one column. Choose one.`);
}

/** Cleans one row of the file into contact values. */
export function prepareRow(db: DB, headers: string[], cells: string[], mapping: ContactMapping, rowNo: number, report: CleanReport = emptyReport()): PreparedRow {
  const format = getPhoneFormat(db);
  const get = (f: ContactField) => headers.map((_h, i) => (mapping[String(i)] === f ? cells[i] ?? '' : null)).filter((v): v is string => v !== null);
  // Google puts several values in one cell ("a ::: b"): a single-value field takes the first
  const one = (f: ContactField) => cleanText((get(f).find((v) => cleanText(v)) ?? '').split(/\s*:::\s*/)[0]);
  // Phones whose type is in a label column next to them (Google: "Phone 1 - Label" / "Phone 1 - Value")
  const labelled = headers.flatMap((h, i) => {
    if (mapping[String(i)] !== 'phone_by_label') return [];
    const labelAt = headers.findIndex((x) => x.toLowerCase() === h.replace(/value$/i, 'Label').toLowerCase());
    return [{ value: cleanText((cells[i] ?? '').split(/\s*:::\s*/)[0]), label: labelAt >= 0 ? cleanText(cells[labelAt] ?? '') : '' }];
  }).filter((p) => p.value);
  const local: CleanReport = emptyReport();
  const nameText = one('name');
  let first = one('first_name');
  let last = one('last_name');
  if (nameText && !first && !last) ({ first, last } = splitName(nameText));
  const who = `Row ${rowNo} (${nameText || `${first} ${last}`.trim() || one('company') || one('email') || 'no name'})`;
  const phones = { cell_phone: one('cell_phone'), office_phone: one('office_phone'), other_phone: one('other_phone') };
  for (const p of labelled) {
    const kind = phoneKind(p.label);
    if (kind === 'fax') continue;
    const slot = !phones[kind] ? kind : !phones.other_phone ? 'other_phone' : null;
    if (slot) phones[slot] = p.value;
    else local.notes.push(`${who}: a further phone number (${p.value}) was not imported.`);
  }

  const state = cleanState(one('state'));
  const office = cleanOfficePhone(phones.office_phone, one('office_ext'), format, local, who);
  const street = [one('street'), one('street2')].filter(Boolean).join(', ');
  const values: ContactPatch = {
    company: one('company'),
    name: nameText || [one('name_prefix'), first, one('middle_name'), last, one('name_suffix')].filter(Boolean).join(' '),
    first_name: first,
    last_name: last,
    title: one('title'),
    website: one('website').replace(/\/$/, ''),
    email: cleanEmail(one('email'), local, who),
    cell_phone: cleanPhone(phones.cell_phone, format, local, who, 'Cell Phone'),
    office_phone: office.number,
    office_ext: office.ext,
    other_phone: cleanPhone(phones.other_phone, format, local, who, 'Other Phone'),
    street,
    city: one('city'),
    state,
    zip: cleanZip(one('zip'), state, local, who),
    county: one('county').replace(/\s+county$/i, ''),
    sales_rep: cleanInitials(one('sales_rep')),
    marketing_opt_out: cleanFlag(one('marketing_opt_out')),
    notes: [...get('notes').map(cleanText), ...get('email_2').flatMap((v) => v.split(/\s*:::\s*/).map(cleanText).filter(Boolean).map((e) => `Email 2: ${e}`))].filter(Boolean).join('; '),
  };
  if (values.county) values.county_source = 'import';
  const types = [...new Set(get('types').flatMap(splitList))];
  const lists = [...new Set(get('lists').flatMap(splitList))];
  const rawDate = one('date');
  const date = cleanDate(rawDate);
  if (rawDate && !date) local.notes.push(`${who}: "${rawDate}" is not a date; today's date used.`);
  const empty = !values.name && !values.company && !values.email;

  for (const [k, v] of Object.entries(local.cleaned)) bump(report, k, v);
  report.notes.push(...local.notes);
  return { row: rowNo, values, types, lists, date, problems: local.notes.map((n) => n.replace(/^Row \d+ \([^)]*\): /, '')), empty };
}

export function prepareRows(db: DB, sheet: Sheet, mapping: ContactMapping, report: CleanReport = emptyReport()): PreparedRow[] {
  return sheet.rows.map((cells, i) => prepareRow(db, sheet.headers, cells, mapping, i + 2, report));
}

const findByEmail = (db: DB, email: string) =>
  email ? ((db.prepare('SELECT id FROM contacts WHERE lower(email) = ? ORDER BY id LIMIT 1').get(email.toLowerCase()) as { id: number } | undefined)?.id ?? null) : null;

export interface PreviewRow extends PreparedRow {
  /** The existing contact with the same email (held when imported), or the row earlier in the file */
  duplicateOf: string | null;
}

export interface Preview {
  rows: PreviewRow[];
  total: number;
  empty: number;
  duplicates: number;
  withProblems: number;
}

/** The first rows as they will be saved, and counts for the whole file. Changes nothing. */
export function previewImport(db: DB, sheet: Sheet, mapping: ContactMapping, mode: 'add' | 'replace' = 'add', limit = 20): Preview {
  checkMapping(mapping);
  const rows = prepareRows(db, sheet, mapping);
  const seen = new Map<string, number>();
  let duplicates = 0;
  const out: PreviewRow[] = rows.map((r) => {
    const e = (r.values.email ?? '').toLowerCase();
    let duplicateOf: string | null = null;
    if (e && !r.empty) {
      const existing = mode === 'add' ? findByEmail(db, e) : null;
      if (existing) duplicateOf = contacts.contactLabel(db, existing);
      else if (seen.has(e)) duplicateOf = `row ${seen.get(e)} of this file`;
      else seen.set(e, r.row);
      if (duplicateOf) duplicates++;
    }
    return { ...r, duplicateOf };
  });
  return {
    rows: out.slice(0, limit),
    total: rows.length,
    empty: rows.filter((r) => r.empty).length,
    duplicates,
    withProblems: rows.filter((r) => r.problems.length).length,
  };
}

/** Initials not on the salespeople list yet are added (Active), so the contacts can keep them. */
function ensureSalespeople(db: DB, initials: string[], report: ImportReport) {
  const ins = db.prepare('INSERT OR IGNORE INTO salespeople(initials, active) VALUES (?, 1)');
  const found = new Set(initials.filter(Boolean));
  for (const i of found) if (ins.run(i).changes) report.salespeopleAdded.push(i);
  // A file with sales reps in it turns sales reps and territories on (Settings can turn them off again)
  if (found.size) setSalesTerritories(db, true);
}

function typeIds(db: DB, names: string[], report: ImportReport): number[] {
  const ids: number[] = [];
  for (const name of names) {
    const row = db.prepare('SELECT id FROM types WHERE name = ? COLLATE NOCASE').get(name) as { id: number } | undefined;
    if (row) ids.push(row.id);
    else {
      const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM types').get() as { s: number }).s;
      ids.push(Number(db.prepare('INSERT INTO types(name, sort) VALUES (?, ?)').run(name, sort).lastInsertRowid));
      report.typesCreated.push(name);
    }
  }
  return ids;
}

function listIds(db: DB, names: string[], report: ImportReport): number[] {
  return names.map((n) => {
    const before = db.prepare('SELECT 1 FROM lists WHERE name = ? COLLATE NOCASE').get(n);
    const id = listByName(db, n);
    if (!before) report.listsCreated.push(n);
    return id;
  });
}

/** Saves a prepared row as a new contact (with its dates, types and lists). */
function addContact(db: DB, r: Pick<PreparedRow, 'values' | 'types' | 'lists' | 'date'>, extraLists: number[], report: ImportReport): Contact {
  const date = r.date ?? contacts.today();
  const c = contacts.createContact(db, { ...r.values, type_ids: typeIds(db, r.types, report), email_changed: r.values.email ? date : null });
  db.prepare('UPDATE contacts SET last_changed = ?, created_at = ? WHERE id = ?').run(date, date, c.id);
  for (const id of [...listIds(db, r.lists, report), ...extraLists]) addToList(db, id, [c.id]);
  return c;
}

/**
 * Imports the sheet: new contacts are saved, duplicates (same email as a contact already there, or as
 * an earlier row of the file) are held for a decision. Run inside one undo step by the API.
 */
export function importContacts(db: DB, sheet: Sheet, mapping: ContactMapping, options: ImportOptions): ImportReport {
  checkMapping(mapping);
  const report: ImportReport = { ...emptyReport(), source: options.source, rows: sheet.rows.length, added: 0, held: 0, skipped: 0, typesCreated: [], listsCreated: [], salespeopleAdded: [] };
  const rows = prepareRows(db, sheet, mapping, report);
  if (options.mode === 'replace') db.exec('DELETE FROM held_duplicates; DELETE FROM list_members; DELETE FROM contact_types; DELETE FROM contacts;');
  ensureSalespeople(db, rows.map((r) => r.values.sales_rep ?? ''), report);

  const extra: number[] = [];
  if (options.newListName?.trim()) extra.push(...listIds(db, [options.newListName.trim()], report));
  else if (options.listId) extra.push(options.listId);

  const hold = db.prepare('INSERT INTO held_duplicates(source, existing_id, data) VALUES (?, ?, ?)');
  for (const r of rows) {
    if (r.empty) {
      report.skipped++;
      continue;
    }
    const existing = findByEmail(db, r.values.email ?? '');
    if (existing) {
      // The list chosen for the whole import comes along, so it is applied whatever is decided.
      const lists = [...r.lists, ...extra.map((id) => (db.prepare('SELECT name FROM lists WHERE id = ?').get(id) as { name: string }).name)];
      hold.run(`${options.source}, row ${r.row}`, existing, JSON.stringify({ values: r.values, types: r.types, lists: [...new Set(lists)], date: r.date }));
      report.held++;
      continue;
    }
    addContact(db, r, extra, report);
    report.added++;
  }
  setMeta(db, 'imported_from', options.source);
  setMeta(db, 'imported_at', new Date().toISOString());
  return report;
}

// ---- held duplicates ----

interface HeldData { values: ContactPatch; types: string[]; lists: string[]; date: string | null }

export interface HeldRow {
  id: number;
  held_at: string;
  source: string;
  existing: Contact & { typeNames: string[] };
  imported: ContactPatch & { typeNames: string[]; lists: string[] };
  /** Fields whose values differ (and the imported one is not blank) */
  differs: string[];
}

/** Fields shown side by side when merging. */
export const MERGE_FIELDS = [
  'company', 'name', 'first_name', 'last_name', 'title', 'website', 'email', 'cell_phone', 'office_phone', 'office_ext', 'other_phone',
  'street', 'city', 'state', 'zip', 'county', 'sales_rep', 'notes',
] as const;

const typeNamesOf = (db: DB, ids: number[]) =>
  ids.map((id) => (db.prepare('SELECT name FROM types WHERE id = ?').get(id) as { name: string } | undefined)?.name).filter((n): n is string => !!n);

export function listHeld(db: DB): HeldRow[] {
  const rows = db.prepare('SELECT id, held_at, source, existing_id, data FROM held_duplicates ORDER BY id').all() as { id: number; held_at: string; source: string; existing_id: number; data: string }[];
  return rows.map((r) => {
    const data = JSON.parse(r.data) as HeldData;
    const existing = contacts.getContact(db, r.existing_id);
    const differs = MERGE_FIELDS.filter((f) => {
      const v = String(data.values[f] ?? '');
      return v !== '' && v !== String(existing[f] ?? '');
    });
    if (data.values.marketing_opt_out && !existing.marketing_opt_out) differs.push('marketing_opt_out' as never);
    return {
      id: r.id,
      held_at: r.held_at,
      source: r.source,
      existing: { ...existing, typeNames: typeNamesOf(db, existing.type_ids) },
      imported: { ...data.values, typeNames: data.types, lists: data.lists },
      differs,
    };
  });
}

export const countHeld = (db: DB) => (db.prepare('SELECT COUNT(*) AS n FROM held_duplicates').get() as { n: number }).n;

export type HeldAction = 'keep' | 'imported' | 'both' | 'fill' | 'merge';

/**
 * Settles one held duplicate:
 * - keep: the existing contact stays as it is;
 * - imported: the imported values replace the existing ones (blank imported values change nothing);
 * - both: the imported row is saved as a new contact;
 * - fill: only the existing contact's blank fields are filled from the imported row;
 * - merge: `patch` holds the values chosen field by field.
 * Types are combined, the contact is put in the row's lists, and an opt-out in the file is kept.
 */
export function resolveHeld(db: DB, id: number, action: HeldAction, patch: ContactPatch = {}): number {
  const row = db.prepare('SELECT existing_id, data FROM held_duplicates WHERE id = ?').get(id) as { existing_id: number; data: string } | undefined;
  if (!row) throw new UserError('That duplicate has already been dealt with.');
  const data = JSON.parse(row.data) as HeldData;
  const report: ImportReport = { ...emptyReport(), source: '', rows: 0, added: 0, held: 0, skipped: 0, typesCreated: [], listsCreated: [], salespeopleAdded: [] };
  ensureSalespeople(db, [data.values.sales_rep ?? ''], report);
  let target = row.existing_id;

  if (action === 'both') {
    target = addContact(db, data, [], report).id;
  } else {
    const existing = contacts.getContact(db, row.existing_id);
    const next: ContactPatch = {};
    if (action === 'imported') {
      for (const [k, v] of Object.entries(data.values)) if (v !== '' && v !== undefined && v !== null && k !== 'marketing_opt_out') (next as Record<string, unknown>)[k] = v;
    } else if (action === 'fill') {
      for (const f of MERGE_FIELDS) if (!existing[f] && data.values[f]) (next as Record<string, unknown>)[f] = data.values[f];
    } else if (action === 'merge') {
      for (const [k, v] of Object.entries(patch)) if ((MERGE_FIELDS as readonly string[]).includes(k)) (next as Record<string, unknown>)[k] = v;
    }
    if (next.county && next.county !== existing.county) next.county_source = 'import';
    if (data.values.marketing_opt_out && !existing.marketing_opt_out && action !== 'keep') next.marketing_opt_out = 1;
    if (action !== 'keep') {
      const ids = [...new Set([...existing.type_ids, ...typeIds(db, data.types, report)])];
      if (ids.length !== existing.type_ids.length) next.type_ids = ids;
    }
    if (Object.keys(next).length) contacts.updateContact(db, row.existing_id, next);
    for (const lid of listIds(db, data.lists, report)) addToList(db, lid, [row.existing_id]);
  }
  if (action === 'both') for (const lid of listIds(db, data.lists, report)) addToList(db, lid, [target]);
  db.prepare('DELETE FROM held_duplicates WHERE id = ?').run(id);
  return target;
}

/** "Apply to all remaining" for the simple choices. Returns how many were settled. */
export function resolveAllHeld(db: DB, action: Exclude<HeldAction, 'merge'>): number {
  const ids = (db.prepare('SELECT id FROM held_duplicates ORDER BY id').all() as { id: number }[]).map((r) => r.id);
  for (const id of ids) resolveHeld(db, id, action);
  return ids.length;
}

/** Plain-text import report (saved next to the data). */
export function reportText(r: ImportReport): string {
  return [
    `Contacts import report — ${new Date().toLocaleString()}`,
    `Source: ${r.source}`,
    '',
    'IMPORTED',
    `  rows in the file: ${r.rows}`,
    `  contacts added: ${r.added}`,
    `  duplicates held for a decision: ${r.held}`,
    `  empty rows skipped: ${r.skipped}`,
    ...(r.typesCreated.length ? [`  types created: ${r.typesCreated.join(', ')}`] : []),
    ...(r.listsCreated.length ? [`  lists created: ${r.listsCreated.join(', ')}`] : []),
    ...(r.salespeopleAdded.length ? [`  salespeople added: ${r.salespeopleAdded.join(', ')}`] : []),
    '',
    'CLEANED AUTOMATICALLY',
    ...(Object.keys(r.cleaned).length ? Object.entries(r.cleaned).map(([k, v]) => `  ${k}: ${v}`) : ['  (nothing)']),
    '',
    `TO CHECK (${r.notes.length})`,
    ...r.notes.map((n) => `  - ${n}`),
  ].join('\r\n');
}
