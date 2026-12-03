import { useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import { Dialog } from '../fields';
import { reportError, toast } from '../App';
import type { ListRow } from '../../core/lists';

/** Puts the chosen contacts in an existing list (each starts with the list opt-out copied from their Marketing Opt Out). */
export function AddToListDialog({ contactIds, onClose, onDone }: { contactIds: number[]; onClose: () => void; onDone?: () => void }) {
  const [lists, setLists] = useState<ListRow[] | null>(null);
  const [listId, setListId] = useState<number | null>(null);
  useEffect(() => {
    void api.listLists().then((l) => { setLists(l); setListId(l[0]?.id ?? null); });
  }, []);
  const add = async () => {
    if (!listId) return;
    try {
      const n = await api.addToList(listId, contactIds);
      const name = lists?.find((l) => l.id === listId)?.name;
      toast(`${n} contact${n === 1 ? '' : 's'} added to ${name}${n < contactIds.length ? ` (${contactIds.length - n} already in it)` : ''}.`);
      onDone?.();
      onClose();
    } catch (err) {
      reportError(err);
    }
  };
  return (
    <Dialog title="Add to List" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!listId} onClick={() => void add()}>Add</button></>}>
      <p>Add {contactIds.length} contact{contactIds.length === 1 ? '' : 's'} to:</p>
      {lists && lists.length === 0 ? (
        <p className="hint">There are no lists yet. Create one on the Distribution Lists tab first.</p>
      ) : (
        <select aria-label="List" value={listId ?? ''} onChange={(e) => setListId(Number(e.target.value))}>
          {lists?.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.members})</option>)}
        </select>
      )}
    </Dialog>
  );
}
