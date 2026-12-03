import { describe, expect, it } from 'vitest';
import { sampleDb } from './helpers';
import { createApi } from '../src/core/api';
import { emailList } from '../src/core/exportEmails';

const setup = () => {
  const { db } = sampleDb();
  const api = createApi(db);
  const id = (q: string) => api.listContacts(q)[0].id;
  return { db, api, id };
};

describe('distribution lists', () => {
  it('the sample data comes with lists', () => {
    const { api } = setup();
    expect(api.listLists().map((l) => `${l.name} ${l.members}`)).toEqual(['Newsletter 5', 'Ohio Customers 4', 'Trade Show Invitations 2']);
  });

  it('create, rename, duplicate and delete; names are unique', () => {
    const { api, id } = setup();
    const l = api.createList('Holiday Cards');
    expect(() => api.createList('holiday cards')).toThrow(/already a list/);
    expect(api.addToList(l, [id('raman'), id('becker'), id('raman')])).toBe(2);
    api.renameList(l, 'Holiday Cards 2026', 'Sent in December');
    const copy = api.duplicateList(l, 'Holiday Cards 2027');
    expect(api.listMembers(copy).map((m) => m.name)).toEqual(['Priya Raman', 'Tom Becker']);
    api.deleteList(l);
    expect(api.listLists().map((l) => l.name)).toContain('Holiday Cards 2027');
    api.undo();
    expect(api.getList(l).description).toBe('Sent in December');
  });

  it('a contact can be in several lists; deleting the contact removes them from all', () => {
    const { api, id } = setup();
    const ray = id('okafor');
    expect(api.contactLists(ray).map((l) => l.name)).toEqual(['Newsletter', 'Ohio Customers', 'Trade Show Invitations']);
    const lists = api.listLists();
    api.setContactLists(ray, [lists[0].id]);
    expect(api.contactLists(ray).map((l) => l.name)).toEqual(['Newsletter']);
    api.deleteContact(ray);
    expect(api.listMembers(lists[0].id).map((m) => m.name)).not.toContain('Ray Okafor');
  });

  it('a new member\'s list opt-out is copied from Marketing Opt Out, then is independent', () => {
    const { api, id } = setup();
    const l = api.createList('Test');
    const ann = id('ann lindqvist'); // opted out of all marketing
    const dana = id('whitfield');
    api.addToList(l, [ann, dana]);
    expect(api.listMembers(l).map((m) => [m.name, m.opted_out])).toEqual([['Dana Whitfield', 0], ['Ann Lindqvist', 1]]);
    // Turning the global opt-out on later does not change list opt-outs: the list shows a warning instead
    api.updateContact(dana, { marketing_opt_out: 1 });
    expect(api.getList(l)).toMatchObject({ members: 2, active: 0, optedOut: 1, globalOnly: 1 });
    // ... and turning it off again names the lists that will start sending
    expect(api.listsThatWouldSend(dana)).toEqual(['Newsletter', 'Ohio Customers', 'Test']);
    expect(api.listsThatWouldSend(ann)).toEqual([]);
    api.setListOptOut(l, ann, false);
    expect(api.listsThatWouldSend(ann)).toEqual(['Test']);
  });

  it('"Add all matching" fills a list once from a filter', () => {
    const { api } = setup();
    const l = api.createList('Indiana');
    expect(api.countMatching({ state: 'in' })).toBe(3);
    expect(api.addMatchingToList(l, { state: 'IN' })).toBe(3);
    expect(api.addMatchingToList(l, { state: 'IN' })).toBe(0);
    expect(api.countMatching({ salesRep: 'ABE', since: '2023-01-01' })).toBe(2);
  });

  it('email export by list: global opt-out always wins, list opt-out counts, also by address', () => {
    const { db, api, id } = setup();
    const news = api.listLists().find((l) => l.name === 'Newsletter')!.id;
    const show = api.listLists().find((l) => l.name === 'Trade Show Invitations')!.id;
    const emails = (ids: number[]) => emailList(db, { since: '', listIds: ids }).rows.map((r) => r.email);
    expect(emails([news])).toEqual(['tbecker@riverbend-example.com', 'praman@coldwaterext-example.com', 'dana.whitfield@brightline-example.com', 'ray.okafor@brightline-example.com']);
    api.setListOptOut(news, id('becker'), true);
    expect(emails([news])).not.toContain('tbecker@riverbend-example.com');
    // Ray opted out of the newsletter but not of trade shows: still sent the trade show mail
    api.setListOptOut(news, id('okafor'), true);
    expect(emails([news])).not.toContain('ray.okafor@brightline-example.com');
    expect(emails([news, show])).toContain('ray.okafor@brightline-example.com');
    // An address opted out of a list stays out of it, even on another contact with the same address
    const other = api.createContact({ name: 'Ray Twin', email: 'ray.okafor@brightline-example.com' });
    api.addToList(news, [other.id]);
    expect(emails([news])).not.toContain('ray.okafor@brightline-example.com');
    // Global opt-out wins over a list that is not opted out
    api.setListOptOut(show, id('ollander'), false);
    api.updateContact(id('ollander'), { marketing_opt_out: 1 });
    expect(emails([show])).not.toContain('mollander@northfork-example.net');
  });
});
