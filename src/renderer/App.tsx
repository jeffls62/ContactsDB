import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../ui-shared/api';
import { useDataChanged } from '../ui-shared/dataEvents';
import type { UndoState } from '../core/undo';
import { ContactsScreen } from './screens/ContactsScreen';
import { ExportScreen } from './screens/ExportScreen';
import { ListsScreen } from './screens/ListsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { CheckDataScreen } from './screens/CheckDataScreen';

type Tab = 'contacts' | 'export' | 'check' | 'lists' | 'dlists' | 'settings';
const TABS: [Tab, string][] = [['contacts', 'Contacts'], ['export', 'Email Export'], ['check', 'Check Data'], ['lists', 'Types & Territories'], ['settings', 'Settings']];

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
  const [openId, setOpenId] = useState<number | null>(null);
  const opened = useCallback(() => setOpenId(null), []);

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
        {tab === 'lists' && <ListsScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      {msg && <div className={`toast${msg.error ? ' error' : ''}`} role="status">{msg.text}</div>}
    </div>
  );
}
