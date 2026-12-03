import { useCallback, useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import { useDataChanged } from '../../ui-shared/dataEvents';
import { PHONE_FORMATS, type PhoneFormat } from '../../core/phone';
import { openDialog, reportError, toast } from '../App';
import type { UpdateState } from '../../ui-shared/api';

export function SettingsScreen() {
  const [format, setFormat] = useState<PhoneFormat | null>(null);
  const [info, setInfo] = useState<{ importedFrom: string | null; importedAt: string | null; count: number; held: number } | null>(null);
  const [salesOn, setSalesOn] = useState<boolean | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const desktop = window.contactsApp?.dataFolder ? window.contactsApp : null;
  useEffect(() => {
    void desktop?.dataFolder?.().then(setFolder);
  }, [desktop]);

  const moveDatabase = async () => {
    try {
      const r = await desktop!.moveDataFolder!();
      setFolder(r.folder);
    } catch (err) {
      reportError(err);
    }
  };
  const load = useCallback(() => {
    void api.settings().then((s) => { setFormat(s.phone_format); setSalesOn(s.sales_territories); });
    void Promise.all([api.appInfo(), api.countContacts(), api.countHeld()]).then(([a, count, held]) => setInfo({ ...a, count, held }));
  }, []);
  useEffect(load, [load]);
  useDataChanged(load);

  const choose = async (f: PhoneFormat) => {
    if (f === format) return;
    try {
      const n = await api.setPhoneFormat(f);
      setFormat(f);
      toast(`Phone format changed: ${n} contacts updated (Undo reverses it).`);
    } catch (err) {
      reportError(err);
    }
  };

  return (
    <div style={{ maxWidth: 700 }}>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Phone number format</h3>
        <p className="hint">Every phone number is stored this way, however it is typed or pasted. Changing it updates every contact.</p>
        {PHONE_FORMATS.map((f) => (
          <label key={f.value} className="inline" style={{ margin: '4px 0' }}>
            <input type="radio" name="phone" checked={format === f.value} onChange={() => void choose(f.value)} />
            {f.example}
          </label>
        ))}
        <p className="hint">Extensions: the office phone has its own Ext box; other numbers keep an extension as “ x123”.</p>
      </div>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Sales reps and territories</h3>
        <label className="inline">
          <input type="checkbox" aria-label="Use sales reps and territories" checked={!!salesOn} onChange={(e) => { const on = e.target.checked; setSalesOn(on); void api.setSalesTerritories(on).catch((err) => { setSalesOn(!on); reportError(err); }); }} />
          Use sales reps and territories
        </label>
        <p className="hint">
          On: each contact has a Sales Rep, the county decides the rep, and Email Export can pick a rep. Off: those fields, the Salespeople
          and Sales Rep by County tables, and the county and rep checks are hidden. County and Check Address stay. Nothing is deleted, so
          turning it back on shows everything again.
        </p>
      </div>
      {desktop?.updates && <UpdatesPanel updates={desktop.updates} />}
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Database location</h3>
        {desktop ? (
          <>
            <p>The database and its backups are in:</p>
            <p><code aria-label="Database folder">{folder ?? '…'}</code></p>
            <div className="inline">
              <button className="btn primary" onClick={() => void moveDatabase()}>Move Database…</button>
              <button className="btn" onClick={() => void desktop.openDataFolder?.()}>Open Folder</button>
            </div>
            <p className="hint">Move Database copies the database with its backups and import reports to the folder you choose (any drive, or a network folder), checks the copy, then removes the old copies. A backup is made first.</p>
          </>
        ) : (
          <p className="hint">Shown in the desktop app only.</p>
        )}
      </div>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Data</h3>
        {info && (
          <p>
            {info.count.toLocaleString()} contacts.{' '}
            {info.importedFrom ? `Imported from ${info.importedFrom}${info.importedAt ? ` on ${new Date(info.importedAt).toLocaleDateString()}` : ''}.` : 'Not imported from a file.'}
          </p>
        )}
        <div className="inline" style={{ flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => openDialog('import-contacts')}>Import Contacts…</button>
          <button className="btn" onClick={() => openDialog('import-territories')}>Import Territories…</button>
          <button className="btn" disabled={!info?.held} onClick={() => openDialog('duplicates')}>Duplicates to Review{info?.held ? ` (${info.held})` : ''}…</button>
          <button className="btn" onClick={() => openDialog('export-contacts')}>Export All Contacts…</button>
          <button className="btn" onClick={() => openDialog('export-territories')}>Export Territories…</button>
        </div>
        <p className="hint">Backups: a copy is made every time the app starts (File → Back Up Now for an extra one; File → Restore from Backup to go back). Address lookups use the free US Census Bureau geocoder.</p>
      </div>
    </div>
  );
}

type Updates = NonNullable<NonNullable<Window['contactsApp']>['updates']>;

const STATUS_TEXT: Record<UpdateState['status'], (u: UpdateState) => string> = {
  idle: () => 'Not checked yet since Contacts started.',
  checking: () => 'Checking for a new version…',
  none: () => 'This is the latest version.',
  available: (u) => `Contacts ${u.version} is available. This installation can't update itself: download it from the releases page.`,
  downloading: (u) => `Downloading Contacts ${u.version}… ${u.percent ?? 0}%`,
  ready: (u) => `Contacts ${u.version} is downloaded and installs when you restart or close Contacts.`,
  error: (u) => `Could not check: ${u.message ?? 'unknown problem'}`,
  unsupported: (u) => u.message ?? 'Updates work only in the installed app.',
};

/** Settings → Updates: the version, Check Now, automatic updates on/off (desktop app only). */
function UpdatesPanel({ updates }: { updates: Updates }) {
  const [u, setU] = useState<UpdateState | null>(null);
  useEffect(() => {
    let alive = true;
    const poll = () => void updates.state().then((s) => alive && setU(s));
    poll();
    const t = setInterval(poll, 1000); // follows a check or download while Settings is open
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [updates]);
  if (!u) return null;
  const busy = u.status === 'checking' || u.status === 'downloading';
  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Updates</h3>
      <p>
        This is Contacts <b>{u.current}</b>. {STATUS_TEXT[u.status](u)}
        {u.lastCheck && <span className="hint"> (checked {new Date(u.lastCheck).toLocaleString()})</span>}
      </p>
      <div className="inline">
        <button className="btn" disabled={busy || u.status === 'unsupported'} onClick={() => void updates.check().then(setU)}>Check Now</button>
        {u.status === 'ready' && <button className="btn primary" onClick={() => void updates.install()}>Restart and Install</button>}
        {u.status === 'available' && <button className="btn primary" onClick={() => void updates.openReleasesPage()}>Open Releases Page</button>}
      </div>
      <label className="inline" style={{ marginTop: 10 }}>
        <input type="checkbox" checked={u.auto} onChange={(e) => void updates.setAuto(e.target.checked).then(setU)} />
        Check for updates automatically (when Contacts starts, and twice a day while it is open)
      </label>
      <p className="hint">
        New versions come from the public releases page (installers only; no data is ever stored there). On Windows a new version
        downloads in the background and installs when you restart Contacts. Your data is not touched, and a backup is made at every start.
      </p>
    </div>
  );
}
