import { describe, expect, it } from 'vitest';
import { sampleDb } from './helpers';
import { createApi } from '../src/core/api';
import { emailProblem, phoneProblem, stateProblem, zipProblem, extProblem } from '../src/core/validate';
import { closestCounty, repForCounty } from '../src/core/territories';

describe('rules for a good value', () => {
  it('email', () => {
    expect(emailProblem('ann@example.com')).toBeNull();
    expect(emailProblem('')).toBeNull();
    expect(emailProblem('ann@ example.com')).toMatch(/space/);
    expect(emailProblem('ann@example')).toMatch(/does not look like/);
    expect(emailProblem('annexample.com')).toMatch(/does not look like/);
  });
  it('phone: 10 digits, or overseas with +', () => {
    expect(phoneProblem('614-555-0101')).toBeNull();
    expect(phoneProblem('614-555-0101 x12')).toBeNull();
    expect(phoneProblem('+41 56 648 77 02')).toBeNull();
    expect(phoneProblem('614-555-010')).toBe('has 9 digits; a US number has 10');
    expect(phoneProblem('41 56 648 77 02')).toMatch(/overseas number starts with \+/);
    expect(phoneProblem('+41 5')).toMatch(/country code/);
  });
  it('ZIP, state, extension', () => {
    expect(zipProblem('45822')).toBeNull();
    expect(zipProblem('45822-1234')).toBeNull();
    expect(zipProblem('458322')).toBe('has 6 digits; a ZIP code has 5');
    expect(zipProblem('4033')).toBe('has 4 digits; a ZIP code has 5');
    expect(zipProblem('N2L 3G1')).toMatch(/not a ZIP/);
    expect(stateProblem('oh')).toBeNull();
    expect(stateProblem('ON')).toBeNull();
    expect(stateProblem('XX')).toMatch(/not a US state/);
    expect(extProblem('x 218')).toBeNull();
    expect(extProblem('front desk')).toMatch(/digits only/);
  });
});

describe('county names', () => {
  it('match without spaces, dots or "County", and suggest the closest real one', () => {
    const { db } = sampleDb();
    expect(repForCounty(db, 'OH', 'montgomery county')).toBe('RST');
    db.prepare("INSERT INTO territories(zip, state, county, sales_rep) VALUES ('46350', 'IN', 'LA PORTE', 'KLM'), ('46601', 'IN', 'ST JOSEPH', 'KLM')").run();
    expect(repForCounty(db, 'IN', 'LaPorte')).toBe('KLM');
    expect(repForCounty(db, 'IN', 'St. Joseph County')).toBe('KLM');
    expect(closestCounty(db, 'IN', 'StJoeseph')).toBe('St Joseph');
    expect(closestCounty(db, 'OH', 'Montgom')).toBe('Montgomery');
    expect(closestCounty(db, 'OH', 'Mishawaka')).toBeNull();
  });
});

describe('Check Data', () => {
  it('lists every problem in the sample data, grouped, and drops a contact once fixed', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const groups = Object.fromEntries(api.checkData().map((g) => [g.kind, g.problems.map((p) => `${p.name}: ${p.message}`)]));
    expect(groups['Email addresses']).toEqual(['Gloria Mendez: Email does not look like an email address (name@company.com).']);
    expect(groups['Phone numbers']).toEqual(['Gloria Mendez: Office Phone has 8 digits; a US number has 10.']);
    expect(groups['ZIP codes']).toEqual(['Lou Tanner: ZIP has 4 digits; a ZIP code has 5.']);
    expect(groups['Same email on more than one contact']).toHaveLength(2); // Ann and Ben share an address
    expect(groups['County not in the territory list']).toEqual(['Lou Tanner: Marion County, KY is not in the Sales Rep by County list.']);
    expect(groups['No sales rep']).toEqual(['Lou Tanner: Sales rep is empty.']);
    const id = api.listContacts('mendez')[0].id;
    api.updateContact(id, { email: 'gmendez@lakeshore-example.com', office_phone: '502-555-0123' });
    const after = api.checkData().map((g) => g.kind);
    expect(after).not.toContain('Email addresses');
    expect(after).not.toContain('Phone numbers');
  });

  it('one contact: the problems shown on its screen', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const c = api.listContacts('carver')[0];
    api.updateContact(c.id, { sales_rep: 'ABE' }); // Hamilton County, IN is KLM's
    expect(api.contactProblems(c.id).map((p) => p.message)).toEqual([
      'Email is also on 1 other contact.',
      "Sales rep is ABE, but Hamilton County is KLM's.",
    ]);
  });
});

describe('invisible characters', () => {
  it('are removed when typed or pasted (they break emails)', () => {
    const { db } = sampleDb();
    const api = createApi(db);
    const c = api.updateContact(api.listContacts('becker')[0].id, { email: 'tb@riverbend-example.com‎' });
    expect(c.email).toBe('tb@riverbend-example.com');
  });
});
