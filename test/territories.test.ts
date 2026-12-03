import { describe, expect, it } from 'vitest';
import { sampleDb } from './helpers';
import { createApi } from '../src/core/api';
import { openDatabase as openDb } from '../src/core/db';
import { emailListCsv } from '../src/core/exportEmails';
import { contactTable } from '../src/core/exportAll';
import { sampleTerritorySheet } from '../src/core/sample';
import { autoMatch, TERRITORY_FIELDS } from '../src/core/import/columns';
import { repLabel } from '../src/core/salespeople';

describe('sales reps and territories are optional', () => {
  it('a new, empty database starts with them off; the sample data turns them on', () => {
    expect(createApi(openDb(':memory:')).settings().sales_territories).toBe(false);
    expect(createApi(sampleDb().db).settings().sales_territories).toBe(true);
  });

  it('turned off: no rep checks, no Sales Rep columns; nothing deleted; undoable', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const repKinds = (g: { kind: string }[]) => g.map((x) => x.kind).filter((k) => /rep|county|territory/i.test(k));
    expect(repKinds(api.checkData()).length).toBeGreaterThan(0);
    api.setSalesTerritories(false);
    expect(repKinds(api.checkData())).toEqual([]);
    expect(emailListCsv(db, { since: '' }).split('\r\n')[0]).not.toContain('Sales Rep');
    expect(contactTable(db).headers).not.toContain('Sales Rep');
    expect(api.countTerritories()).toBeGreaterThan(0);
    expect(api.listSalespeople().length).toBeGreaterThan(0);
    api.undo();
    expect(api.settings().sales_territories).toBe(true);
    expect(contactTable(db).headers).toContain('Sales Rep');
  });

  it('importing a territory table turns them on', async () => {
    const api = createApi(openDb(':memory:'));
    const ts = sampleTerritorySheet();
    await api.importTerritories(ts, autoMatch(ts.headers, TERRITORY_FIELDS), 'replace', 'test');
    expect(api.settings().sales_territories).toBe(true);
  });
});

describe('salespeople names', () => {
  it('initials with an optional real name and email, shown as "KLM – Kim Lee"', () => {
    const api = createApi(sampleDb().db);
    api.addSalesperson('xyz', 'Pat Example', 'pat@example.com');
    api.setSalespersonDetails('KLM', { name: 'Kim Lee' });
    const klm = api.listSalespeople().find((s) => s.initials === 'KLM')!;
    expect(repLabel(klm)).toBe('KLM – Kim Lee');
    expect(repLabel(api.listSalespeople().find((s) => s.initials === 'ABE')!)).toBe('ABE');
    expect(api.listSalespeople().find((s) => s.initials === 'XYZ')).toMatchObject({ name: 'Pat Example', email: 'pat@example.com' });
    expect(() => api.setSalespersonDetails('KLM', { email: 'not an email' })).toThrow(/does not look like/);
    api.undo();
    expect(api.listSalespeople().find((s) => s.initials === 'KLM')!.name).toBe('');
  });
});
