import { useCallback, useEffect, useState } from 'react';
import { api } from '../ui-shared/api';
import { useDataChanged } from '../ui-shared/dataEvents';
import type { Settings } from '../core/settings';

/** The settings, reloaded whenever data changes (a switch in Settings, or Undo). */
export function useSettings(): Settings | null {
  const [s, setS] = useState<Settings | null>(null);
  const load = useCallback(() => void api.settings().then(setS).catch(() => {}), []);
  useEffect(load, [load]);
  useDataChanged(load);
  return s;
}
