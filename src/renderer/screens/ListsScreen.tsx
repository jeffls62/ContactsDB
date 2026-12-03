import { useCallback, useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import { useDataChanged } from '../../ui-shared/dataEvents';
import type { TypeRow } from '../../core/types';
import type { TerritoryRow } from '../../core/territories';
import type { Salesperson } from '../../core/salespeople';
import { TextField } from '../fields';
import { reportError, toast } from '../App';

export function ListsScreen() {
  const [types, setTypes] = useState<TypeRow[]>([]);
  const [newType, setNewType] = useState('');
  const [search, setSearch] = useState('');
  const [terr, setTerr] = useState<TerritoryRow[]>([]);
  const [people, setPeople] = useState<Salesperson[]>([]);
  const [newInitials, setNewInitials] = useState('');

  const load = useCallback(() => {
    void api.listTypes().then(setTypes);
    void api.listTerritories(search).then(setTerr);
    void api.listSalespeople().then(setPeople);
  }, [search]);
  useEffect(load, [load]);
  useDataChanged(load);

  const run = (p: Promise<unknown>) => void p.catch(reportError);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) 1.4fr', gap: 12, alignItems: 'start' }}>
      <div>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Salespeople</h3>
        <p className="hint">Initials only. The Sales Rep boxes offer active salespeople only. Untick Active when someone leaves: their contacts and counties keep their initials.</p>
        <table className="data" aria-label="Salespeople">
          <thead><tr><th>Initials</th><th>Active</th><th>Contacts</th><th>Counties</th><th /></tr></thead>
          <tbody>
            {people.map((s) => (
              <tr key={s.initials}>
                <td><b>{s.initials}</b></td>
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
          <button className="btn" disabled={!newInitials.trim()} onClick={() => run(api.addSalesperson(newInitials).then(() => setNewInitials('')))}>Add</button>
        </div>
      </div>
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
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Sales Rep by County</h3>
        <p className="hint">The county decides the sales rep. Search by ZIP, county, state or rep. Changing the rep on a row changes it for every ZIP in that county.</p>
        <input type="search" placeholder="ZIP, county, state or rep" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search territories" />
        <table className="data" style={{ marginTop: 8 }}>
          <thead><tr><th>ZIP</th><th>State</th><th>County</th><th>Sales Rep</th></tr></thead>
          <tbody>
            {terr.map((t) => (
              <tr key={t.id}>
                <td>{t.zip}</td><td>{t.state}</td><td>{t.county}</td>
                <td>
                  <select aria-label={`Rep for ${t.county}`} value={t.sales_rep} onChange={(e) => { const v = e.target.value; run(api.setCountyRep(t.state, t.county, v).then((n) => toast(`${t.county} County, ${t.state}: ${n} ZIP codes now ${v || 'no rep'}.`))); }}>
                    <option value="">—</option>
                    {people.filter((s) => s.active || s.initials === t.sales_rep).map((s) => <option key={s.initials} value={s.initials}>{s.initials}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {terr.length === 500 && <p className="hint">Showing the first 500: search to narrow it down.</p>}
      </div>
    </div>
  );
}
