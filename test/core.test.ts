import { describe, expect, it } from 'vitest';
import { sampleDb } from './helpers';
import { createApi } from '../src/core/api';
import { today } from '../src/core/contacts';
import { emailList, emailListCsv } from '../src/core/exportEmails';
import { interpretCensus, censusUrl } from '../src/core/address';
import { SAMPLE_COUNTS, sampleContactSheet } from '../src/core/sample';
import { importContacts } from '../src/core/import/importContacts';
import { autoMatch, CONTACT_FIELDS, MULTI_FIELDS } from '../src/core/import/columns';

const find = (api: ReturnType<typeof createApi>, q: string) => api.listContacts(q)[0];

describe('import', () => {
  it('imports and cleans the sample spreadsheet', () => {
    const { db, report } = sampleDb();
    const api = createApi(db);
    expect(api.countContacts()).toBe(SAMPLE_COUNTS.contacts);
    expect(api.listTypes()).toHaveLength(SAMPLE_COUNTS.types);
    expect(api.countTerritories()).toBe(SAMPLE_COUNTS.territories);
    expect(api.listSalespeople()).toHaveLength(4);
    expect(report).toMatchObject({ rows: SAMPLE_COUNTS.contacts, added: SAMPLE_COUNTS.contacts - 1, held: 1 }); // Ben Carver shares Ann's email
    const ray = api.getContact(find(api, 'okafor').id);
    expect(ray.last_changed).toBe('2024-03-15');
    expect(ray).toMatchObject({ email: 'ray.okafor@brightline-example.com', office_phone: '937-555-0142', type_ids: [4, 6], county_source: 'import', email_changed: '2024-03-15' });
    expect(api.getContact(find(api, 'whitfield').id)).toMatchObject({ cell_phone: '937-555-0199', office_ext: '218' });
    expect(api.getContact(find(api, 'atlantic').id).zip).toBe('02134');
    expect(api.listTypes()[0].name).toBe('Compression Molding');
    expect(report.notes.join('\n')).toMatch(/502-555-01.*not a 10-digit/);
    expect(report.notes.join('\n')).toMatch(/gmendez@lakeshore-example.*does not look like/);
    // Short ZIPs: a leading zero only where ZIPs start with 0 (MA); elsewhere a digit is missing (KY)
    expect(report.cleaned['ZIPs given back their leading zero (stored as numbers in the file)']).toBe(1);
    expect(api.getContact(find(api, 'tanner').id).zip).toBe('4033');
    expect(report.notes.join('\n')).toMatch(/ZIP 4033 \(KY\) is missing a digit; kept as typed/);
    expect(report.notes.join('\n')).not.toMatch(/2134/);
  });
});

describe('editing', () => {
  it('any change sets Last Changed; only an email change sets Email Changed; undo restores both', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const id = find(api, 'okafor').id;
    const c = api.updateContact(id, { cell_phone: '(937) 555 0111 ext 9', title: 'Plant Director', company: 'Brightline Plastics, Inc', type_ids: [4] });
    expect(c.cell_phone).toBe('937-555-0111 x9');
    expect(c).toMatchObject({ email_changed: '2024-03-15', last_changed: today() });
    expect(api.updateContact(id, { email: 'r.okafor@brightline-example.com' })).toMatchObject({ email_changed: today(), last_changed: today() });
    api.undo();
    expect(api.getContact(id)).toMatchObject({ email: 'ray.okafor@brightline-example.com', email_changed: '2024-03-15', last_changed: today() });
    api.undo();
    expect(api.getContact(id)).toMatchObject({ cell_phone: '', email_changed: '2024-03-15', last_changed: '2024-03-15' });
    // Setting the date by hand keeps it
    expect(api.updateContact(id, { email_changed: '2020-01-01' }).email_changed).toBe('2020-01-01');
  });

  it('splits an extension typed into the office phone', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const c = api.updateContact(find(api, 'ito').id, { office_phone: '614.555.0190 x 33' });
    expect(c).toMatchObject({ office_phone: '614-555-0190', office_ext: '33' });
  });

  it('records the opt-out date', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const id = find(api, 'becker').id;
    expect(api.updateContact(id, { marketing_opt_out: 1 })).toMatchObject({ marketing_opt_out: 1, opt_out_date: today() });
    expect(api.updateContact(id, { marketing_opt_out: 0 })).toMatchObject({ marketing_opt_out: 0, opt_out_date: null });
  });

  it('fills the sales rep from the county', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const id = find(api, 'lindqvist').id;
    expect(api.updateContact(id, { county: 'Boone County' })).toMatchObject({ county: 'Boone County', sales_rep: 'ABE', county_source: 'manual' });
  });

  it('keeps the full name in step with first/last unless it was different', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    expect(api.updateContact(find(api, 'whitfield').id, { last_name: 'Whitfield-Cole' }).name).toBe('Dana Whitfield-Cole');
    expect(api.updateContact(find(api, 'ollander').id, { first_name: 'Mark' }).name).toBe('Marcus T. Ollander, PE');
  });
});

describe('copy to new contact', () => {
  it('copies the company, address, county, rep and types, not the person', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const src = api.getContact(find(api, 'whitfield').id);
    const c = api.copyContact(src.id);
    expect(c.id).not.toBe(src.id);
    expect(c).toMatchObject({
      company: src.company, website: src.website, street: src.street, city: src.city, state: src.state, zip: src.zip,
      county: src.county, sales_rep: src.sales_rep, type_ids: src.type_ids,
      name: '', first_name: '', last_name: '', title: '', email: '', cell_phone: '', office_phone: '', office_ext: '', notes: '', marketing_opt_out: 0,
      email_changed: null, // no email yet; set when one is typed
      last_changed: today(),
    });
    expect(api.undoState().undo).toBe('Copy Brightline Plastics, Inc. to a new contact');
    api.undo();
    expect(() => api.getContact(c.id)).toThrow();
  });
});

describe('signature → new contact', () => {
  it('finds the company address from another contact with the same email domain', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const sig = api.parseSignature('Lee Park\nMaintenance Lead\nlpark@brightline-example.com\nCell 937 555 0123');
    expect(sig).toMatchObject({ name: 'Lee Park', cell_phone: '937-555-0123', company: 'Brightline Example' });
    const m = api.companyMatch(sig.company, sig.email)!;
    expect(m).toMatchObject({ company: 'Brightline Plastics, Inc.', street: '4410 Example Parkway' });
    expect(api.companyMatch('Coldwater Extrusions', '')!.company).toBe('Coldwater Extrusions');
    expect(api.companyMatch('Nobody Ltd', 'x@gmail.com')).toBeNull();
  });
});

describe('email export', () => {
  it('lists contacts updated since a date, leaving out opt-outs, blanks, bad emails and duplicates', () => {
    const { db } = sampleDb();
    const r = emailList(db, { since: '2025-01-01' });
    const emails = r.rows.map((x) => x.email);
    expect(emails).toContain('dana.whitfield@brightline-example.com');
    expect(emails).toContain('praman@coldwaterext-example.com');
    expect(emails).not.toContain('ray.okafor@brightline-example.com'); // updated 2024
    expect(emails).not.toContain('alindqvist@westfield-pack-example.com'); // opted out (also on Ben's record)
    expect(r.optedOut).toBe(2);
    expect(r.noEmail).toBe(0); // a contact without an email has no Email Changed date
    expect(emailList(db, { since: '' }).noEmail).toBe(1);
    expect(r.badEmail.map((b) => b.email)).toEqual(['gmendez@lakeshore-example']);
    expect(emailList(db, { since: '', salesRep: 'KLM' }).rows.map((x) => x.email)).toEqual(['praman@coldwaterext-example.com']);
    expect(emailList(db, { since: '', typeId: 4 }).rows).toHaveLength(2);
    const csv = emailListCsv(db, { since: '2025-11-01' });
    expect(csv.split('\r\n')[0]).toBe('﻿Email,First Name,Last Name,Company,Title,City,State,Sales Rep,Email Changed,Last Changed');
    expect(csv).toContain('tbecker@riverbend-example.com,Tom,Becker,Riverbend Recycling,Owner,Cincinnati,OH,RST,2025-12-01,2025-12-01');
  });

  it('can pick contacts by Last Changed instead of Email Changed', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    api.updateContact(find(api, 'okafor').id, { title: 'Plant Director' }); // email unchanged (2024)
    expect(emailList(db, { since: today() }).rows).toHaveLength(0);
    expect(emailList(db, { since: today(), dateField: 'any' }).rows.map((r) => r.email)).toEqual(['ray.okafor@brightline-example.com']);
  });

  it('leaves out a contact as soon as they opt out', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    api.updateContact(find(api, 'raman').id, { marketing_opt_out: 1 });
    expect(emailList(db, { since: '' }).rows.map((x) => x.email)).not.toContain('praman@coldwaterext-example.com');
  });
});

describe('address check', () => {
  // Shape of a real Census geocoder reply (values made up)
  const reply = {
    result: {
      addressMatches: [
        {
          matchedAddress: '15 EXAMPLE WAY, WESTFIELD, IN, 46069',
          addressComponents: { city: 'WESTFIELD', state: 'IN', zip: '46069' },
          geographies: { Counties: [{ BASENAME: 'Boone', NAME: 'Boone County' }] },
        },
      ],
    },
  };
  const input = { street: '15 Example Way', city: '', state: '', zip: '46069' };

  it('builds the Census request', () => {
    expect(censusUrl(input)).toBe('https://geocoding.geo.census.gov/geocoder/geographies/address?street=15+Example+Way&benchmark=Public_AR_Current&vintage=Current_Current&layers=Counties&format=json&zip=46069');
  });

  it('uses the Census county (even when the ZIP crosses county lines) and finds the rep', () => {
    const { db } = sampleDb();
    expect(interpretCensus(db, input, reply)).toMatchObject({ source: 'census', city: 'Westfield', state: 'IN', county: 'Boone', salesRep: 'ABE', repNote: '' });
  });

  it('falls back to the ZIP table only when it gives one county', () => {
    const { db } = sampleDb();
    expect(interpretCensus(db, { ...input, zip: '46802' }, { result: { addressMatches: [] } })).toMatchObject({ source: 'zip', county: 'Allen', salesRep: 'KLM' });
    expect(interpretCensus(db, input, null, 'no internet connection?')).toMatchObject({ source: 'none', county: '' });
  });

  it('calls the service through the API', async () => {
    const { db } = sampleDb();
    const fake = (async () => new Response(JSON.stringify(reply), { status: 200 })) as unknown as typeof fetch;
    const api = createApi(db, fake);
    expect(await api.lookupAddress(input)).toMatchObject({ county: 'Boone', salesRep: 'ABE' });
    const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    expect(await createApi(db, down).lookupAddress({ ...input, zip: '46802' })).toMatchObject({ source: 'zip', county: 'Allen' });
  });
});

describe('salespeople', () => {
  it('builds the list from the data; "---" means no rep', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    expect(api.listSalespeople().map((s) => s.initials)).toEqual(['ABE', 'KLM', 'MNO', 'RST']);
    expect(api.getContact(find(api, 'atlantic').id).sales_rep).toBe('');
    expect(api.listSalespeople().find((s) => s.initials === 'KLM')).toMatchObject({ initials: 'KLM', active: 1, contacts: 3, counties: 2 });
  });

  it('only accepts initials on the list', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const id = find(api, 'becker').id;
    expect(() => api.updateContact(id, { sales_rep: 'MPT' })).toThrow(/not on the salespeople list/);
    expect(api.updateContact(id, { sales_rep: 'klm' }).sales_rep).toBe('KLM');
    expect(api.updateContact(id, { sales_rep: '' }).sales_rep).toBe('');
    expect(() => api.setCountyRep('OH', 'Hamilton', 'ZZZ')).toThrow(/not on the salespeople list/);
  });

  it('inactive people and new people', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    api.setSalespersonActive('RST', false);
    expect(api.listReps()).toEqual(['ABE', 'KLM', 'MNO']);
    expect(() => api.deleteSalesperson('RST')).toThrow(/Untick Active instead/);
    api.addSalesperson('jd');
    expect(api.listReps()).toEqual(['ABE', 'JD', 'KLM', 'MNO']);
    expect(() => api.addSalesperson('JD')).toThrow(/already on the list/);
    api.deleteSalesperson('JD');
    expect(api.setCountyRep('OH', 'Hamilton', 'ABE')).toBe(1);
    expect(api.getContact(find(api, 'becker').id).sales_rep).toBe('RST'); // contacts keep their rep
  });

  it('a new import keeps the Active ticks', () => {
    const { db } = sampleDb();
    createApi(db).setSalespersonActive('MNO', false);
    const sheet = sampleContactSheet();
    importContacts(db, sheet, autoMatch(sheet.headers, CONTACT_FIELDS, MULTI_FIELDS) as never, { mode: 'replace', source: 'again' });
    expect(createApi(db).listSalespeople().find((s) => s.initials === 'MNO')!.active).toBe(0);
  });
});

describe('settings', () => {
  it('changing the phone format reformats every number (one undo step)', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const n = api.setPhoneFormat('parens');
    expect(n).toBeGreaterThan(5);
    expect(api.getContact(find(api, 'whitfield').id)).toMatchObject({ office_phone: '(937) 555-0142', cell_phone: '(937) 555-0199' });
    expect(api.createContact({ cell_phone: '9375550000' }).cell_phone).toBe('(937) 555-0000');
    api.undo();
    api.undo();
    expect(api.settings().phone_format).toBe('dashes');
    expect(api.getContact(find(api, 'whitfield').id).office_phone).toBe('937-555-0142');
  });
});
