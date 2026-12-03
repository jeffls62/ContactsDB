import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../ui-shared/api';
import type { Contact, ContactPatch } from '../../core/contacts';
import type { ParsedSignature } from '../../core/signature';
import type { TypeRow } from '../../core/types';
import { Dialog } from '../fields';
import { reportError, toast } from '../App';

type Field = Exclude<keyof ParsedSignature, 'unused'>;
const FIELDS: [Field, string][] = [
  ['first_name', 'First Name'], ['last_name', 'Last Name'], ['name', 'Full Name'], ['title', 'Title'],
  ['email', 'Email'], ['cell_phone', 'Cell Phone'], ['office_phone', 'Office Phone'], ['office_ext', 'Ext'],
  ['other_phone', 'Other Phone'], ['company', 'Company'], ['website', 'Web Site'], ['street', 'Street Address'],
  ['city', 'City'], ['state', 'State'], ['zip', 'ZIP'],
];
const FROM_MATCH = ['company', 'website', 'street', 'city', 'state', 'zip'] as const;

/**
 * Paste an email signature: the fields fill in as you paste, you correct anything that's wrong, then
 * add it as a new contact (or update the selected one). When another contact at the same company is
 * found (same email domain or company name), its address, county, sales rep and types fill the gaps.
 */
export function SignatureDialog({ selected, types, onClose, onDone }: {
  selected: Contact | null; types: TypeRow[]; onClose: () => void; onDone: (c: Contact) => void;
}) {
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ParsedSignature | null>(null);
  const [edits, setEdits] = useState<Partial<Record<Field, string>>>({});
  const [match, setMatch] = useState<Contact | null>(null);
  const [useMatch, setUseMatch] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  /** A signature that is a picture: enlarge it (OCR reads small text badly), read the text, put it in the box. */
  const readPicture = async (file: Blob) => {
    setReading(true);
    try {
      const dataUrl = await enlarge(file);
      const found = await api.readSignatureImage(dataUrl);
      if (!found.trim()) toast('No text could be read from that picture.', true);
      else setText((t) => (t.trim() ? `${t.trim()}\n${found}` : found));
    } catch (err) {
      reportError(err);
    } finally {
      setReading(false);
    }
  };

  useEffect(() => {
    if (!text.trim()) {
      setParsed(null);
      setMatch(null);
      return;
    }
    const t = setTimeout(() => {
      void api.parseSignature(text).then(async (p) => {
        setParsed(p);
        setEdits({});
        setMatch(await api.companyMatch(p.company, p.email));
      }).catch(reportError);
    }, 200);
    return () => clearTimeout(t);
  }, [text]);

  /** The values that will be saved: what was read, corrected by hand, gaps filled from the matching contact. */
  const values = useMemo(() => {
    const v: Partial<Record<Field, string>> = {};
    const filled = new Set<Field>();
    for (const [f] of FIELDS) v[f] = edits[f] ?? parsed?.[f] ?? '';
    if (match && useMatch) {
      // The company name as it is already spelled in the list (a name guessed from the email domain is replaced)
      const guessed = parsed && !edits.company && parsed.email && parsed.company && !text.includes(parsed.company);
      if (guessed || !v.company) {
        v.company = match.company;
        filled.add('company');
      }
      // Address: only when the signature has none of it (never mix two addresses)
      const sigHasAddress = ['street', 'city', 'zip'].some((f) => (v as Record<string, string>)[f]);
      for (const f of FROM_MATCH) {
        if (f === 'company') continue;
        if (f === 'website' ? !v.website : !sigHasAddress) {
          if (match[f]) {
            v[f] = match[f];
            filled.add(f);
          }
        }
      }
    }
    return { v, filled };
  }, [parsed, edits, match, useMatch, text]);

  const sameAddressAsMatch = !!match && useMatch && (values.v.zip ?? '') === match.zip && (values.v.street ?? '').toLowerCase() === match.street.toLowerCase();

  const patch = (): ContactPatch => {
    const p: ContactPatch = {};
    for (const [f] of FIELDS) {
      const val = values.v[f]?.trim();
      if (val) (p as Record<string, string>)[f] = val;
    }
    if (sameAddressAsMatch && match) {
      if (match.county) {
        p.county = match.county;
        p.county_source = match.county_source;
      }
      if (match.sales_rep) p.sales_rep = match.sales_rep;
      if (match.type_ids.length) p.type_ids = match.type_ids;
    }
    return p;
  };

  /** Asks before saving values that break a rule (a phone missing a digit, an email with a space…). */
  const confirmPatch = async (p: ContactPatch) => {
    const problems = await api.checkValues(p);
    return problems.length === 0 || window.confirm(`${problems.map((x) => x.message).join('\n')}\n\nSave anyway?\n(OK = save as shown, Cancel = go back and correct the fields)`);
  };

  const addNew = async () => {
    if (!(await confirmPatch(patch()))) return;
    setBusy(true);
    try {
      let c = await api.createContact(patch());
      // A new address (not copied from the matching contact): look up county and sales rep
      if (c.street && c.zip && !c.county) {
        const r = await api.lookupAddress({ street: c.street, city: c.city, state: c.state, zip: c.zip });
        if (r.source !== 'none' && r.county) {
          c = await api.updateContact(c.id, { county: r.county, county_source: r.source, ...(r.salesRep ? { sales_rep: r.salesRep } : {}), ...(r.source === 'census' ? { city: r.city, state: r.state } : {}) });
          if (r.source === 'zip' || r.repNote) toast(`${r.source === 'zip' ? 'County taken from the ZIP code: check it. ' : ''}${r.repNote}`, !!r.repNote);
        }
      }
      onDone(c);
      toast(`Added ${c.name || c.company}.`);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const updateSelected = async () => {
    if (!selected) return;
    const p = patch();
    delete p.type_ids;
    const changes = Object.entries(p).filter(([k, v]) => (selected as unknown as Record<string, unknown>)[k] !== v);
    if (changes.length === 0) return toast('Nothing new in this signature.');
    const list = changes.map(([k, v]) => `${FIELDS.find(([f]) => f === k)?.[1] ?? k}: ${(selected as unknown as Record<string, string>)[k] || '(empty)'} → ${v}`).join('\n');
    if (!window.confirm(`Update ${selected.name || selected.company}?\n\n${list}`)) return;
    if (!(await confirmPatch(Object.fromEntries(changes)))) return;
    setBusy(true);
    try {
      onDone(await api.updateContact(selected.id, Object.fromEntries(changes)));
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const typeNames = match?.type_ids.map((id) => types.find((t) => t.id === id)?.name).filter(Boolean).join(', ');
  const canSave = !!parsed && FIELDS.some(([f]) => values.v[f]?.trim());

  return (
    <Dialog
      title="Paste Signature"
      onClose={onClose}
      footer={
        <>
          <span className="hint">Yellow = filled in from {match ? match.name || 'another contact' : 'another contact'} at the same company.</span>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>Cancel</button>
          {selected && (
            <button className="btn" disabled={!canSave || busy} onClick={() => void updateSelected()} title="Put these details on the contact that is open now">
              Update {selected.name || 'Selected Contact'}
            </button>
          )}
          <button className="btn primary" disabled={!canSave || busy} onClick={() => void addNew()}>
            Add as New Contact
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) 1.3fr', gap: 14 }}>
        <div>
          <textarea
            className="sig-input"
            autoFocus
            placeholder={'Copy the signature from the email (name, title, company, phones, address…) and paste it here (Ctrl+V).\n\nIf the signature is a picture, copy the picture and paste it here too, or use Choose Picture.'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const img = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
              // A picture on its own (or a picture with no text): read it. Text pastes normally.
              if (img && !e.clipboardData.getData('text/plain').trim()) {
                e.preventDefault();
                const f = img.getAsFile();
                if (f) void readPicture(f);
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
              if (f) {
                e.preventDefault();
                void readPicture(f);
              }
            }}
            aria-label="Signature text"
          />
          <div className="inline" style={{ marginTop: 6 }}>
            <button className="btn small" disabled={reading} onClick={() => fileRef.current?.click()}>Choose Picture…</button>
            <input ref={fileRef} type="file" accept="image/*" hidden aria-label="Signature picture" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readPicture(f); }} />
            {reading ? <span className="hint" role="status">Reading the picture…</span> : <span className="hint">For a signature that is a picture: paste it above, drop it here, or choose the saved image.</span>}
            {text && <button className="btn small" onClick={() => setText('')}>Clear</button>}
          </div>
          {parsed && parsed.unused.length > 0 && (
            <div className="warn" style={{ marginTop: 8 }}>
              <div>Not used (copy into a field if needed):</div>
              {parsed.unused.map((u, i) => <div key={i} className="hint">• {u}</div>)}
            </div>
          )}
        </div>
        <div>
          {match && (
            <div className="ok" style={{ marginBottom: 8 }}>
              <label className="inline" style={{ alignItems: 'flex-start' }}>
                <input type="checkbox" checked={useMatch} onChange={(e) => setUseMatch(e.target.checked)} />
                <span>
                  Same company as <b>{match.name || match.email}</b> at <b>{match.company}</b>
                  {match.street ? ` (${match.street}, ${match.city})` : ''}: fill in what the signature leaves out
                  {sameAddressAsMatch && (match.sales_rep || typeNames) ? `, including ${[match.county && `${match.county} County`, match.sales_rep && `sales rep ${match.sales_rep}`, typeNames].filter(Boolean).join(', ')}` : ''}.
                </span>
              </label>
            </div>
          )}
          <div className="grid" style={{ gridTemplateColumns: 'max-content 1fr' }}>
            {FIELDS.map(([f, label]) => (
              <FieldRow key={f} label={label} value={values.v[f] ?? ''} filled={values.filled.has(f)} onChange={(v) => setEdits((e) => ({ ...e, [f]: v }))} />
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function FieldRow({ label, value, filled, onChange }: { label: string; value: string; filled: boolean; onChange: (v: string) => void }) {
  const id = `sig-${label.replace(/\W/g, '').toLowerCase()}`;
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" className={filled ? 'filled' : ''} value={value} onChange={(e) => onChange(e.target.value)} />
    </>
  );
}

/** Draws the picture at least 1,200 pixels wide (up to 3× larger) on white, and returns it as a PNG data: URL. */
async function enlarge(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That picture could not be opened.'));
      i.src = url;
    });
    const scale = Math.min(3, Math.max(1, 1200 / img.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // transparent backgrounds read as black otherwise
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
