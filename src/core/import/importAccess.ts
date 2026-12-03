// Imports the Contact Database export (made with tools/modExportAll.bas) into an empty or existing
// database, replacing all contacts, types and territories. Cleans the data on the way in and lists
// every change it could not make automatically.
import type { DB } from '../db';
import { setMeta } from '../db';
import type { ExportTables, Row } from './readExport';
import { parsePhone, normalizePhone } from '../phone';
import { getPhoneFormat } from '../settings';
import { isValidEmail, stripInvisible } from '../contacts';
import { addMissingFromData } from '../salespeople';

export const CONTACTS_TABLE = 'Customer Contact List';

export interface ImportReport {
  counts: Record<string, number>;
  /** Changes made automatically, with how many records each touched */
  cleaned: Record<string, number>;
  /** Records a person should look at */
  notes: string[];
}

const s = (v: string | undefined) => stripInvisible(v ?? '').replace(/\s+/g, ' ').trim();
const date = (v: string | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const flag = (v: string | undefined) => (/^(1|-1|true|yes)$/i.test(s(v)) ? 1 : 0);

/** ZIP codes starting with 0 (and the states that use them): 005 NY, 006-009 PR/VI/military, 010-027 MA/RI, 028-029 RI, 030-038 NH, 039-049 ME, 050-059 VT, 060-069 CT, 070-089 NJ. */
const ZERO_ZIP_STATES: Record<string, [string, string]> = {
  NY: ['00500', '00599'], PR: ['00600', '00999'], VI: ['00800', '00899'], AE: ['09000', '09999'],
  MA: ['01000', '02799'], RI: ['02800', '02999'], NH: ['03000', '03899'], ME: ['03900', '04999'],
  VT: ['05000', '05999'], CT: ['06000', '06999'], NJ: ['07000', '08999'],
};

/** True when the padded ZIP is in the 0-range of the contact's state (or the state is blank but the range fits one of them). */
function zeroZipState(state: string, padded: string): boolean {
  const inRange = ([lo, hi]: [string, string]) => padded >= lo && padded <= hi;
  if (state) return ZERO_ZIP_STATES[state] ? inRange(ZERO_ZIP_STATES[state]) : false;
  return false;
}

export function importAccessExport(db: DB, tables: ExportTables, sourceName: string): ImportReport {
  const report: ImportReport = { counts: {}, cleaned: {}, notes: [] };
  const bump = (k: string) => (report.cleaned[k] = (report.cleaned[k] ?? 0) + 1);
  const format = getPhoneFormat(db);

  db.transaction(() => {
    db.exec('DELETE FROM contact_types; DELETE FROM contacts; DELETE FROM types; DELETE FROM territories;');

    // ---- types (the Access names start with a tab character) ----
    const typeIds = new Set<number>();
    const insType = db.prepare('INSERT INTO types(id, name, sort) VALUES (?, ?, ?)');
    for (const r of tables['Type'] ?? []) {
      const id = Number(r['ID']);
      const name = s(r['TYPE']);
      if (!id || !name) continue;
      if (name !== r['TYPE']) bump('Type names with extra spaces or tabs trimmed');
      insType.run(id, name, id);
      typeIds.add(id);
    }
    report.counts.types = typeIds.size;

    // ---- territories ----
    const insTerr = db.prepare('INSERT INTO territories(id, zip, state, county, sales_rep) VALUES (?, ?, ?, ?, ?)');
    let terr = 0;
    for (const r of tables['Sales Rep by County'] ?? []) {
      const state = s(r['STATE']).toUpperCase();
      const county = s(r['COUNTY']);
      if (!state || !county) {
        report.notes.push(`Sales Rep by County row ${r['ID']} skipped: no state or county.`);
        continue;
      }
      const zip = s(r['ZIP']).replace(/\.0+$/, '');
      insTerr.run(Number(r['ID']) || null, zip ? zip.padStart(5, '0') : '', state, county, s(r['SALES_REP']).toUpperCase());
      terr++;
    }
    report.counts.territories = terr;

    // ---- contacts ----
    const insC = db.prepare(`INSERT INTO contacts(id, email_changed, last_changed, company, name, first_name, last_name, title, website, email,
        cell_phone, office_phone, office_ext, other_phone, street, city, state, zip, county, county_source, sales_rep,
        marketing_opt_out, opt_out_date, notes, created_at)
      VALUES (@id, @email_changed, @last_changed, @company, @name, @first_name, @last_name, @title, @website, @email, @cell_phone, @office_phone,
        @office_ext, @other_phone, @street, @city, @state, @zip, @county, @county_source, @sales_rep, @marketing_opt_out,
        @opt_out_date, @notes, @created_at)`);
    const insCT = db.prepare('INSERT OR IGNORE INTO contact_types(contact_id, type_id) VALUES (?, ?)');
    let n = 0;
    for (const r of tables[CONTACTS_TABLE] ?? []) {
      const id = Number(r['Customer ID']);
      const who = `#${id} ${s(r['Name']) || s(r['Company'])}`;
      const phone = (field: string, value: string) => {
        const raw = s(value);
        if (!raw) return '';
        const out = normalizePhone(raw, format);
        if (!parsePhone(raw, format).valid) report.notes.push(`${who}: ${field} "${raw}" is not a 10-digit number; kept as typed.`);
        else if (out !== raw) bump('Phone numbers put into the standard format');
        return out;
      };
      const office = parsePhone(s(r['Office Phone']), format);
      if (s(r['Office Phone']) && !office.valid) report.notes.push(`${who}: Office Phone "${s(r['Office Phone'])}" is not a 10-digit number; kept as typed.`);
      else if (s(r['Office Phone']) && office.number !== s(r['Office Phone'])) bump('Phone numbers put into the standard format');
      let ext = s(r['Office Phone Ext']).replace(/\.0+$/, '');
      if (office.ext && !ext) ext = office.ext;

      let zip = s(r['Zip Code']).replace(/\.0+$/, '');
      const state = /^-+$/.test(s(r['State'])) ? '' : s(r['State']).toUpperCase(); // "--" = no state (overseas)
      if (/^\d{3,4}$/.test(zip)) {
        // Access stored ZIPs as numbers, so 08837 became 8837. Only ZIPs in these states start with 0;
        // anywhere else a short ZIP is missing a digit (e.g. Lebanon, KY "4033" is 40033).
        const padded = zip.padStart(5, '0');
        if (zeroZipState(state, padded)) {
          zip = padded;
          bump('ZIPs given back their leading zero (Access stored them as numbers)');
        } else {
          report.notes.push(`${who}: ZIP ${zip}${state ? ` (${state})` : ''} is missing a digit; kept as typed.`);
        }
      } else if (zip && !/^\d{5}$/.test(zip)) report.notes.push(`${who}: ZIP "${zip}" is not 5 digits; kept as typed.`);

      const email = s(r['Email']).replace(/^mailto:/i, '').toLowerCase();
      if (email && !isValidEmail(email)) report.notes.push(`${who}: email "${s(r['Email'])}" does not look like an email address (left out of email exports).`);
      if (email !== s(r['Email'])) bump('Emails trimmed or lower-cased');

      const valid = date(r['Create/Valid Date']);
      insC.run({
        id,
        email_changed: valid,
        last_changed: valid,
        company: s(r['Company']),
        name: s(r['Name']),
        first_name: s(r['First Name']),
        last_name: s(r['Last Name']),
        title: s(r['Title']),
        website: s(r['Web Site']),
        email,
        cell_phone: phone('Cell Phone', r['Cell Phone']),
        office_phone: office.number,
        office_ext: ext,
        other_phone: phone('Other Phone', r['Other Phone']),
        street: s(r['Street Address']),
        city: s(r['City']),
        state,
        zip,
        county: s(r['County']),
        county_source: s(r['County']) ? 'access' : '',
        sales_rep: ['', '---'].includes(s(r['Sales Rep'])) ? '' : s(r['Sales Rep']).toUpperCase(),
        marketing_opt_out: flag(r['Marketing Opt Out']),
        opt_out_date: null,
        notes: s(r['Notes']),
        created_at: valid ?? new Date().toISOString().slice(0, 10),
      });
      for (const k of ['Type 1', 'Type 2', 'Type 3']) {
        const t = Number(s(r[k]));
        if (!t) continue;
        if (!typeIds.has(t)) report.notes.push(`${who}: ${k} ${t} is not in the Type list; dropped.`);
        else insCT.run(id, t);
      }
      n++;
    }
    report.counts.contacts = n;
    // Salespeople: keep the list (and the names typed in) and add any initials the data uses
    addMissingFromData(db);
    report.counts.salespeople = (db.prepare('SELECT COUNT(*) AS n FROM salespeople').get() as { n: number }).n;

    setMeta(db, 'imported_from', sourceName);
    setMeta(db, 'imported_at', new Date().toISOString());
  })();
  return report;
}

/** Plain-text import report (saved next to the data). */
export function reportText(report: ImportReport, source: string): string {
  return [
    `Contacts import report — ${new Date().toLocaleString()}`,
    `Source: ${source}`,
    '',
    'IMPORTED',
    ...Object.entries(report.counts).map(([k, v]) => `  ${k}: ${v}`),
    '',
    'CLEANED AUTOMATICALLY',
    ...(Object.keys(report.cleaned).length ? Object.entries(report.cleaned).map(([k, v]) => `  ${k}: ${v}`) : ['  (nothing)']),
    '',
    `TO CHECK (${report.notes.length})`,
    ...report.notes.map((n) => `  - ${n}`),
  ].join('\r\n');
}

export type { Row };
