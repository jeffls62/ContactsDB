import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../ui-shared/api';
import { useDataChanged } from '../../ui-shared/dataEvents';
import type { Contact, ContactPatch, ContactRow } from '../../core/contacts';
import type { TypeRow } from '../../core/types';
import { repLabel, type Salesperson } from '../../core/salespeople';
import type { AddressResult } from '../../core/address';
import type { Problem } from '../../core/validate';
import { TextField, fmtDate } from '../fields';
import { reportError, toast } from '../App';
import { useSettings } from '../useSettings';
import { SignatureDialog } from './SignatureDialog';
import { AddToListDialog } from '../dialogs/AddToListDialog';
import type { ListRow, ContactListRow } from '../../core/lists';
import { GLOBAL_WARNING } from './DistributionListsScreen';

const SOURCE_LABEL: Record<string, string> = { access: 'imported', import: 'imported', census: 'from the street address (Census)', zip: 'from the ZIP code', manual: 'typed in' };

/** Fields whose value is checked before saving (the rules are in src/core/validate.ts). */
const CHECKED = new Set(['email', 'cell_phone', 'office_phone', 'other_phone', 'office_ext', 'zip', 'state']);

/** Asks before saving a value that breaks a rule. True = save it. */
async function confirmValue(patch: ContactPatch): Promise<boolean> {
  if (!Object.keys(patch).some((k) => CHECKED.has(k))) return true;
  const problems = await api.checkValues(patch);
  if (problems.length === 0) return true;
  return window.confirm(`${problems.map((p) => p.message).join('\n')}\n\nSave it anyway?\n(OK = save as typed, Cancel = go back and fix it)`);
}

export function ContactsScreen({ openId, onOpened }: { openId?: number | null; onOpened?: () => void } = {}) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<ContactRow[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const [types, setTypes] = useState<TypeRow[]>([]);
  const [people, setPeople] = useState<Salesperson[]>([]);
  const salesOn = useSettings()?.sales_territories ?? false;
  const [sigOpen, setSigOpen] = useState(false);
  const [allLists, setAllLists] = useState<ListRow[]>([]);
  const [memberships, setMemberships] = useState<ContactListRow[]>([]);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [addToList, setAddToList] = useState(false);
  const [address, setAddress] = useState<AddressResult | null>(null);
  const [checking, setChecking] = useState(false);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const loadList = useCallback(() => void api.listContacts(search).then(setRows).catch(reportError), [search]);
  useEffect(() => {
    const t = setTimeout(loadList, 150);
    return () => clearTimeout(t);
  }, [loadList]);
  useEffect(() => {
    void api.listTypes().then(setTypes);
  }, []);
  const loadPeople = useCallback(() => void api.listSalespeople().then(setPeople), []);
  useEffect(loadPeople, [loadPeople]);

  const loadContact = useCallback((id: number | null) => {
    if (id === null) return setContact(null);
    api.getContact(id).then(setContact).catch(() => {
      setContact(null);
      setSelected(null);
    });
  }, []);
  useEffect(() => {
    loadContact(selected);
    setAddress(null);
  }, [selected, loadContact]);

  const loadLists = useCallback(() => {
    void api.listLists().then(setAllLists).catch(() => {});
    if (selected !== null) void api.contactLists(selected).then(setMemberships).catch(() => setMemberships([]));
    else setMemberships([]);
  }, [selected]);
  useEffect(loadLists, [loadLists]);

  useDataChanged((c) => {
    loadList();
    loadLists();
    if (c.external) loadPeople();
    if (c.external) {
      if (c.focus?.contactId) setSelected(c.focus.contactId);
      loadContact(c.focus?.contactId ?? selected);
    }
  });

  // Ctrl+F = search, Ctrl+N = new contact, Ctrl+D = copy to new contact
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'f') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (k === 'd' && selected) {
        e.preventDefault();
        void copy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const open = (c: Contact, focusName = true) => {
    setSearch('');
    setSelected(c.id);
    setContact(c);
    if (focusName) setTimeout(() => firstNameRef.current?.focus(), 50);
  };

  const [problems, setProblems] = useState<Problem[]>([]);
  useEffect(() => {
    if (!contact) return setProblems([]);
    void api.contactProblems(contact.id).then(setProblems).catch(() => setProblems([]));
  }, [contact]);
  const problemFor = (...fields: string[]) => problems.filter((p) => fields.includes(p.field)).map((p) => p.message).join(' ');
  /** Outline and tooltip for a field with a problem */
  const mark = (...fields: string[]) => {
    const m = problemFor(...fields);
    return m ? { className: 'problem', title: m } : {};
  };

  // Opened from the Check Data screen
  useEffect(() => {
    if (openId) {
      setSearch('');
      setSelected(openId);
      onOpened?.();
    }
  }, [openId, onOpened]);

  const save = async (patch: ContactPatch) => {
    if (!contact) return;
    try {
      const c = await api.updateContact(contact.id, patch);
      setContact(c);
      return c;
    } catch (err) {
      reportError(err);
    }
  };

  /** Saves one field and returns its value as stored (so the box shows the cleaned-up value). */
  const saveField = (f: keyof ContactPatch) => async (v: string) => {
    if (!(await confirmValue({ [f]: v }))) return false;
    return (await save({ [f]: v }))?.[f as keyof Contact] as string | undefined;
  };

  const copy = async () => {
    if (!contact) return;
    try {
      const c = await api.copyContact(contact.id);
      open(c);
      toast(`New contact at ${c.company || 'the same company'}: type the name, phone and email.`);
    } catch (err) {
      reportError(err);
    }
  };

  const remove = async () => {
    if (!contact) return;
    if (!window.confirm(`Delete ${contact.name || contact.company || 'this contact'}? (Undo can bring it back.)`)) return;
    try {
      await api.deleteContact(contact.id);
      const i = rows.findIndex((r) => r.id === contact.id);
      const next = rows[i + 1] ?? rows[i - 1];
      setSelected(next ? next.id : null);
    } catch (err) {
      reportError(err);
    }
  };

  /** Looks up the county from the address; a Census match is used at once (Undo reverses it). */
  const checkAddress = async (c: Contact | undefined = contact ?? undefined, auto = false) => {
    if (!c) return;
    if (!c.street || !(c.zip || (c.city && c.state))) {
      if (!auto) toast('Enter the street and the ZIP code first.', true);
      return;
    }
    setChecking(true);
    try {
      const r = await api.lookupAddress({ street: c.street, city: c.city, state: c.state, zip: c.zip });
      setAddress(r);
      if (r.source === 'census') await applyAddress(r, c, r.salesRep);
    } catch (err) {
      reportError(err);
    } finally {
      setChecking(false);
    }
  };

  const applyAddress = async (r: AddressResult, c: Contact, rep: string) => {
    const patch: ContactPatch = { county: r.county, county_source: r.source === 'census' ? 'census' : 'zip' };
    if (r.city) patch.city = r.city;
    if (r.state) patch.state = r.state;
    if (r.zip) patch.zip = r.zip;
    if (rep) patch.sales_rep = rep;
    const changed = Object.entries(patch).filter(([k, v]) => (c as unknown as Record<string, unknown>)[k] !== v && k !== 'county_source');
    if (changed.length === 0) return;
    const updated = await api.updateContact(c.id, patch);
    setContact(updated);
  };

  const saveAddressField = async (patch: ContactPatch) => {
    if (!(await confirmValue(patch))) return false;
    const c = await save(patch);
    if (c) void checkAddress(c, true);
    return (c as unknown as Record<string, string> | undefined)?.[Object.keys(patch)[0]];
  };

  /** Turning Marketing Opt Out off makes every list whose own opt-out is off start sending, so those lists are named first. */
  const setGlobalOptOut = async (on: boolean) => {
    if (!contact) return;
    if (!on) {
      const names = await api.listsThatWouldSend(contact.id);
      if (names.length && !window.confirm(`Turning off Marketing Opt Out means this contact will be sent mail from: ${names.join(', ')}.\n\nTurn it off?`)) return;
    }
    await save({ marketing_opt_out: on ? 1 : 0 });
  };

  const setMember = (listId: number, on: boolean) => {
    if (!contact) return;
    const ids = memberships.map((m) => m.list_id).filter((id) => id !== listId);
    if (on) ids.push(listId);
    void api.setContactLists(contact.id, ids).catch(reportError);
  };

  const toggleType = (id: number, on: boolean) => {
    if (!contact) return;
    const ids = on ? [...contact.type_ids, id] : contact.type_ids.filter((t) => t !== id);
    void save({ type_ids: ids });
  };

  const c = contact;
  return (
    <div className="contacts">
      <section className="list-pane">
        <div className="search">
          <input
            ref={searchRef}
            type="search"
            placeholder="Search company, name, email, city, phone… (Ctrl+F)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search contacts"
          />
          <div className="count">
            {rows.length.toLocaleString()} contact{rows.length === 1 ? '' : 's'}
            {ticked.size > 0 && (
              <>
                {' · '}{ticked.size} selected{' '}
                <button className="btn small" onClick={() => setAddToList(true)}>Add to List…</button>{' '}
                <button className="btn small" onClick={() => setTicked(new Set())}>Clear</button>
              </>
            )}
            {rows.length > 0 && ticked.size === 0 && <> <button className="btn small" onClick={() => setTicked(new Set(rows.map((r) => r.id)))} title="Select every contact shown">Select all shown</button></>}
          </div>
        </div>
        <div className="list" role="listbox" aria-label="Contacts">
          {rows.map((r) => (
            <div key={r.id} role="option" aria-selected={r.id === selected} className={`row${r.id === selected ? ' selected' : ''}`} onClick={() => setSelected(r.id)}>
              <div className="company">
                <input type="checkbox" aria-label={`Select ${r.name || r.company || 'contact'}`} checked={ticked.has(r.id)} onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setTicked((t) => { const n = new Set(t); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} style={{ marginRight: 6 }} />
                {r.company || '(no company)'}
              </div>
              <div className="sub">
                <span>{r.name}{r.marketing_opt_out ? <span className="optout"> · opted out</span> : null}</span>
                <span>{[r.city, r.state].filter(Boolean).join(', ')}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="detail">
        <div className="toolbar">
          <button className="btn primary" onClick={() => setSigOpen(true)} title="Paste an email signature to fill in a contact">
            Paste Signature…
          </button>
          <button className="btn" onClick={() => void api.createContact({}).then((n) => open(n)).catch(reportError)}>
            New Contact
          </button>
          <button className="btn" disabled={!c} onClick={() => void copy()} title="New contact at the same company and address (Ctrl+D)">
            Copy to New Contact
          </button>
          <span className="spacer" />
          <button className="btn danger" disabled={!c} onClick={() => void remove()}>
            Delete
          </button>
        </div>

        {!c ? (
          <div className="empty">Choose a contact on the left, or paste a signature to add one.</div>
        ) : (
          <div key={c.id}>
            {problems.length > 0 && (
              <div className="warn problems" role="note" aria-label="Things to check">
                <b>{problems.length === 1 ? '1 thing' : `${problems.length} things`} to check on this contact</b> (outlined in red):
                <ul>{problems.map((p, i) => <li key={i}>{p.message}</li>)}</ul>
              </div>
            )}
            <fieldset>
              <legend>Person</legend>
              <div className="grid">
                <label htmlFor="f-first">First Name</label>
                <TextField id="f-first" ref={firstNameRef} value={c.first_name} onSave={saveField('first_name')} />
                <label htmlFor="f-last">Last Name</label>
                <TextField id="f-last" value={c.last_name} onSave={saveField('last_name')} />
                <label htmlFor="f-name">Full Name</label>
                <TextField id="f-name" value={c.name} onSave={saveField('name')} title="As it is shown, e.g. with a middle initial or PE" />
                <label htmlFor="f-title">Title</label>
                <TextField id="f-title" value={c.title} onSave={saveField('title')} />
                <label htmlFor="f-email">Email</label>
                <div className="inline">
                  <TextField id="f-email" value={c.email} onSave={saveField('email')} {...mark('email')} />
                  {c.email && <a className="btn small" href={`mailto:${c.email}`}>✉</a>}
                </div>
                <label htmlFor="f-cell">Cell Phone</label>
                <TextField id="f-cell" value={c.cell_phone} onSave={saveField('cell_phone')} {...mark('cell_phone')} />
                <label htmlFor="f-office">Office Phone</label>
                <div className="inline">
                  <TextField id="f-office" value={c.office_phone} onSave={saveField('office_phone')} {...mark('office_phone')} />
                  <span className="hint">Ext</span>
                  <TextField id="f-ext" aria-label="Office Phone Ext" value={c.office_ext} onSave={saveField('office_ext')} {...mark('office_ext')} className={`ext${problemFor('office_ext') ? ' problem' : ''}`} />
                </div>
                <label htmlFor="f-other">Other Phone</label>
                <TextField id="f-other" value={c.other_phone} onSave={saveField('other_phone')} {...mark('other_phone')} />
              </div>
            </fieldset>

            <fieldset>
              <legend>Company and Address</legend>
              <div className="grid">
                <label htmlFor="f-company">Company</label>
                <TextField id="f-company" value={c.company} onSave={saveField('company')} />
                <label htmlFor="f-web">Web Site</label>
                <div className="inline">
                  <TextField id="f-web" value={c.website} onSave={saveField('website')} />
                  {c.website && <a className="btn small" href={/^https?:/i.test(c.website) ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer">↗</a>}
                </div>
                <label htmlFor="f-street">Street Address</label>
                <div className="span3 inline">
                  <TextField id="f-street" value={c.street} onSave={(v) => saveAddressField({ street: v })} />
                  <button className="btn" disabled={checking} onClick={() => void checkAddress()} title="Look up the county (and sales rep) from the street address">
                    {checking ? 'Checking…' : 'Check Address'}
                  </button>
                </div>
                <label htmlFor="f-city">City</label>
                <TextField id="f-city" value={c.city} onSave={saveField('city')} />
                <label htmlFor="f-state">State / ZIP</label>
                <div className="inline">
                  <TextField id="f-state" value={c.state} onSave={saveField('state')} maxLength={2} {...mark('state')} className={`ext${problemFor('state') ? ' problem' : ''}`} />
                  <TextField id="f-zip" aria-label="ZIP" value={c.zip} onSave={(v) => saveAddressField({ zip: v })} {...mark('zip')} />
                </div>
                <label htmlFor="f-county">County</label>
                <div className="inline">
                  <TextField id="f-county" value={c.county} onSave={saveField('county')} {...mark('county')} />
                  {c.county_source && <span className="hint">{SOURCE_LABEL[c.county_source] ?? ''}</span>}
                </div>
                {salesOn && <><label htmlFor="f-rep">Sales Rep</label>
                <select id="f-rep" {...mark('sales_rep')} value={c.sales_rep} onChange={(e) => void save({ sales_rep: e.target.value })}>
                  <option value="">—</option>
                  {people.filter((s) => s.active || s.initials === c.sales_rep).map((s) => (
                    <option key={s.initials} value={s.initials}>{repLabel(s)}{s.active ? '' : ' (inactive)'}</option>
                  ))}
                </select></>}
              </div>
              {address && <AddressNote r={address} contact={c} onUse={(rep) => void applyAddress(address, c, rep).then(() => setAddress(null)).catch(reportError)} onClose={() => setAddress(null)} />}
            </fieldset>

            <fieldset>
              <legend>Types</legend>
              <div className="types">
                {types.map((t) => (
                  <label key={t.id}>
                    <input type="checkbox" checked={c.type_ids.includes(t.id)} onChange={(e) => toggleType(t.id, e.target.checked)} />
                    {t.name}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>Lists</legend>
              {allLists.length === 0 ? <p className="hint">No distribution lists yet (see the Distribution Lists tab).</p> : (
                <div className="types" aria-label="Lists">
                  {allLists.map((l) => {
                    const m = memberships.find((x) => x.list_id === l.id);
                    return (
                      <div key={l.id}>
                        <label>
                          <input type="checkbox" aria-label={`In list ${l.name}`} checked={!!m} onChange={(e) => setMember(l.id, e.target.checked)} />
                          {l.name}
                        </label>
                        {m && (
                          <label className="inline" style={{ marginLeft: 22 }}>
                            <input type="checkbox" aria-label={`Opted out of ${l.name}`} checked={!!m.opted_out} onChange={(e) => void api.setListOptOut(l.id, c.id, e.target.checked).catch(reportError)} />
                            <span className="hint">Opted out of this list</span>
                          </label>
                        )}
                        {m && !m.opted_out && !!c.marketing_opt_out && <div className="warn" role="note" style={{ fontSize: 12, marginLeft: 22 }}>{GLOBAL_WARNING}</div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </fieldset>

            <fieldset>
              <legend>Mailing and Notes</legend>
              <div className="grid">
                <label htmlFor="f-optout">Marketing Opt Out</label>
                <div className="span3 inline">
                  <input id="f-optout" type="checkbox" checked={!!c.marketing_opt_out} onChange={(e) => void setGlobalOptOut(e.target.checked)} />
                  <span className="hint">
                    {c.marketing_opt_out ? `Never included in email exports${c.opt_out_date ? ` (opted out ${fmtDate(c.opt_out_date)})` : ''}.` : 'Tick if they asked not to get email blasts.'}
                  </span>
                </div>
                <label htmlFor="f-emailchanged">Email Changed</label>
                <div className="span3 inline">
                  <input id="f-emailchanged" type="date" value={c.email_changed ?? ''} onChange={(e) => e.target.value && void save({ email_changed: e.target.value })} style={{ width: 150, flex: 'none' }} />
                  <span className="hint">Set to today when the email address changes. The email export uses this date.</span>
                </div>
                <label>Last Changed</label>
                <div className="span3 inline">
                  <span id="f-lastchanged" aria-label="Last Changed" style={{ width: 150, padding: '0 6px' }}>{fmtDate(c.last_changed) || '—'}</span>
                  <span className="hint">Set to today when anything on the contact changes.</span>
                </div>
                <label htmlFor="f-notes">Notes</label>
                <div className="span3">
                  <TextField id="f-notes" multiline aria-label="Notes" value={c.notes} onSave={saveField('notes')} />
                </div>
              </div>
            </fieldset>
          </div>
        )}
      </section>

      {addToList && <AddToListDialog contactIds={[...ticked]} onClose={() => setAddToList(false)} onDone={() => setTicked(new Set())} />}
      {sigOpen && (
        <SignatureDialog
          selected={c}
          types={types}
          onClose={() => setSigOpen(false)}
          onDone={(saved) => {
            setSigOpen(false);
            open(saved, false);
          }}
        />
      )}
    </div>
  );
}

function AddressNote({ r, contact, onUse, onClose }: { r: AddressResult; contact: Contact; onUse: (rep: string) => void; onClose: () => void }) {
  const multi = /covered by (.*): choose one/.exec(r.repNote)?.[1]?.split(' and ') ?? [];
  const [rep, setRep] = useState(r.salesRep || multi[0] || '');
  if (r.source === 'census') {
    return (
      <div className="ok" style={{ marginTop: 8 }} role="status">
        ✓ {r.message}. County: <b>{r.county}</b>{r.salesRep ? <> · Sales rep: <b>{r.salesRep}</b></> : null}
        {r.repNote && (
          <div className="warn" style={{ marginTop: 6 }}>
            {r.repNote}{' '}
            {multi.length > 0 && (
              <>
                <select value={rep} onChange={(e) => setRep(e.target.value)} style={{ width: 'auto' }} aria-label="Choose sales rep">
                  {multi.map((m) => <option key={m}>{m}</option>)}
                </select>{' '}
                <button className="btn small" onClick={() => onUse(rep)}>Use {rep}</button>
              </>
            )}
          </div>
        )}{' '}
        <button className="btn small" onClick={onClose}>OK</button>
      </div>
    );
  }
  return (
    <div className="warn" style={{ marginTop: 8 }} role="status">
      {r.message}
      {r.source === 'zip' && (
        <div style={{ marginTop: 6 }}>
          County <b>{r.county}</b>{r.salesRep ? <>, sales rep <b>{r.salesRep}</b></> : null}{' '}
          {r.county.toLowerCase() !== contact.county.toLowerCase() || r.salesRep !== contact.sales_rep ? (
            <button className="btn small" onClick={() => onUse(r.salesRep)}>Use these</button>
          ) : (
            <span className="hint">(already filled in)</span>
          )}
        </div>
      )}{' '}
      <button className="btn small" onClick={onClose}>Close</button>
    </div>
  );
}
