// The complete set of operations the screens can call. The Electron main process exposes these
// over IPC; the browser test server exposes the same object over HTTP. Arguments and results
// must be plain JSON.
//
// Every operation that changes data runs inside undo.record(label, ...), so it is one undoable step.
import type { DB } from './db';
import { getMeta } from './db';
import * as contacts from './contacts';
import * as territories from './territories';
import * as types from './types';
import * as salespeople from './salespeople';
import * as settings from './settings';
import { parseSignature } from './signature';
import { readImageText } from './ocr';
import { lookupAddress, type AddressInput } from './address';
import { emailList, emailListCsv, type ExportFilter } from './exportEmails';
import type { PhoneFormat } from './phone';
import { UndoHistory } from './undo';
import * as validate from './validate';

const fieldsLabel = (patch: object) =>
  Object.keys(patch).map((k) => contacts.FIELD_LABELS[k] ?? k).join(', ');

export function createApi(db: DB, fetchFn: typeof fetch = (...a) => fetch(...a)) {
  const undo = new UndoHistory(db);
  const label = (id: number) => contacts.contactLabel(db, id);
  const focusOn = (c: { id: number }) => ({ tab: 'contacts' as const, contactId: c.id });

  return {
    appInfo: () => ({ importedFrom: getMeta(db, 'imported_from') ?? null, importedAt: getMeta(db, 'imported_at') ?? null }),
    countContacts: () => (db.prepare('SELECT COUNT(*) AS n FROM contacts').get() as { n: number }).n,

    // ---- undo ----
    undoState: () => undo.state(),
    undo: () => undo.undo(),
    redo: () => undo.redo(),
    clearUndo: () => undo.clear(),

    // ---- contacts ----
    listContacts: (search: string) => contacts.listContacts(db, search),
    getContact: (id: number) => contacts.getContact(db, id),
    createContact: (values: contacts.ContactPatch = {}) =>
      undo.record(`New contact${values.name || values.first_name ? ` ${values.name || `${values.first_name ?? ''} ${values.last_name ?? ''}`.trim()}` : ''}`, () => contacts.createContact(db, values), focusOn),
    copyContact: (id: number) => undo.record(`Copy ${contacts.getContact(db, id).company || label(id)} to a new contact`, () => contacts.copyContact(db, id), focusOn),
    updateContact: (id: number, patch: contacts.ContactPatch) =>
      undo.record(`Change ${fieldsLabel(patch)} on ${label(id)}`, () => contacts.updateContact(db, id, patch), { tab: 'contacts', contactId: id }),
    deleteContact: (id: number) => undo.record(`Delete ${label(id)}`, () => contacts.deleteContact(db, id), { tab: 'contacts' }),
    companyMatch: (company: string, email: string) => contacts.companyMatch(db, company, email),
    /** Problems in values about to be saved (the screen asks before saving them). */
    checkValues: (values: contacts.ContactPatch) => validate.checkValues(values),
    contactProblems: (id: number) => validate.contactProblems(db, contacts.getContact(db, id)),
    checkData: () => validate.checkData(db, (id) => contacts.getContact(db, id)),
    parseSignature: (text: string) => parseSignature(text, settings.getPhoneFormat(db)),
    readSignatureImage: (dataUrl: string) => readImageText(dataUrl),
    lookupAddress: (input: AddressInput) => lookupAddress(db, input, fetchFn),

    // ---- email export ----
    emailList: (f: ExportFilter) => emailList(db, f),
    emailListCsv: (f: ExportFilter) => emailListCsv(db, f),

    // ---- lists ----
    listTypes: () => types.listTypes(db),
    addType: (name: string) => undo.record(`Add type ${name.trim()}`, () => types.addType(db, name), { tab: 'lists' }),
    renameType: (id: number, name: string) => undo.record(`Rename type ${types.typeName(db, id)}`, () => types.renameType(db, id, name), { tab: 'lists' }),
    deleteType: (id: number) => undo.record(`Delete type ${types.typeName(db, id)}`, () => types.deleteType(db, id), { tab: 'lists' }),
    listReps: () => territories.listReps(db),
    listSalespeople: () => salespeople.listSalespeople(db),
    addSalesperson: (initials: string) =>
      undo.record(`Add salesperson ${initials.trim().toUpperCase()}`, () => salespeople.addSalesperson(db, initials), { tab: 'lists' }),
    setSalespersonActive: (initials: string, active: boolean) =>
      undo.record(`${active ? 'Reactivate' : 'Deactivate'} salesperson ${initials}`, () => salespeople.setSalespersonActive(db, initials, active), { tab: 'lists' }),
    deleteSalesperson: (initials: string) => undo.record(`Delete salesperson ${initials}`, () => salespeople.deleteSalesperson(db, initials), { tab: 'lists' }),
    listTerritories: (search: string) => territories.listTerritories(db, search),
    repForCounty: (state: string, county: string) => territories.repsForCounty(db, state, county),
    setCountyRep: (state: string, county: string, rep: string) =>
      undo.record(`Set sales rep for ${county} County, ${state} to ${rep}`, () => territories.setCountyRep(db, state, county, rep), { tab: 'lists' }),

    // ---- settings ----
    settings: () => settings.getSettings(db),
    setPhoneFormat: (format: PhoneFormat) =>
      undo.record('Change phone number format', () => {
        settings.setPhoneFormat(db, format);
        return contacts.reformatAllPhones(db);
      }, { tab: 'settings' }),
  };
}

export type Api = ReturnType<typeof createApi>;
export type ApiMethod = keyof Api;

export { READ_ONLY_METHODS } from './apiMethods';

/** Runs an API call by name (the result may be a promise: the address lookup goes over the internet). */
export function callApi(api: Api, method: string, args: unknown[]): unknown {
  const fn = (api as Record<string, (...a: unknown[]) => unknown>)[method];
  if (typeof fn !== 'function') throw new Error(`Unknown API method ${method}`);
  return fn(...args);
}
