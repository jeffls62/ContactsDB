import { useCallback, useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import { Dialog } from '../fields';
import { reportError, toast } from '../App';
import type { HeldRow } from '../../core/import/importContacts';
import type { ContactPatch } from '../../core/contacts';

const FIELDS: [string, string][] = [
  ['company', 'Company'], ['name', 'Full Name'], ['first_name', 'First Name'], ['last_name', 'Last Name'], ['title', 'Title'], ['website', 'Web Site'],
  ['email', 'Email'], ['cell_phone', 'Cell Phone'], ['office_phone', 'Office Phone'], ['office_ext', 'Ext'], ['other_phone', 'Other Phone'],
  ['street', 'Street Address'], ['city', 'City'], ['state', 'State'], ['zip', 'ZIP'], ['county', 'County'], ['sales_rep', 'Sales Rep'], ['notes', 'Notes'],
];

type Simple = 'keep' | 'imported' | 'both' | 'fill';

/**
 * Duplicates to review (File → Duplicates to Review…): imported rows with the same email as a contact already
 * there. One at a time, side by side: keep existing, use imported, keep both, fill blanks, or merge field by field.
 * "Apply to all remaining" takes the simple choices for every row still held.
 */
export function DuplicatesDialog({ onClose }: { onClose: () => void }) {
  const [held, setHeld] = useState<HeldRow[] | null>(null);
  const [pick, setPick] = useState<Record<string, 'existing' | 'imported'>>({});
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => void api.listHeld().then(setHeld).catch(reportError), []);
  useEffect(load, [load]);

  const current = held?.[0];
  useEffect(() => {
    if (!current) return;
    // Start from the existing value, taking the imported one where the existing is blank
    const p: Record<string, 'existing' | 'imported'> = {};
    for (const [f] of FIELDS) {
      const ex = String((current.existing as never as Record<string, unknown>)[f] ?? '');
      const im = String((current.imported as Record<string, unknown>)[f] ?? '');
      p[f] = !ex && im ? 'imported' : 'existing';
    }
    setPick(p);
  }, [current?.id]);

  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await fn();
      toast(message);
      const rest = await api.listHeld();
      setHeld(rest);
      if (!rest.length) onClose();
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const simple = (action: Simple) => {
    if (!current) return;
    const text = { keep: 'Kept the existing contact', imported: 'Used the imported values', both: 'Kept both', fill: 'Filled the blanks' }[action];
    if (all) {
      if (!window.confirm(`${text} for all ${held!.length} remaining duplicates?`)) return;
      void run(() => api.resolveAllHeld(action), `${text} for ${held!.length} duplicates.`);
    } else void run(() => api.resolveHeld(current.id, action), `${text}.`);
  };

  const merge = () => {
    if (!current) return;
    const patch: Record<string, unknown> = {};
    for (const [f] of FIELDS) if (pick[f] === 'imported') patch[f] = (current.imported as Record<string, unknown>)[f] ?? '';
    void run(() => api.resolveHeld(current.id, 'merge', patch as ContactPatch), 'Merged.');
  };

  if (!held) return <Dialog title="Duplicates to Review" footer={<button className="btn" onClick={onClose}>Close</button>} onClose={onClose}><p>Loading…</p></Dialog>;
  if (!current) return <Dialog title="Duplicates to Review" footer={<button className="btn" onClick={onClose}>Close</button>} onClose={onClose}><p>No duplicates to review.</p></Dialog>;

  const ex = current.existing as never as Record<string, unknown>;
  const im = current.imported as Record<string, unknown>;
  const rows = FIELDS.filter(([f]) => String(ex[f] ?? '') !== '' || String(im[f] ?? '') !== '');
  return (
    <Dialog
      title={`Duplicates to Review (${held.length} left)`}
      onClose={onClose}
      footer={
        <>
          <label className="inline" style={{ marginRight: 'auto' }}>
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} aria-label="Apply to all remaining" />
            Apply to all remaining (not for Merge)
          </label>
          <button className="btn" disabled={busy} onClick={() => simple('keep')}>Keep Existing</button>
          <button className="btn" disabled={busy} onClick={() => simple('imported')}>Use Imported</button>
          <button className="btn" disabled={busy} onClick={() => simple('fill')} title="Fill only the blank fields of the existing contact">Fill Blanks</button>
          <button className="btn" disabled={busy} onClick={() => simple('both')}>Keep Both</button>
          <button className="btn primary" disabled={busy || all} onClick={merge}>Merge</button>
          <button className="btn" onClick={onClose}>Close</button>
        </>
      }
    >
      <p>
        <b>{current.imported.email}</b> is already on a contact. Imported from {current.source}. For Merge, choose which value to keep for each field.
      </p>
      <table className="data" aria-label="Side by side">
        <thead><tr><th>Field</th><th>Existing contact</th><th>Imported</th></tr></thead>
        <tbody>
          {rows.map(([f, label]) => {
            const same = String(ex[f] ?? '') === String(im[f] ?? '');
            return (
              <tr key={f} className={same ? '' : 'differs'}>
                <td>{label}</td>
                {(['existing', 'imported'] as const).map((side) => (
                  <td key={side}>
                    <label className="inline">
                      <input type="radio" name={`pick-${f}`} aria-label={`${label}: use ${side}`} disabled={same || (side === 'imported' && String(im[f] ?? '') === '')} checked={pick[f] === side || same} onChange={() => setPick({ ...pick, [f]: side })} />
                      {String((side === 'existing' ? ex : im)[f] ?? '') || <span className="hint">(blank)</span>}
                    </label>
                  </td>
                ))}
              </tr>
            );
          })}
          <tr>
            <td>Types</td>
            <td>{current.existing.typeNames.join(', ')}</td>
            <td>{current.imported.typeNames.join(', ')} <span className="hint">(combined)</span></td>
          </tr>
          {current.imported.lists.length > 0 && <tr><td>Lists</td><td /><td>{current.imported.lists.join(', ')} <span className="hint">(added)</span></td></tr>}
        </tbody>
      </table>
    </Dialog>
  );
}
