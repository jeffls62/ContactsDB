import { useCallback, useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import { useDataChanged } from '../../ui-shared/dataEvents';
import type { TypeRow } from '../../core/types';
import type { TerritoryRow } from '../../core/territories';
import { repLabel, type Salesperson } from '../../core/salespeople';
import { useSettings } from '../useSettings';
import { TextField } from '../fields';
import { openDialog, reportError, toast } from '../App';
import { downloadFile } from '../download';

export function ListsScreen() {
  const [types, setTypes] = useState<TypeRow[]>([]);
  const [newType, setNewType] = useState('');
  const [search, setSearch] = useState('');
  const [terr, setTerr] = useState<TerritoryRow[]>([]);
  const [people, setPeople] = useState<Salesperson[]>([]);
  const [newInitials, setNewInitials] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');

  const load = useCallback(() => {
    void api.listTypes().then(setTypes);
    void api.listTerritories(search).then(setTerr);
    void api.listSalespeople().then(setPeople);
  }, [search]);
  useEffect(load, [load]);
  useDataChanged(load);

  const run = (p: Promise<unknown>) => void p.catch(reportError);
  const salesOn = useSettings()?.sales_territories ?? false;

  const [zip, setZip] = useState('');
  const [state, setState] = useState('');
  const [county, setCounty] = useState('');
  const [rep, setRep] = useState('');

  const addCounty = () =>
    run(api.addTerritory({ zip, state, county, sales_rep: rep }).then(() => { setZip(''); setCounty(''); toast('County added.'); }));
  const removeCounty = (t: TerritoryRow) => {
    if (!window.confirm(`Delete ${t.county} County, ${t.state} from the territory list? (Undo can bring it back.)`)) return;
    run(api.deleteCounty(t.state, t.county).then((n) => toast(`${t.county} County, ${t.state} deleted (${n} row${n === 1 ? '' : 's'}).`)));
  };
  const exportTerritories = (format: 'csv' | 'xlsx') => run(api.exportTerritories(format).then(downloadFile));

  return (
    <div style={salesOn ? { display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) 1.4fr', gap: 12, alignItems: 'start' } : { maxWidth: 560 }}>
      <div>
      {salesOn && (
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Salespeople</h3>
        <p className="hint">Initials, and optionally a name and email. The Sales Rep boxes offer active salespeople only. Untick Active when someone leaves: their contacts and counties keep their initials.</p>
        <table className="data" aria-label="Salespeople">
          <thead><tr><th>Initials</th><th>Name</th><th>Email</th><th>Active</th><th>Contacts</th><th>Counties</th><th /></tr></thead>
          <tbody>
            {people.map((s) => (
              <tr key={s.initials}>
                <td><b>{s.initials}</b></td>
                <td><TextField aria-label={`${s.initials} name`} value={s.name} onSave={(v) => run(api.setSalespersonDetails(s.initials, { name: v }))} /></td>
                <td><TextField aria-label={`${s.initials} email`} value={s.email} onSave={async (v) => { try { await api.setSalespersonDetails(s.initials, { email: v }); } catch (err) { reportError(err); return false; } }} /></td>
                <td><input type="checkbox" aria-label={`${s.initials} active`} checked={!!s.active} onChange={(e) => run(api.setSalespersonActive(s.initials, e.target.checked))} /></td>
                <td>{s.contacts}</td>
                <td>{s.counties}</td>
                <td>{s.contacts === 0 && s.counties === 0 && <button className="btn small" onClick={() => run(api.deleteSalesperson(s.initials))}>Delete</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="inline" style={{ marginTop: 8 }}>
          <input type="text" className="ext" placeholder="Initials" maxLength={5} value={newInitials} onChange={(e) => setNewInitials(e.target.value.toUpperCase())} aria-label="New salesperson initials" />
          <input type="text" placeholder="Name (optional)" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="New salesperson name" />
          <input type="text" placeholder="Email (optional)" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} aria-label="New salesperson email" />
          <button className="btn" disabled={!newInitials.trim()} onClick={() => run(api.addSalesperson(newInitials, newName, newEmail).then(() => { setNewInitials(''); setNewName(''); setNewEmail(''); }))}>Add</button>
        </div>
      </div>
      )}
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Types</h3>
        <table className="data">
          <thead><tr><th>Type</th><th>Contacts</th><th /></tr></thead>
          <tbody>
            {types.map((t) => (
              <tr key={t.id}>
                <td><TextField aria-label={`Type ${t.name}`} value={t.name} onSave={(v) => run(api.renameType(t.id, v))} /></td>
                <td>{t.used}</td>
                <td><button className="btn small" disabled={t.used > 0} title={t.used ? 'Used by contacts' : 'Delete'} onClick={() => run(api.deleteType(t.id))}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="inline" style={{ marginTop: 8 }}>
          <input type="text" placeholder="New type" value={newType} onChange={(e) => setNewType(e.target.value)} aria-label="New type" />
          <button className="btn" disabled={!newType.trim()} onClick={() => run(api.addType(newType).then(() => setNewType('')))}>Add</button>
        </div>
      </div>
      </div>
      {salesOn && (
      <div className="panel">
        <div className="inline" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>Sales Rep by County</h3>
          <span className="inline">
            <button className="btn small" onClick={() => openDialog('import-territories')}>Import…</button>
            <button className="btn small" onClick={() => exportTerritories('xlsx')}>Export Excel</button>
            <button className="btn small" onClick={() => exportTerritories('csv')}>Export CSV</button>
          </span>
        </div>
        <p className="hint">The county decides the sales rep. Search by ZIP, county, state or rep. Changing the rep on a row changes it for every ZIP in that county.</p>
        <input type="search" placeholder="ZIP, county, state or rep" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search territories" />
        <table className="data" style={{ marginTop: 8 }}>
          <thead><tr><th>ZIP</th><th>State</th><th>County</th><th>Sales Rep</th><th /></tr></thead>
          <tbody>
            {terr.map((t) => (
              <tr key={t.id}>
                <td>{t.zip}</td><td>{t.state}</td><td>{t.county}</td>
                <td>
                  <select aria-label={`Rep for ${t.county}`} value={t.sales_rep} onChange={(e) => { const v = e.target.value; run(api.setCountyRep(t.state, t.county, v).then((n) => toast(`${t.county} County, ${t.state}: ${n} ZIP codes now ${v || 'no rep'}.`))); }}>
                    <option value="">—</option>
                    {people.filter((s) => s.active || s.initials === t.sales_rep).map((s) => <option key={s.initials} value={s.initials}>{repLabel(s)}</option>)}
                  </select>
                </td>
                <td><button className="btn small" aria-label={`Delete ${t.county} County, ${t.state}`} onClick={() => removeCounty(t)}>Delete county</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {terr.length === 500 && <p className="hint">Showing the first 500: search to narrow it down.</p>}
        <h4>Add a county</h4>
        <div className="inline">
          <input type="text" className="ext" placeholder="State" maxLength={2} value={state} onChange={(e) => setState(e.target.value.toUpperCase())} aria-label="New county state" />
          <input type="text" placeholder="County" value={county} onChange={(e) => setCounty(e.target.value)} aria-label="New county name" />
          <input type="text" placeholder="ZIP (optional)" maxLength={5} value={zip} onChange={(e) => setZip(e.target.value)} aria-label="New county ZIP" style={{ maxWidth: 110 }} />
          <select aria-label="New county rep" value={rep} onChange={(e) => setRep(e.target.value)}>
            <option value="">— no rep</option>
            {people.filter((s) => s.active).map((s) => <option key={s.initials} value={s.initials}>{repLabel(s)}</option>)}
          </select>
          <button className="btn" disabled={!state.trim() || !county.trim()} onClick={addCounty}>Add</button>
        </div>
      </div>
      )}
    </div>
  );
}
