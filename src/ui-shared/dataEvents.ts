// Lets screens know when data changed (an edit, undo/redo), so they can reload what they show.
import { useEffect, useRef } from 'react';
import type { UndoFocus } from '../core/undo';

export interface DataChange {
  method: string;
  /** True for undo/redo: any screen may be showing data that changed. */
  external: boolean;
  /** For undo/redo: where the change was made, so the screens can show it. */
  focus?: UndoFocus | null;
}

type Listener = (c: DataChange) => void;
const listeners = new Set<Listener>();

export function emitDataChanged(change: DataChange) {
  for (const l of [...listeners]) l(change);
}

export function useDataChanged(listener: Listener) {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => {
    const l: Listener = (c) => ref.current(c);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
}
