import { useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import type { ExportFilter, ExportResult } from '../../core/exportEmails';
import type { TypeRow } from '../../core/types';
import { repLabel, type Salesperson } from '../../core/salespeople';
import { fmtDate } from '../fields';
import { reportError, toast } from '../App';
import { useSettings } from '../useSettings';
import type { ListRow } from '../../core/lists';

const monthsAgo = (n: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Email list for a marketing blast: contacts updated since a date. Opted-out contacts are never included. */
export function ExportScreen() {
  const [filter, setFilter] = useState<ExportFilter>({ since: monthsAgo(6), dateField: 'email', salesRep: '', state: '', typeId: null });
  const [result, setResult] = useState<ExportResult | null>(null);
  const [people, setPeople] = useState<Salesperson[]>([]);
  const [types, setTypes] = useState<TypeRow[]>([]);
  const [dlists, setDlists] = useState<ListRow[]>([]);
  const salesOn = useSettings()?.sales_territories ?? false;

  useEffect(() => {
    void api.listSalespeople().then(setPeople);
    void api.listTypes().then(setTypes);
    void api.listLists().then(setDlists);
  }, []);
  useEffect(() => {
    api.emailList(filter).then(setResult).catch(reportError);
  }, [filter]);

  const set = (p: Partial<ExportFilter>) => setFilter((f) => ({ ...f, ...p }));

  const saveCsv = async () => {
    try {
      const csv = await api.emailListCsv(filter);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `email-list${filter.since ? `-${filter.dateField === 'any' ? 'changed' : 'email-changed'}-since-${filter.since}` : ''}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) {
      reportError(err);
    }
  };

  const copyEmails = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.rows.map((r) => r.email).join('; '));
    toast(`${result.rows.length} email addresses copied (separated by semicolons, ready for Bcc).`);
  };

  return (
    <div>
      <div className="panel">
        <div className="filters">
          <label>
            Which date
            <select value={filter.dateField} onChange={(e) => set({ dateField: e.target.value as 'email' | 'any' })} aria-label="Which date">
              <option value="email">Email changed</option>
              <option value="any">Anything changed</option>
            </select>
          </label>
          <label>
            On or after
            <input type="date" value={filter.since} onChange={(e) => set({ since: e.target.value })} aria-label="On or after" />
          </label>
          {salesOn && <label>
            Sales rep
            <select value={filter.salesRep} onChange={(e) => set({ salesRep: e.target.value })} aria-label="Sales rep">
              <option value="">All</option>
              {people.map((s) => <option key={s.initials} value={s.initials}>{repLabel(s)}{s.active ? '' : ' (inactive)'}</option>)}
            </select>
          </label>}
          <label>
            State
            <input type="text" style={{ minWidth: 60, width: 60 }} value={filter.state} maxLength={2} onChange={(e) => set({ state: e.target.value.toUpperCase() })} placeholder="All" aria-label="State" />
          </label>
          <label>
            Type
            <select value={filter.typeId ?? ''} onChange={(e) => set({ typeId: e.target.value ? Number(e.target.value) : null })} aria-label="Type">
              <option value="">All</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <fieldset className="list-filter" aria-label="Lists" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontSize: 'inherit', padding: 0 }}>Lists</legend>
            {dlists.length === 0 ? <span className="hint">None yet</span> : dlists.map((l) => (
              <label key={l.id} className="inline" style={{ display: 'inline-flex', marginRight: 8 }}>
                <input type="checkbox" aria-label={`List ${l.name}`} checked={(filter.listIds ?? []).includes(l.id)} onChange={(e) => set({ listIds: e.target.checked ? [...(filter.listIds ?? []), l.id] : (filter.listIds ?? []).filter((x) => x !== l.id) })} />
                {l.name}
              </label>
            ))}
          </fieldset>
          <button className="btn small" onClick={() => set({ since: '' })}>Any date</button>
          <span style={{ flex: 1 }} />
          <button className="btn" disabled={!result?.rows.length} onClick={() => void copyEmails()}>Copy Addresses</button>
          <button className="btn primary" disabled={!result?.rows.length} onClick={() => void saveCsv()}>Save as CSV…</button>
        </div>
        {result && (
          <>
            <div className="stats" aria-label="Export summary">
              <span><b>{result.rows.length}</b> email addresses</span>
              <span className="hint">Left out: {result.optedOut} opted out · {result.noEmail} no email · {result.badEmail.length} not a valid address · {result.duplicates} duplicate</span>
            </div>
            <div className="hint">Anyone marked Marketing Opt Out is never included, even when another record has the same email address.</div>
            {result.badEmail.length > 0 && (
              <div className="warn" style={{ marginTop: 8 }}>
                Fix these on the Contacts tab to include them: {result.badEmail.map((b) => `${b.name} (${b.email})`).join(', ')}
              </div>
            )}
          </>
        )}
      </div>
      {result && result.rows.length > 0 && (
        <table className="data">
          <thead>
            <tr><th>Email</th><th>First</th><th>Last</th><th>Company</th><th>City</th><th>State</th>{salesOn && <th>Rep</th>}<th>Email Changed</th><th>Last Changed</th></tr>
          </thead>
          <tbody>
            {result.rows.slice(0, 500).map((r) => (
              <tr key={r.email}>
                <td>{r.email}</td><td>{r.first_name}</td><td>{r.last_name}</td><td>{r.company}</td><td>{r.city}</td><td>{r.state}</td>{salesOn && <td>{r.sales_rep}</td>}<td>{fmtDate(r.email_changed)}</td><td>{fmtDate(r.last_changed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {result && result.rows.length > 500 && <p className="hint">Showing the first 500; the CSV has all {result.rows.length}.</p>}
    </div>
  );
}
