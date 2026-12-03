import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../ui-shared/api';
import { useDataChanged } from '../ui-shared/dataEvents';
import type { UndoState } from '../core/undo';
import { ContactsScreen } from './screens/ContactsScreen';
import { ExportScreen } from './screens/ExportScreen';
import { ListsScreen } from './screens/ListsScreen';
import { DistributionListsScreen } from './screens/DistributionListsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { CheckDataScreen } from './screens/CheckDataScreen';
import { useSettings } from './useSettings';
import { ImportDialog } from './dialogs/ImportDialog';
import { DuplicatesDialog } from './dialogs/DuplicatesDialog';
import { ExportDialog } from './dialogs/ExportDialog';

export type DialogName = 'import-contacts' | 'import-territories' | 'duplicates' | 'export-contacts' | 'export-territories';
let showDialog: (d: DialogName) => void = () => {};
/** Opens an import, duplicates or export dialog (from the File menu or a button). */
export const openDialog = (d: DialogName) => showDialog(d);

type Tab = 'contacts' | 'export' | 'check' | 'lists' | 'dlists' | 'settings';

/** Shows a short message at the bottom of the window. */
let showToast: (text: string, error?: boolean) => void = () => {};
export const toast = (text: string, error = false) => showToast(text, error);
/** Shows an error from the API: a message for errors the person can fix, and logs bugs. */
export function reportError(err: unknown) {
  if (err instanceof ApiError && err.user) toast(err.message, true);
  else {
    console.error(err);
    toast(`Something went wrong: ${err instanceof Error ? err.message : String(err)}`, true);
  }
}

export function App() {
  const [tab, setTab] = useState<Tab>('contacts');
  const [undo, setUndo] = useState<UndoState>({ undo: null, redo: null, undoCount: 0 });
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const opened = useCallback(() => setOpenId(null), []);
  const settings = useSettings();
  const salesOn = settings?.sales_territories ?? false;
  const TABS: [Tab, string][] = [['contacts', 'Contacts'], ['dlists', 'Distribution Lists'], ['export', 'Email Export'], ['check', 'Check Data'], ['lists', salesOn ? 'Types & Territories' : 'Types'], ['settings', 'Settings']];

  useEffect(() => {
    showDialog = setDialog;
    // File menu items (desktop app)
    window.contactsApp?.onMenu?.((action) => {
      if (['import-contacts', 'import-territories', 'duplicates', 'export-contacts', 'export-territories'].includes(action)) setDialog(action as DialogName);
    });
  }, []);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    showToast = (text, error = false) => {
      setMsg({ text, error });
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), error ? 6000 : 3500);
    };
  }, []);

  const refreshUndo = useCallback(() => void api.undoState().then(setUndo), []);
  useEffect(refreshUndo, [refreshUndo]);
  useDataChanged(refreshUndo);

  const doUndo = useCallback(async (redo: boolean) => {
    try {
      const r = redo ? await api.redo() : await api.undo();
      if (r) {
        toast(`${redo ? 'Redone' : 'Undone'}: ${r.label}`);
        if (r.focus?.tab) setTab(r.focus.tab);
      }
    } catch (err) {
      reportError(err);
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const inField = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      const k = e.key.toLowerCase();
      // In a text box, Ctrl+Z first undoes typing; outside one (or after leaving it) it undoes saved changes.
      if (inField) return;
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        void doUndo(false);
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        void doUndo(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doUndo]);

  return (
    <div className="app">
      <div className="app-header">
        <h1>Contacts</h1>
        <nav className="tabs">
          {TABS.map(([t, label]) => (
            <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="undo-bar">
          <button className="btn small" disabled={!undo.undo} title={undo.undo ? `Undo: ${undo.undo} (Ctrl+Z)` : 'Nothing to undo'} onClick={() => void doUndo(false)}>
            ↶ Undo
          </button>
          <button className="btn small" disabled={!undo.redo} title={undo.redo ? `Redo: ${undo.redo} (Ctrl+Y)` : 'Nothing to redo'} onClick={() => void doUndo(true)}>
            ↷ Redo
          </button>
        </div>
      </div>
      <main className="app-main">
        {tab === 'contacts' && <ContactsScreen openId={openId} onOpened={opened} />}
        {tab === 'check' && <CheckDataScreen onOpen={(id) => { setOpenId(id); setTab('contacts'); }} />}
        {tab === 'export' && <ExportScreen />}
        {tab === 'dlists' && <DistributionListsScreen />}
        {tab === 'lists' && <ListsScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      {dialog === 'import-contacts' && <ImportDialog kind="contacts" onClose={() => setDialog(null)} />}
      {dialog === 'import-territories' && <ImportDialog kind="territories" onClose={() => setDialog(null)} />}
      {dialog === 'duplicates' && <DuplicatesDialog onClose={() => setDialog(null)} />}
      {(dialog === 'export-contacts' || dialog === 'export-territories') && <ExportDialog what={dialog === 'export-contacts' ? 'contacts' : 'territories'} onClose={() => setDialog(null)} />}
      {msg && <div className={`toast${msg.error ? ' error' : ''}`} role="status">{msg.text}</div>}
    </div>
  );
}
