// Calls the Contacts API: through Electron IPC inside the app, or over HTTP from the browser test server.
import type { Api } from '../core/api';
import type { UndoFocus } from '../core/undo';
import { READ_ONLY_METHODS } from '../core/apiMethods';
import { emitDataChanged } from './dataEvents';

/** Settings → Updates (desktop app only; same shape as src/main/updates.ts) */
export interface UpdateState {
  status: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error' | 'unsupported';
  current: string;
  version?: string;
  percent?: number;
  message?: string;
  lastCheck?: string;
  auto: boolean;
  canInstall: boolean;
}

type Result = { ok: true; value: unknown } | { ok: false; error: string; user: boolean };

declare global {
  interface Window {
    contactsApp?: {
      call: (method: string, ...args: unknown[]) => Promise<Result>;
      /** Desktop app only: the data folder, moving it, opening it. */
      dataFolder?: () => Promise<string>;
      moveDataFolder?: () => Promise<{ moved: boolean; folder: string }>;
      openDataFolder?: () => Promise<string>;
      /** Desktop app only: File menu items that open a dialog (import, duplicates, export). */
      onMenu?: (listener: (action: string) => void) => void;
      updates?: {
        state: () => Promise<UpdateState>;
        check: () => Promise<UpdateState>;
        install: () => Promise<void>;
        setAuto: (auto: boolean) => Promise<UpdateState>;
        openReleasesPage: () => Promise<void>;
      };
    };
  }
}

/** An error the person can act on, as opposed to a bug. */
export class ApiError extends Error {
  constructor(message: string, readonly user: boolean) {
    super(message);
  }
}

async function call(method: string, args: unknown[]): Promise<unknown> {
  const res: Result = window.contactsApp
    ? await window.contactsApp.call(method, ...args)
    : await (await fetch(`/__contacts_api/${method}`, { method: 'POST', body: JSON.stringify(args) })).json();
  if (!res.ok) throw new ApiError(res.error, res.user);
  if (!READ_ONLY_METHODS.has(method)) {
    const external = method === 'undo' || method === 'redo';
    const focus = external ? ((res.value as { focus?: UndoFocus | null } | null)?.focus ?? null) : undefined;
    emitDataChanged({ method, external, focus });
  }
  return res.value;
}

type Async<T> = { [K in keyof T]: T[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never };

export const api = new Proxy({} as Async<Api>, {
  get: (_t, method: string) => (...args: unknown[]) => call(method, args),
});
