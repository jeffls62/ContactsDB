// Made-up sample data shaped like the Access export (invented names, companies, numbers and
// addresses; the counties and ZIP codes are real places so the territory lookup behaves as in real
// life). Used by the unit tests, the browser checks and `npm run demo`. Never use real data in tests.
import fs from 'node:fs';
import path from 'node:path';

const TYPES = ['Compression Molding', 'Extrusion Blow Molding (Industrial)', 'Extrusion (Sheet)', 'Injection Molding', 'Recycling', 'Thermoforming', 'Other'];
// ZIP, state, county, rep. 46069 appears twice: the ZIP crosses county lines (Hamilton and Boone).
const TERRITORIES: [string, string, string, string][] = [
  ['43228', 'OH', 'FRANKLIN', 'MNO'], ['43215', 'OH', 'FRANKLIN', 'MNO'], ['45414', 'OH', 'MONTGOMERY', 'RST'],
  ['45209', 'OH', 'HAMILTON', 'RST'], ['46802', 'IN', 'ALLEN', 'KLM'], ['46069', 'IN', 'HAMILTON', 'KLM'],
  ['46069', 'IN', 'BOONE', 'ABE'], ['46077', 'IN', 'BOONE', 'ABE'], ['41042', 'KY', 'BOONE', 'ABE'], ['40202', 'KY', 'JEFFERSON', 'ABE'],
];

interface C {
  company: string; first: string; last: string; name?: string; title?: string; web?: string; email: string;
  cell?: string; office?: string; ext?: string; street?: string; city?: string; state?: string; zip?: string;
  county?: string; rep?: string; t1?: number; t2?: number; date: string; optOut?: boolean; notes?: string;
}
const CONTACTS: C[] = [
  { company: 'Brightline Plastics, Inc.', first: 'Dana', last: 'Whitfield', title: 'Purchasing Manager', web: 'www.brightline-example.com', email: 'dana.whitfield@brightline-example.com', cell: '9375550199', office: '937-555-0142', ext: '218', street: '4410 Example Parkway', city: 'Dayton', state: 'OH', zip: '45414', county: 'Montgomery', rep: 'RST', t1: 4, date: '2025-07-08' },
  { company: 'Brightline Plastics, Inc.', first: 'Ray', last: 'Okafor', title: 'Plant Manager', web: 'www.brightline-example.com', email: 'Ray.Okafor@Brightline-Example.com ', office: '937.555.0142', street: '4410 Example Parkway', city: 'Dayton', state: 'OH', zip: '45414', county: 'Montgomery', rep: 'RST', t1: 4, t2: 6, date: '2024-03-15' },
  { company: 'Coldwater Extrusions', first: 'Priya', last: 'Raman', title: 'Quality Director', email: 'praman@coldwaterext-example.com', office: '(260) 555-0123', cell: '260 555 0188', street: '77 Industrial Blvd.', city: 'Fort Wayne', state: 'IN', zip: '46802', county: 'Allen', rep: 'KLM', t1: 3, date: '2025-11-02' },
  { company: 'Northfork Molding LLC', first: 'Marcus', last: 'Ollander', name: 'Marcus T. Ollander, PE', title: 'Sr. Process Engineer', email: 'mollander@northfork-example.net', office: '859-555-0110', cell: '859-555-0177', street: '1200 Sample Rd', city: 'Florence', state: 'KY', zip: '41042', county: 'Boone', rep: 'ABE', t1: 1, date: '2023-01-20' },
  { company: 'Westfield Packaging', first: 'Ann', last: 'Lindqvist', email: 'alindqvist@westfield-pack-example.com', office: '317-555-0161', street: '15 Example Way', city: 'Westfield', state: 'IN', zip: '46069', county: 'Hamilton', rep: 'KLM', t1: 2, date: '2025-09-30', optOut: true, notes: 'Asked to be left off mailings' },
  { company: 'Westfield Packaging', first: 'Ben', last: 'Carver', email: 'alindqvist@westfield-pack-example.com', office: '317-555-0162', street: '15 Example Way', city: 'Westfield', state: 'IN', zip: '46069', county: 'Hamilton', rep: 'KLM', date: '2025-10-01', notes: 'Shares the opted-out address' },
  { company: 'Riverbend Recycling', first: 'Tom', last: 'Becker', title: 'Owner', email: 'tbecker@riverbend-example.com', office: '5135550101', ext: '4', street: '900 Mill St', city: 'Cincinnati', state: 'OH', zip: '45209', county: 'Hamilton', rep: 'RST', t1: 5, date: '2025-12-01' },
  { company: 'Lakeshore Thermoforming', first: 'Gloria', last: 'Mendez', title: 'Buyer', email: 'gmendez@lakeshore-example', office: '502-555-01', street: '2 Example Plaza', city: 'Louisville', state: 'KY', zip: '40202', county: 'Jefferson', rep: 'ABE', t1: 6, date: '2025-08-14' },
  { company: 'Hilltop Compounding', first: 'Sam', last: 'Ito', email: '', office: '614-555-0190', street: '300 Example Ave', city: 'Columbus', state: 'OH', zip: '43215', county: 'Franklin', rep: 'MNO', date: '2025-06-01' },
  { company: 'Bluegrass Example Molding', first: 'Lou', last: 'Tanner', email: 'ltanner@bluegrass-example.com', office: '270-555-0110', street: '5 Example Ln', city: 'Lebanon', state: 'KY', zip: '4033', county: 'Marion', date: '2019-04-04' },
  { company: 'Atlantic Example Co', first: 'Jo', last: 'Price', email: 'jprice@atlantic-example.com', office: '617-555-0100', city: 'Boston', state: 'MA', zip: '2134', rep: '---', date: '2019-05-05' },
];

const csv = (header: string[], rows: (string | number)[][]) =>
  '﻿' + [header.map((h) => `"${h}"`).join(','), ...rows.map((r) => r.map((v) => (typeof v === 'number' ? String(v) : v === '' ? '' : `"${String(v).replace(/"/g, '""')}"`)).join(','))].join('\r\n') + '\r\n';

/** Writes a made-up Contact Database export folder and returns its path. */
export function writeFixtureExport(dir: string): string {
  const root = path.join(dir, 'Sample Contact Database_export');
  const data = path.join(root, 'data');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'Type.csv'), csv(['ID', 'TYPE', 'Field1'], TYPES.map((t, i) => [i + 1, i < TYPES.length - 1 ? `\t${t}` : t, ''])));
  fs.writeFileSync(
    path.join(data, 'Sales Rep by County.csv'),
    csv(['ID', 'ZIP', 'STATE', 'COUNTY', 'SALES_REP', 'Field5', 'Field6'], TERRITORIES.map(([z, s, c, r], i) => [i + 1, Number(z), s, c, r, '', ''])),
  );
  fs.writeFileSync(
    path.join(data, 'Customer Contact List.csv'),
    csv(
      ['Customer ID', 'Create/Valid Date', 'Company', 'Name', 'Last Name', 'First Name', 'Sales Rep', 'Title', 'Web Site', 'Email', 'Cell Phone', 'Office Phone', 'Office Phone Ext', 'Other Phone', 'Street Address', 'City', 'State', 'Zip Code', 'County', 'Type 1', 'Type 2', 'Type 3', 'Marketing Opt Out', 'Notes'],
      CONTACTS.map((c, i) => [
        i + 2, `${c.date} 00:00:00`, c.company, c.name ?? `${c.first} ${c.last}`, c.last, c.first, c.rep ?? '', c.title ?? '', c.web ?? '', c.email,
        c.cell ?? '', c.office ?? '', c.ext ? Number(c.ext) : '', '', c.street ?? '', c.city ?? '', c.state ?? '', c.zip ? Number(c.zip) : '', c.county ?? '',
        c.t1 ?? '', c.t2 ?? '', '', c.optOut ? 1 : 0, c.notes ?? '',
      ]),
    ),
  );
  fs.writeFileSync(path.join(root, 'summary.txt'), 'EXPORT SUMMARY\r\nDatabase: Sample Contact Database.accdb (made-up data)\r\n');
  return root;
}

export const FIXTURE_COUNTS = { contacts: CONTACTS.length, types: TYPES.length, territories: TERRITORIES.length };
