import { useCallback, useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import { useDataChanged } from '../../ui-shared/dataEvents';
import type { ListRow, MemberRow } from '../../core/lists';
import type { ContactRow } from '../../core/contacts';
import type { TypeRow } from '../../core/types';
import { repLabel, type Salesperson } from '../../core/salespeople';
import { Dialog, fmtDate } from '../fields';
import { reportError, toast } from '../App';
import { useSettings } from '../useSettings';

export const GLOBAL_WARNING = 'Opted out of all marketing: not sent from this list, whatever the list setting';

/** Distribution Lists: named lists filled by hand, with an opt-out for each list on top of Marketing Opt Out. */
export function DistributionListsScreen() {
  const [lists, setLists] = useState<ListRow[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState<'contacts' | 'matching' | null>(null);

  const load = useCallback(() => {
    void api.listLists().then((l) => {
      setLists(l);
      setSelected((s) => (s !== null && l.some((x) => x.id === s) ? s : l[0]?.id ?? null));
    }).catch(reportError);
  }, []);
  useEffect(load, [load]);
  const loadMembers = useCallback(() => {
    if (selected === null) return setMembers([]);
    void api.listMembers(selected, search).then(setMembers).catch(reportError);
  }, [selected, search]);
  useEffect(loadMembers, [loadMembers]);
  useDataChanged(() => { load(); loadMembers(); });

  const run = (p: Promise<unknown>) => void p.catch(reportError);
  const list = lists.find((l) => l.id === selected) ?? null;

  const create = () => run(api.createList(newName).then((id) => { setNewName(''); setSelected(id); }));
  const rename = () => {
    if (!list) return;
    const n = window.prompt('New name for the list:', list.name);
    if (n !== null && n.trim() !== list.name) run(api.renameList(list.id, n));
  };
  const duplicate = () => {
    if (!list) return;
    const n = window.prompt('Name for the copy:', `${list.name} copy`);
    if (n) run(api.duplicateList(list.id, n).then((id) => setSelected(id)));
  };
  const remove = () => {
    if (!list) return;
    if (!window.confirm(`Delete the list ${list.name}? It has ${list.members} member${list.members === 1 ? '' : 's'}. The contacts themselves are not deleted. (Undo can bring the list back.)`)) return;
    run(api.deleteList(list.id));
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) 2.2fr', gap: 12, alignItems: 'start' }}>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Lists</h3>
        <table className="data" aria-label="Lists">
          <thead><tr><th>List</th><th>Members</th><th>Sent to</th></tr></thead>
          <tbody>
            {lists.map((l) => (
              <tr key={l.id} className={`clickable${l.id === selected ? ' selected' : ''}`} aria-selected={l.id === selected} onClick={() => setSelected(l.id)} style={l.id === selected ? { fontWeight: 600 } : undefined}>
                <td>{l.name}</td><td>{l.members}</td><td>{l.active}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {lists.length === 0 && <p className="hint">No lists yet. Type a name below and choose New.</p>}
        <div className="inline" style={{ marginTop: 8 }}>
          <input type="text" placeholder="New list name" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && newName.trim() && create()} aria-label="New list name" />
          <button className="btn" disabled={!newName.trim()} onClick={create}>New</button>
        </div>
        <div className="inline" style={{ marginTop: 8 }}>
          <button className="btn small" disabled={!list} onClick={rename}>Rename</button>
          <button className="btn small" disabled={!list} onClick={duplicate}>Duplicate</button>
          <button className="btn small danger" disabled={!list} onClick={remove}>Delete</button>
        </div>
      </div>

      <div className="panel">
        {!list ? <p className="hint">Choose a list, or create one.</p> : (
          <>
            <h3 style={{ marginTop: 0 }}>{list.name}</h3>
            <div className="stats" aria-label="List summary">
              <span><b>{list.members}</b> members</span>
              <span><b>{list.active}</b> would be sent mail</span>
              {list.optedOut > 0 && <span>{list.optedOut} opted out of this list</span>}
              {list.globalOnly > 0 && <span className="warn">{list.globalOnly} member{list.globalOnly === 1 ? '' : 's'} opted out of all marketing</span>}
            </div>
            <div className="inline" style={{ marginBottom: 8 }}>
              <input type="search" placeholder="Search this list" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search members" />
              <button className="btn" onClick={() => setAdding('contacts')}>Add Contacts…</button>
              <button className="btn" onClick={() => setAdding('matching')}>Add All Matching…</button>
            </div>
            <table className="data" aria-label="Members">
              <thead><tr><th>Company</th><th>Name</th><th>Email</th><th>Added</th><th>Opted out of this list</th><th /></tr></thead>
              <tbody>
                {members.map((m) => {
                  const warn = !!m.marketing_opt_out && !m.opted_out;
                  return (
                    <tr key={m.contact_id}>
                      <td>{m.company}</td><td>{m.name}</td><td>{m.email}</td><td>{fmtDate(m.added_at)}</td>
                      <td>
                        <label className="inline">
                          <input type="checkbox" aria-label={`${m.name || m.company} opted out of ${list.name}`} checked={!!m.opted_out} onChange={(e) => run(api.setListOptOut(list.id, m.contact_id, e.target.checked))} />
                          {m.opted_out && m.opt_out_date ? <span className="hint">{fmtDate(m.opt_out_date)}</span> : null}
                        </label>
                        {warn && <div className="warn" role="note" style={{ fontSize: 12 }}>{GLOBAL_WARNING}</div>}
                      </td>
                      <td><button className="btn small" onClick={() => run(api.removeFromList(list.id, [m.contact_id]))}>Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {members.length === 0 && <p className="hint">{search ? 'No members match.' : 'No members yet. Use Add Contacts… or Add All Matching….'}</p>}
          </>
        )}
      </div>
      {adding === 'contacts' && list && <AddContactsDialog list={list} onClose={() => setAdding(null)} />}
      {adding === 'matching' && list && <AddMatchingDialog list={list} onClose={() => setAdding(null)} />}
    </div>
  );
}

/** Search the contacts and tick the ones to add. */
function AddContactsDialog({ list, onClose }: { list: ListRow; onClose: () => void }) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<ContactRow[]>([]);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => void api.listContacts(search).then((r) => setRows(r.slice(0, 200))).catch(reportError), 150);
    return () => clearTimeout(t);
  }, [search]);
  const toggle = (id: number, on: boolean) => setTicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const add = async () => {
    try {
      const n = await api.addToList(list.id, [...ticked]);
      toast(`${n} contact${n === 1 ? '' : 's'} added to ${list.name}${n < ticked.size ? ` (${ticked.size - n} already in it)` : ''}.`);
      onClose();
    } catch (err) { reportError(err); }
  };
  return (
    <Dialog title={`Add Contacts to ${list.name}`} onClose={onClose} footer={<><span className="hint" style={{ marginRight: 'auto' }}>{ticked.size} ticked</span><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ticked.size} onClick={() => void add()}>Add {ticked.size || ''}</button></>}>
      <input type="search" placeholder="Search company, name, email, city…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search contacts to add" autoFocus />
      <table className="data" style={{ marginTop: 8 }} aria-label="Contacts to add">
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td style={{ width: 24 }}><input type="checkbox" aria-label={`Add ${r.name || r.company}`} checked={ticked.has(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} /></td>
              <td>{r.company}</td><td>{r.name}</td><td>{r.email}</td><td>{r.marketing_opt_out ? <span className="optout">opted out</span> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 200 && <p className="hint">Showing the first 200: search to narrow it down.</p>}
    </Dialog>
  );
}

/** Add every contact a filter picks (a one-time fill: the list does not follow the filter afterwards). */
function AddMatchingDialog({ list, onClose }: { list: ListRow; onClose: () => void }) {
  const salesOn = useSettings()?.sales_territories ?? false;
  const [people, setPeople] = useState<Salesperson[]>([]);
  const [types, setTypes] = useState<TypeRow[]>([]);
  const [f, setF] = useState<{ salesRep: string; state: string; typeId: number | null; since: string; search: string }>({ salesRep: '', state: '', typeId: null, since: '', search: '' });
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => { void api.listSalespeople().then(setPeople); void api.listTypes().then(setTypes); }, []);
  useEffect(() => { void api.countMatching(f).then(setCount).catch(reportError); }, [f]);
  const add = async () => {
    try {
      const n = await api.addMatchingToList(list.id, f);
      toast(`${n} contact${n === 1 ? '' : 's'} added to ${list.name}.`);
      onClose();
    } catch (err) { reportError(err); }
  };
  return (
    <Dialog title={`Add All Matching to ${list.name}`} onClose={onClose} footer={<><span className="hint" style={{ marginRight: 'auto' }}>{count ?? '…'} contacts match</span><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!count} onClick={() => void add()}>Add {count ?? ''}</button></>}>
      <p className="hint">Adds the contacts that match every box you fill in, once. The list does not change when contacts change later.</p>
      <div className="filters">
        {salesOn && (
          <label>Sales rep
            <select aria-label="Sales rep" value={f.salesRep} onChange={(e) => setF({ ...f, salesRep: e.target.value })}>
              <option value="">Any</option>
              {people.map((s) => <option key={s.initials} value={s.initials}>{repLabel(s)}</option>)}
            </select>
          </label>
        )}
        <label>State
          <input type="text" style={{ minWidth: 60, width: 60 }} maxLength={2} value={f.state} onChange={(e) => setF({ ...f, state: e.target.value.toUpperCase() })} aria-label="State" placeholder="Any" />
        </label>
        <label>Type
          <select aria-label="Type" value={f.typeId ?? ''} onChange={(e) => setF({ ...f, typeId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Any</option>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label>Email changed since
          <input type="date" value={f.since} onChange={(e) => setF({ ...f, since: e.target.value })} aria-label="Email changed since" />
        </label>
        <label>Words
          <input type="text" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} aria-label="Words" placeholder="Any" />
        </label>
      </div>
    </Dialog>
  );
}
