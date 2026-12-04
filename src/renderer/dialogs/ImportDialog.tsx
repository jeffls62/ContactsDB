import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../ui-shared/api';
import { Dialog } from '../fields';
import { openDialog, reportError } from '../App';
import { CONTACT_FIELDS, TERRITORY_FIELDS, presetFromMapping } from '../../core/import/columns';
import type { Sheet, Workbook } from '../../core/import/readTable';
import type { Preview, ImportReport } from '../../core/import/importContacts';
import type { TerritoryReport } from '../../core/import/importTerritories';
import type { ListRow } from '../../core/lists';

type Kind = 'contacts' | 'territories';
type Step = 'file' | 'sheet' | 'match' | 'preview' | 'options' | 'report';

const toBase64 = (buf: ArrayBuffer) => {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * File → Import Contacts… / Import Territories…: choose the file, the sheet, match the columns (or use a
 * saved preset), see the cleaned rows, choose options, then import. The core does the work; this only asks.
 */
export function ImportDialog({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const contacts = kind === 'contacts';
  const fields = contacts ? CONTACT_FIELDS : TERRITORY_FIELDS;
  const [step, setStep] = useState<Step>('file');
  const [book, setBook] = useState<Workbook | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [presets, setPresets] = useState<string[]>([]);
  const [builtins, setBuiltins] = useState<string[]>([]);
  const [detected, setDetected] = useState<string | null>(null);
  const [presetName, setPresetName] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const [lists, setLists] = useState<ListRow[]>([]);
  const [listChoice, setListChoice] = useState<'none' | 'existing' | 'new'>('none');
  const [listId, setListId] = useState<number | null>(null);
  const [newList, setNewList] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<(ImportReport & { reportFile?: string | null }) | (TerritoryReport & { reportFile?: string | null }) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void api.listPresets(kind).then(setPresets);
    void api.builtinPresets(kind).then(setBuiltins);
    if (contacts) void api.listLists().then((l) => { setLists(l); setListId(l[0]?.id ?? null); });
  }, [kind, contacts]);

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (err) { reportError(err); } finally { setBusy(false); }
  };

  const chooseFile = (f: File | undefined) => {
    if (!f) return;
    void guard(async () => {
      const wb = await api.readImportFile(f.name, toBase64(await f.arrayBuffer()));
      setBook(wb);
      if (wb.sheets.length === 1) await chooseSheet(wb.sheets[0]);
      else setStep('sheet');
    });
  };

  const chooseSheet = async (s: Sheet, presetNameToUse?: string) => {
    setSheet(s);
    // A Google Contacts or Outlook export is recognised by its headings and matched with the built-in preset
    const found = contacts && !presetNameToUse ? await api.detectPreset(s.headers) : null;
    setDetected(found);
    const m = await api.matchColumns(kind, s.headers, presetNameToUse ?? found ?? undefined);
    setMapping(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v as string])));
    setStep('match');
  };

  const applyPreset = (name: string) => void guard(async () => {
    if (!sheet || !name) return;
    const m = await api.matchColumns(kind, sheet.headers, name);
    setMapping(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v as string])));
    setDetected(builtins.includes(name) ? name : null);
    setPresetName(builtins.includes(name) ? '' : name);
  });

  const savePreset = () => void guard(async () => {
    if (!sheet) return;
    await api.savePreset(kind, presetName, presetFromMapping(sheet.headers, mapping) as Record<string, string>);
    setPresets(await api.listPresets(kind));
  });

  const apiMapping = mapping as never;
  const toPreview = () => void guard(async () => {
    if (!sheet) return;
    if (contacts) {
      setPreview(await api.previewImport(sheet, apiMapping, mode));
      setStep('preview');
    } else setStep('options');
  });

  const run = () => void guard(async () => {
    if (!sheet || !book) return;
    if (mode === 'replace' && !window.confirm(contacts
      ? 'Replace removes every contact (and the lists they are in) before importing. A backup is made first, and Undo brings them back.\n\nReplace everything?'
      : 'Replace removes the whole territory table before importing. A backup is made first, and Undo brings it back.\n\nReplace the table?')) return;
    if (contacts) {
      const r = await api.importContacts(sheet, apiMapping, {
        mode, source: book.fileName,
        listId: listChoice === 'existing' ? listId : null,
        newListName: listChoice === 'new' ? newList : undefined,
      });
      setReport({ ...r.report, reportFile: r.reportFile });
    } else {
      setReport(await api.importTerritories(sheet, apiMapping, mode, book.fileName));
    }
    setStep('report');
  });

  /** Choosing a field for a column takes it away from the column that had it (except Types, Lists and Notes, which can combine columns). */
  const chooseField = (i: number, field: string) => {
    const next = { ...mapping, [String(i)]: field };
    if (field && !['types', 'lists', 'notes', 'phone_by_label', 'email_2'].includes(field)) for (const [k, v] of Object.entries(next)) if (k !== String(i) && v === field) next[k] = '';
    setMapping(next);
  };

  const sample = (i: number) => (sheet?.rows ?? []).slice(0, 3).map((r) => r[i]).filter(Boolean).join(' · ');
  const title = contacts ? 'Import Contacts' : 'Import Territories';
  const back = (to: Step) => <button className="btn" disabled={busy} onClick={() => setStep(to)}>Back</button>;
  const hasPreviewStep = contacts;
  const taken = useMemo(() => new Set(Object.values(mapping).filter(Boolean)), [mapping]);

  let body: React.ReactNode = null;
  let footer: React.ReactNode = <button className="btn" onClick={onClose}>Close</button>;

  if (step === 'file') {
    body = (
      <>
        <p>Choose an Excel workbook (.xlsx) or a CSV file. The first row should hold the column headings.</p>
        <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt" aria-label="File to import" onChange={(e) => chooseFile(e.target.files?.[0])} />
        <p className="hint">Nothing is changed until the last step. A backup is made first, and one Undo reverses the whole import.</p>
      </>
    );
    footer = <button className="btn" onClick={onClose}>Cancel</button>;
  } else if (step === 'sheet' && book) {
    body = (
      <>
        <p>{book.fileName} has {book.sheets.length} sheets. Which one holds the {contacts ? 'contacts' : 'territories'}?</p>
        {book.sheets.map((s) => (
          <div key={s.name}><button className="btn" onClick={() => void guard(() => chooseSheet(s))}>{s.name} ({s.rows.length} rows)</button></div>
        ))}
      </>
    );
    footer = <>{back('file')}<button className="btn" onClick={onClose}>Cancel</button></>;
  } else if (step === 'match' && sheet) {
    body = (
      <>
        <div className="inline" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
          <label>Saved preset{' '}
            <select aria-label="Saved preset" value="" onChange={(e) => applyPreset(e.target.value)}>
              <option value="">— choose —</option>
              {builtins.length > 0 && <optgroup label="Built in">{builtins.map((p) => <option key={p}>{p}</option>)}</optgroup>}
              {presets.length > 0 && <optgroup label="Saved by you">{presets.map((p) => <option key={p}>{p}</option>)}</optgroup>}
            </select>
          </label>
          <span className="spacer" style={{ flex: 1 }} />
          <input type="text" placeholder="Name for this matching" value={presetName} onChange={(e) => setPresetName(e.target.value)} aria-label="Preset name" style={{ maxWidth: 220 }} />
          <button className="btn" disabled={!presetName.trim() || busy} onClick={savePreset}>Save as Preset</button>
        </div>
        {detected && <div className="ok" role="status" style={{ marginBottom: 8 }}>This looks like a <b>{detected}</b> export, so its columns were matched with the built-in {detected} preset. {detected === 'Google Contacts' ? 'Phones go by their type (Mobile → Cell, Work or Main → Office, others → Other). ' : ''}Change any column below if you want it to go somewhere else.</div>}
        <p className="hint">Each column was matched by its heading. Change any that are wrong; choose “— don’t import —” to skip a column. A preset remembers the matching for files with the same headings.</p>
        <table className="data" aria-label="Column matching">
          <thead><tr><th>Column in the file</th><th>Examples</th><th>Goes into</th></tr></thead>
          <tbody>
            {sheet.headers.map((h, i) => (
              <tr key={i}>
                <td>{h}</td>
                <td className="hint">{sample(i)}</td>
                <td>
                  <select aria-label={`Match ${h}`} value={mapping[String(i)] ?? ''} onChange={(e) => chooseField(i, e.target.value)}>
                    <option value="">— don’t import —</option>
                    {fields.map((f) => (
                      <option key={f.field} value={f.field}>{f.label}{taken.has(f.field) && mapping[String(i)] !== f.field && !['types', 'lists', 'notes', 'phone_by_label', 'email_2'].includes(f.field) ? ' (used by another column: moves here)' : ''}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
    footer = <>{back(book && book.sheets.length > 1 ? 'sheet' : 'file')}<button className="btn primary" disabled={busy} onClick={toPreview}>{hasPreviewStep ? 'Preview' : 'Next'}</button></>;
  } else if (step === 'preview' && preview) {
    body = (
      <>
        <div className="stats" aria-label="Preview summary">
          <span><b>{preview.total}</b> rows</span>
          <span><b>{preview.duplicates}</b> duplicates (same email)</span>
          <span><b>{preview.withProblems}</b> to look at</span>
          <span><b>{preview.empty}</b> empty</span>
        </div>
        <p className="hint">The first {preview.rows.length} rows as they will be saved, after cleaning. Duplicates are held for you to decide, not saved.</p>
        <table className="data" aria-label="Import preview">
          <thead><tr><th>Row</th><th>Company</th><th>Name</th><th>Email</th><th>Phone</th><th>City</th><th>State</th><th>ZIP</th><th>Notes</th></tr></thead>
          <tbody>
            {preview.rows.map((r) => (
              <tr key={r.row}>
                <td>{r.row}</td><td>{r.values.company}</td><td>{r.values.name}</td><td>{r.values.email}</td>
                <td>{r.values.office_phone || r.values.cell_phone}</td><td>{r.values.city}</td><td>{r.values.state}</td><td>{r.values.zip}</td>
                <td>{r.duplicateOf ? <span className="warn">Duplicate of {r.duplicateOf}</span> : null}{r.empty ? 'Empty: skipped' : ''} {r.problems.join(' ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
    footer = <>{back('match')}<button className="btn primary" onClick={() => setStep('options')}>Next</button></>;
  } else if (step === 'options') {
    body = (
      <>
        <h4 style={{ marginTop: 0 }}>{contacts ? 'Add to the contacts you have, or replace them?' : 'Add to the territory table, or replace it?'}</h4>
        <label className="inline"><input type="radio" name="mode" checked={mode === 'add'} onChange={() => setMode('add')} /> Add to what is there{contacts ? ' (a contact with the same email is held as a duplicate)' : ' (a row with the same ZIP and county gets the file’s rep)'}</label>
        <label className="inline"><input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} /> Replace everything</label>
        {contacts && (
          <>
            <h4>Distribution list</h4>
            <label className="inline"><input type="radio" name="listchoice" checked={listChoice === 'none'} onChange={() => setListChoice('none')} /> Don’t add the imported contacts to a list</label>
            <label className="inline"><input type="radio" name="listchoice" disabled={!lists.length} checked={listChoice === 'existing'} onChange={() => setListChoice('existing')} /> Add them to the list
              <select aria-label="Existing list" disabled={listChoice !== 'existing'} value={listId ?? ''} onChange={(e) => setListId(Number(e.target.value))}>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
            <label className="inline"><input type="radio" name="listchoice" checked={listChoice === 'new'} onChange={() => setListChoice('new')} /> Add them to a new list
              <input type="text" aria-label="New list name" disabled={listChoice !== 'new'} value={newList} onChange={(e) => setNewList(e.target.value)} placeholder="List name" />
            </label>
          </>
        )}
        <p className="hint">A backup is made first. One Undo reverses the whole import.</p>
      </>
    );
    footer = <>{back(hasPreviewStep ? 'preview' : 'match')}<button className="btn primary" disabled={busy || (listChoice === 'new' && !newList.trim())} onClick={run}>{busy ? 'Importing…' : 'Import'}</button></>;
  } else if (step === 'report' && report) {
    const c = report as ImportReport & TerritoryReport & { reportFile?: string | null };
    body = (
      <div role="status" aria-label="Import report">
        <h4 style={{ marginTop: 0 }}>Done</h4>
        {contacts ? (
          <ul>
            <li><b>{c.added}</b> contacts added from {c.rows} rows</li>
            {c.held > 0 && <li><b>{c.held}</b> duplicates held for you to decide</li>}
            {c.skipped > 0 && <li>{c.skipped} empty rows skipped</li>}
            {c.typesCreated?.length > 0 && <li>Types created: {c.typesCreated.join(', ')}</li>}
            {c.listsCreated?.length > 0 && <li>Lists created: {c.listsCreated.join(', ')}</li>}
            {c.salespeopleAdded?.length > 0 && <li>Salespeople added: {c.salespeopleAdded.join(', ')}</li>}
          </ul>
        ) : (
          <ul>
            <li><b>{c.added}</b> rows added from {c.rows}</li>
            {c.unchanged > 0 && <li>{c.unchanged} already in the table</li>}
            {c.repChanged > 0 && <li>{c.repChanged} reps changed</li>}
            {c.skipped > 0 && <li>{c.skipped} skipped</li>}
            {c.salespeopleAdded?.length > 0 && <li>Salespeople added: {c.salespeopleAdded.join(', ')}</li>}
          </ul>
        )}
        {Object.keys(c.cleaned).length > 0 && <p>Cleaned automatically: {Object.entries(c.cleaned).map(([k, v]) => `${k}: ${v}`).join('; ')}</p>}
        {c.notes.length > 0 && (
          <details><summary>{c.notes.length} things to check</summary><ul>{c.notes.slice(0, 200).map((n, i) => <li key={i}>{n}</li>)}</ul></details>
        )}
        {c.reportFile && <p className="hint">Full report saved: {c.reportFile}</p>}
      </div>
    );
    footer = (
      <>
        {contacts && c.held > 0 && <button className="btn primary" onClick={() => { onClose(); openDialog('duplicates'); }}>Review Duplicates…</button>}
        <button className="btn" onClick={onClose}>Close</button>
      </>
    );
  }

  return <Dialog title={title} footer={footer} onClose={onClose}>{body}</Dialog>;
}
