// Made-up sample data: invented names, companies, phone numbers and addresses (the counties and ZIP
// codes are real places, so the territory lookup behaves as in real life). Offered on first start
// ("Try it with sample data"), and used by the tests, the browser checks, `npm run demo` and the user
// guide. It goes in through the same import as a real spreadsheet, so the cleaning rules are exercised
// too (ZIPs stored as numbers, phones in mixed formats, an email with capitals and a space, ...).
import type { DB } from './db';
import { setMeta } from './db';
import { setSalesTerritories } from './settings';
import { importContacts, resolveAllHeld, type ImportReport } from './import/importContacts';
import { importTerritories } from './import/importTerritories';
import { autoMatch, CONTACT_FIELDS, MULTI_FIELDS, TERRITORY_FIELDS } from './import/columns';
import type { Sheet } from './import/readTable';
import { addToList, createList, matchingContacts } from './lists';

export const SAMPLE_SOURCE = 'Sample data (made up)';

export const SAMPLE_TYPES = ['Compression Molding', 'Extrusion Blow Molding (Industrial)', 'Extrusion (Sheet)', 'Injection Molding', 'Recycling', 'Thermoforming', 'Other'];

/** ZIP, state, county, rep. 46069 appears twice: the ZIP crosses county lines (Hamilton and Boone). ZIPs come as numbers, as from Excel. */
export const SAMPLE_TERRITORIES: [string, string, string, string][] = [
  ['43228', 'OH', 'FRANKLIN', 'MNO'], ['43215', 'OH', 'FRANKLIN', 'MNO'], ['45414', 'OH', 'MONTGOMERY', 'RST'],
  ['45209', 'OH', 'HAMILTON', 'RST'], ['46802', 'IN', 'ALLEN', 'KLM'], ['46069', 'IN', 'HAMILTON', 'KLM'],
  ['46069', 'IN', 'BOONE', 'ABE'], ['46077', 'IN', 'BOONE', 'ABE'], ['41042', 'KY', 'BOONE', 'ABE'], ['40202', 'KY', 'JEFFERSON', 'ABE'],
];

interface C {
  company: string; first: string; last: string; name?: string; title?: string; web?: string; email: string;
  cell?: string; office?: string; ext?: string; street?: string; city?: string; state?: string; zip?: string;
  county?: string; rep?: string; types?: string; date: string; optOut?: boolean; notes?: string; lists?: string;
}
export const SAMPLE_CONTACTS: C[] = [
  { company: 'Brightline Plastics, Inc.', first: 'Dana', last: 'Whitfield', title: 'Purchasing Manager', web: 'www.brightline-example.com', email: 'dana.whitfield@brightline-example.com', cell: '9375550199', office: '937-555-0142', ext: '218', street: '4410 Example Parkway', city: 'Dayton', state: 'OH', zip: '45414', county: 'Montgomery', rep: 'RST', types: 'Injection Molding', date: '2025-07-08', lists: 'Newsletter' },
  { company: 'Brightline Plastics, Inc.', first: 'Ray', last: 'Okafor', title: 'Plant Manager', web: 'www.brightline-example.com', email: 'Ray.Okafor@Brightline-Example.com ', office: '937.555.0142', street: '4410 Example Parkway', city: 'Dayton', state: 'OH', zip: '45414', county: 'Montgomery', rep: 'RST', types: 'Injection Molding; Thermoforming', date: '2024-03-15', lists: 'Newsletter; Trade Show Invitations' },
  { company: 'Coldwater Extrusions', first: 'Priya', last: 'Raman', title: 'Quality Director', email: 'praman@coldwaterext-example.com', office: '(260) 555-0123', cell: '260 555 0188', street: '77 Industrial Blvd.', city: 'Fort Wayne', state: 'IN', zip: '46802', county: 'Allen', rep: 'KLM', types: 'Extrusion (Sheet)', date: '2025-11-02', lists: 'Newsletter' },
  { company: 'Northfork Molding LLC', first: 'Marcus', last: 'Ollander', name: 'Marcus T. Ollander, PE', title: 'Sr. Process Engineer', email: 'mollander@northfork-example.net', office: '859-555-0110', cell: '859-555-0177', street: '1200 Sample Rd', city: 'Florence', state: 'KY', zip: '41042', county: 'Boone', rep: 'ABE', types: 'Compression Molding', date: '2023-01-20', lists: 'Trade Show Invitations' },
  { company: 'Westfield Packaging', first: 'Ann', last: 'Lindqvist', email: 'alindqvist@westfield-pack-example.com', office: '317-555-0161', street: '15 Example Way', city: 'Westfield', state: 'IN', zip: '46069', county: 'Hamilton', rep: 'KLM', types: 'Extrusion Blow Molding (Industrial)', date: '2025-09-30', optOut: true, notes: 'Asked to be left off mailings', lists: 'Newsletter' },
  { company: 'Westfield Packaging', first: 'Ben', last: 'Carver', email: 'alindqvist@westfield-pack-example.com', office: '317-555-0162', street: '15 Example Way', city: 'Westfield', state: 'IN', zip: '46069', county: 'Hamilton', rep: 'KLM', date: '2025-10-01', notes: 'Shares the opted-out address' },
  { company: 'Riverbend Recycling', first: 'Tom', last: 'Becker', title: 'Owner', email: 'tbecker@riverbend-example.com', office: '5135550101', ext: '4', street: '900 Mill St', city: 'Cincinnati', state: 'OH', zip: '45209', county: 'Hamilton', rep: 'RST', types: 'Recycling', date: '2025-12-01', lists: 'Newsletter' },
  { company: 'Lakeshore Thermoforming', first: 'Gloria', last: 'Mendez', title: 'Buyer', email: 'gmendez@lakeshore-example', office: '502-555-01', street: '2 Example Plaza', city: 'Louisville', state: 'KY', zip: '40202', county: 'Jefferson', rep: 'ABE', types: 'Thermoforming', date: '2025-08-14' },
  { company: 'Hilltop Compounding', first: 'Sam', last: 'Ito', email: '', office: '614-555-0190', street: '300 Example Ave', city: 'Columbus', state: 'OH', zip: '43215', county: 'Franklin', rep: 'MNO', date: '2025-06-01' },
  { company: 'Bluegrass Example Molding', first: 'Lou', last: 'Tanner', email: 'ltanner@bluegrass-example.com', office: '270-555-0110', street: '5 Example Ln', city: 'Lebanon', state: 'KY', zip: '4033', county: 'Marion', date: '2019-04-04' },
  { company: 'Atlantic Example Co', first: 'Jo', last: 'Price', email: 'jprice@atlantic-example.com', office: '617-555-0100', city: 'Boston', state: 'MA', zip: '2134', rep: '---', date: '2019-05-05' },
];

export const SAMPLE_COUNTS = { contacts: SAMPLE_CONTACTS.length, types: SAMPLE_TYPES.length, territories: SAMPLE_TERRITORIES.length };

/** The sample contacts as a spreadsheet would give them (headers as a typical export names them). */
export function sampleContactSheet(): Sheet {
  const headers = ['Company', 'Name', 'First Name', 'Last Name', 'Job Title', 'Web Site', 'E-mail', 'Mobile', 'Phone', 'Ext', 'Address', 'City', 'State', 'Zip Code', 'County', 'Sales Rep', 'Type', 'Lists', 'Opt Out', 'Date Added', 'Notes'];
  const rows = SAMPLE_CONTACTS.map((c) => [
    c.company, c.name ?? `${c.first} ${c.last}`, c.first, c.last, c.title ?? '', c.web ?? '', c.email, c.cell ?? '', c.office ?? '', c.ext ?? '',
    c.street ?? '', c.city ?? '', c.state ?? '', c.zip ? String(Number(c.zip)) : '', c.county ?? '', c.rep ?? '', c.types ?? '', c.lists ?? '',
    c.optOut ? 'Yes' : '', `${c.date} 00:00:00`, c.notes ?? '',
  ]);
  return { name: 'Contacts', headers, rows };
}

export function sampleTerritorySheet(): Sheet {
  return { name: 'Territories', headers: ['ZIP', 'STATE', 'COUNTY', 'SALES_REP'], rows: SAMPLE_TERRITORIES.map(([z, s, c, r]) => [String(Number(z)), s, c, r]) };
}

/** Loads the sample data into an empty (or emptied) database. */
export function loadSampleData(db: DB): ImportReport {
  const addType = db.prepare('INSERT OR IGNORE INTO types(name, sort) VALUES (?, ?)');
  SAMPLE_TYPES.forEach((t, i) => addType.run(t, i + 1));
  const ts = sampleTerritorySheet();
  importTerritories(db, ts, Object.fromEntries(Object.entries(autoMatch(ts.headers, TERRITORY_FIELDS)).map(([k, v]) => [k, v])), 'replace', SAMPLE_SOURCE);
  const cs = sampleContactSheet();
  const mapping = Object.fromEntries(Object.entries(autoMatch(cs.headers, CONTACT_FIELDS, MULTI_FIELDS)));
  const report = importContacts(db, cs, mapping, { mode: 'replace', source: SAMPLE_SOURCE });
  // Ben Carver shares Ann Lindqvist's address on purpose (an opted-out address used by two people): keep both.
  resolveAllHeld(db, 'both');
  // A list filled by "Add all matching…", as someone would: everyone in Ohio.
  const ohio = createList(db, 'Ohio Customers', 'Everyone in Ohio');
  addToList(db, ohio, matchingContacts(db, { state: 'OH' }));
  setSalesTerritories(db, true); // the sample shows the sales rep side too (Settings can turn it off)
  setMeta(db, 'sample_data', '1');
  return report;
}
