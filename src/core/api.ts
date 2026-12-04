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
import { UserError } from './errors';
import * as validate from './validate';
import * as lists from './lists';
import { readTable, type Sheet } from './import/readTable';
import { applyPreset, autoMatch, BUILTIN_PRESETS, detectBuiltin, CONTACT_FIELDS, MULTI_FIELDS, TERRITORY_FIELDS } from './import/columns';
import * as contactImport from './import/importContacts';
import { importTerritories, type TerritoryMapping } from './import/importTerritories';
import { contactTable, googleTable, outlookTable, territoryTable, toCsv, toXlsx } from './exportAll';
import { loadSampleData } from './sample';

/** What the desktop app adds around an import: a backup first, and the report saved as a file. */
export interface ApiHooks {
  beforeImport?: () => Promise<unknown> | unknown;
  saveReport?: (text: string) => string | null;
}

export type PresetKind = 'contacts' | 'territories';
export interface SavedFile { fileName: string; mime: string; base64: string }
const toBase64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');

const fieldsLabel = (patch: object) =>
  Object.keys(patch).map((k) => contacts.FIELD_LABELS[k] ?? k).join(', ');

export function createApi(db: DB, fetchFn: typeof fetch = (...a) => fetch(...a), hooks: ApiHooks = {}) {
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
    addSalesperson: (initials: string, name = '', email = '') =>
      undo.record(`Add salesperson ${initials.trim().toUpperCase()}`, () => salespeople.addSalesperson(db, initials, name, email), { tab: 'lists' }),
    setSalespersonDetails: (initials: string, details: { name?: string; email?: string }) =>
      undo.record(`Change ${details.name !== undefined ? 'name' : 'email'} of salesperson ${initials}`, () => salespeople.setSalespersonDetails(db, initials, details), { tab: 'lists' }),
    setSalespersonActive: (initials: string, active: boolean) =>
      undo.record(`${active ? 'Reactivate' : 'Deactivate'} salesperson ${initials}`, () => salespeople.setSalespersonActive(db, initials, active), { tab: 'lists' }),
    deleteSalesperson: (initials: string) => undo.record(`Delete salesperson ${initials}`, () => salespeople.deleteSalesperson(db, initials), { tab: 'lists' }),
    listTerritories: (search: string) => territories.listTerritories(db, search),
    repForCounty: (state: string, county: string) => territories.repsForCounty(db, state, county),
    setCountyRep: (state: string, county: string, rep: string) =>
      undo.record(`Set sales rep for ${county} County, ${state} to ${rep}`, () => territories.setCountyRep(db, state, county, rep), { tab: 'lists' }),

    addTerritory: (row: { zip?: string; state: string; county: string; sales_rep?: string }) =>
      undo.record(`Add ${row.county.trim()} County, ${row.state.trim().toUpperCase()}`, () => territories.addTerritory(db, row), { tab: 'lists' }),
    deleteTerritoryRow: (id: number) => undo.record('Delete a territory row', () => territories.deleteTerritoryRow(db, id), { tab: 'lists' }),
    deleteCounty: (state: string, county: string) =>
      undo.record(`Delete ${county} County, ${state}`, () => territories.deleteCounty(db, state, county), { tab: 'lists' }),
    countTerritories: () => territories.countTerritories(db),

    // ---- distribution lists ----
    listLists: () => lists.listLists(db),
    getList: (id: number) => lists.getList(db, id),
    createList: (name: string, description = '') => undo.record(`New list ${name.trim()}`, () => lists.createList(db, name, description), { tab: 'dlists' }),
    renameList: (id: number, name: string, description?: string) =>
      undo.record(`Rename list ${lists.listName(db, id)}`, () => lists.renameList(db, id, name, description), { tab: 'dlists' }),
    duplicateList: (id: number, name: string) => undo.record(`Duplicate list ${lists.listName(db, id)}`, () => lists.duplicateList(db, id, name), { tab: 'dlists' }),
    deleteList: (id: number) => undo.record(`Delete list ${lists.listName(db, id)}`, () => lists.deleteList(db, id), { tab: 'dlists' }),
    listMembers: (listId: number, search = '') => lists.listMembers(db, listId, search),
    addToList: (listId: number, contactIds: number[]) =>
      undo.record(`Add ${contactIds.length === 1 ? label(contactIds[0]) : `${contactIds.length} contacts`} to ${lists.listName(db, listId)}`, () => lists.addToList(db, listId, contactIds), { tab: 'dlists' }),
    countMatching: (f: lists.MatchFilter) => lists.matchingContacts(db, f).length,
    addMatchingToList: (listId: number, f: lists.MatchFilter) =>
      undo.record(`Add matching contacts to ${lists.listName(db, listId)}`, () => lists.addToList(db, listId, lists.matchingContacts(db, f)), { tab: 'dlists' }),
    removeFromList: (listId: number, contactIds: number[]) =>
      undo.record(`Remove ${contactIds.length === 1 ? label(contactIds[0]) : `${contactIds.length} contacts`} from ${lists.listName(db, listId)}`, () => lists.removeFromList(db, listId, contactIds), { tab: 'dlists' }),
    setListOptOut: (listId: number, contactId: number, optedOut: boolean) =>
      undo.record(`${optedOut ? 'Opt' : 'Opt back in'} ${label(contactId)}${optedOut ? ' out of' : ' to'} ${lists.listName(db, listId)}`, () => lists.setListOptOut(db, listId, contactId, optedOut), { tab: 'contacts', contactId }),
    contactLists: (contactId: number) => lists.contactLists(db, contactId),
    setContactLists: (contactId: number, listIds: number[]) =>
      undo.record(`Change lists of ${label(contactId)}`, () => lists.setContactLists(db, contactId, listIds), { tab: 'contacts', contactId }),
    listsThatWouldSend: (contactId: number) => lists.listsThatWouldSend(db, contactId),

    // ---- import ----
    /** Reads an .xlsx or .csv file (sent as base64) into sheets of rows. Changes nothing. */
    readImportFile: (fileName: string, base64: string) => readTable(fileName, Buffer.from(base64, 'base64')),
    /** Column matches for a sheet: from a saved preset when named, otherwise by header spelling. */
    matchColumns: (kind: PresetKind, headers: string[], presetName?: string) => {
      const fields = kind === 'contacts' ? CONTACT_FIELDS : TERRITORY_FIELDS;
      const multi = kind === 'contacts' ? (MULTI_FIELDS as Set<string>) : new Set<string>();
      const builtin = kind === 'contacts' && presetName ? BUILTIN_PRESETS.find((b) => b.name === presetName) : undefined;
      if (builtin) return applyPreset(headers, builtin.mapping, fields as { field: string; synonyms: string[] }[], multi, false);
      const preset = presetName ? db.prepare('SELECT mapping FROM import_presets WHERE kind = ? AND name = ?').get(kind, presetName) as { mapping: string } | undefined : undefined;
      return preset ? applyPreset(headers, JSON.parse(preset.mapping), fields as { field: string; synonyms: string[] }[], multi) : autoMatch(headers, fields as { field: string; synonyms: string[] }[], multi);
    },
    /** Names of the built-in matchings (Google Contacts, Outlook), for the contacts import. */
    builtinPresets: (kind: PresetKind) => (kind === 'contacts' ? BUILTIN_PRESETS.map((b) => b.name) : []),
    /** The built-in matching these headings look like (a Google or Outlook export), or null. */
    detectPreset: (headers: string[]) => detectBuiltin(headers)?.name ?? null,
    listPresets: (kind: PresetKind) => (db.prepare('SELECT name FROM import_presets WHERE kind = ? ORDER BY name COLLATE NOCASE').all(kind) as { name: string }[]).map((r) => r.name),
    savePreset: (kind: PresetKind, name: string, preset: Record<string, string>) => {
      const n = name.trim();
      if (!n) throw new UserError('Give the preset a name.');
      return undo.record(`Save import preset ${n}`, () => {
        db.prepare('INSERT INTO import_presets(kind, name, mapping) VALUES (?, ?, ?) ON CONFLICT(kind, name) DO UPDATE SET mapping = excluded.mapping').run(kind, n, JSON.stringify(preset));
      });
    },
    deletePreset: (kind: PresetKind, name: string) =>
      undo.record(`Delete import preset ${name}`, () => void db.prepare('DELETE FROM import_presets WHERE kind = ? AND name = ?').run(kind, name)),
    previewImport: (sheet: Sheet, mapping: contactImport.ContactMapping, mode: 'add' | 'replace' = 'add') => contactImport.previewImport(db, sheet, mapping, mode),
    importContacts: async (sheet: Sheet, mapping: contactImport.ContactMapping, options: contactImport.ImportOptions) => {
      contactImport.checkMapping(mapping);
      await hooks.beforeImport?.();
      const report = undo.record(`Import ${options.source}`, () => contactImport.importContacts(db, sheet, mapping, options), { tab: 'contacts' });
      return { report, reportFile: hooks.saveReport?.(contactImport.reportText(report)) ?? null };
    },
    importTerritories: async (sheet: Sheet, mapping: TerritoryMapping, mode: 'add' | 'replace', source: string) => {
      await hooks.beforeImport?.();
      return undo.record(`Import territories from ${source}`, () => importTerritories(db, sheet, mapping, mode, source), { tab: 'lists' });
    },
    countHeld: () => contactImport.countHeld(db),
    listHeld: () => contactImport.listHeld(db),
    resolveHeld: (id: number, action: contactImport.HeldAction, patch?: contacts.ContactPatch) =>
      undo.record(`Duplicate: ${{ keep: 'keep existing', imported: 'use imported', both: 'keep both', fill: 'fill blanks', merge: 'merge' }[action]}`, () => contactImport.resolveHeld(db, id, action, patch), { tab: 'contacts' }),
    resolveAllHeld: (action: Exclude<contactImport.HeldAction, 'merge'>) =>
      undo.record(`Duplicates: ${{ keep: 'keep existing', imported: 'use imported', both: 'keep both', fill: 'fill blanks' }[action]} for all`, () => contactImport.resolveAllHeld(db, action), { tab: 'contacts' }),

    // ---- export everything ----
    exportContacts: async (format: 'csv' | 'xlsx' | 'google' | 'outlook'): Promise<SavedFile> => {
      if (format === 'google') return { fileName: 'contacts-for-google.csv', mime: 'text/csv', base64: toBase64(toCsv(googleTable(db))) };
      if (format === 'outlook') return { fileName: 'contacts-for-outlook.csv', mime: 'text/csv', base64: toBase64(toCsv(outlookTable(db))) };
      const t = contactTable(db);
      return format === 'csv'
        ? { fileName: 'contacts.csv', mime: 'text/csv', base64: toBase64(toCsv(t)) }
        : { fileName: 'contacts.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: await toXlsx(t, 'Contacts') };
    },
    exportTerritories: async (format: 'csv' | 'xlsx'): Promise<SavedFile> => {
      const t = territoryTable(db);
      return format === 'csv'
        ? { fileName: 'territories.csv', mime: 'text/csv', base64: toBase64(toCsv(t)) }
        : { fileName: 'territories.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: await toXlsx(t, 'Territories') };
    },

    // ---- first start ----
    /** Fills an empty database with the made-up sample data. */
    loadSampleData: () => {
      if ((db.prepare('SELECT COUNT(*) AS n FROM contacts').get() as { n: number }).n) throw new UserError('Sample data can only be loaded into an empty database.');
      const r = loadSampleData(db);
      undo.clear();
      return r;
    },

    // ---- settings ----
    settings: () => settings.getSettings(db),
    setSalesTerritories: (on: boolean) =>
      undo.record(`Turn sales reps and territories ${on ? 'on' : 'off'}`, () => settings.setSalesTerritories(db, on), { tab: 'settings' }),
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
