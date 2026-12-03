// Automatic updates from the releases of this repository (jeffls62/ContactsDB on GitHub). Releases
// hold only installers, never data.
//
// - Windows (and the Linux AppImage): a new version is downloaded in the background after start-up;
//   the person is offered "Restart Now", or it installs when Contacts is closed.
// - Other Linux packages (.deb, Arch, .rpm) can't replace themselves: the person is told a new version
//   is out, with a link to download it.
// - Settings → Updates: the version, Check Now, and automatic updates on/off (saved in updates.json in
//   the app's settings folder).
// Publishing stays by hand: the install scripts' -Publish / --publish put the installer and the
// latest*.yml file the updater reads on release v<version> of the releases repository.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { autoUpdater } from 'electron-updater';

export const RELEASES_PAGE = 'https://github.com/jeffls62/ContactsDB/releases/latest';
const RECHECK_MS = 12 * 60 * 60 * 1000; // while the app stays open

export type UpdateStatus = 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error' | 'unsupported';
export interface UpdateState {
  status: UpdateStatus;
  current: string;
  /** The newer version, when there is one */
  version?: string;
  percent?: number;
  message?: string;
  lastCheck?: string;
  auto: boolean;
  /** False where the installed package can't replace itself (Linux .deb/Arch/.rpm, or not installed) */
  canInstall: boolean;
}

const settingsFile = () => path.join(app.getPath('userData'), 'updates.json');
function readAuto(): boolean {
  try {
    return (JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) as { auto?: boolean }).auto !== false;
  } catch {
    return true;
  }
}
function writeAuto(auto: boolean) {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify({ auto }, null, 2));
  } catch {
    /* not important */
  }
}

const canInstall = () => app.isPackaged && (process.platform === 'win32' || !!process.env.APPIMAGE);

let state: UpdateState;
let getWin: () => BrowserWindow | null = () => null;
let manual = false; // the person pressed Check Now: tell them the outcome, errors included

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
}

async function offerRestart(version: string) {
  const win = getWin();
  const opts = {
    type: 'info' as const,
    title: 'Update ready',
    message: `Contacts ${version} is ready to install.`,
    detail: 'Restart now to install it, or it installs by itself the next time you close Contacts. Your data is not touched.',
    buttons: ['Restart Now', 'Later'],
    defaultId: 0,
    cancelId: 1,
  };
  const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
  if (response === 0) autoUpdater.quitAndInstall(false, true);
}

async function offerDownload(version: string) {
  const win = getWin();
  const opts = {
    type: 'info' as const,
    title: 'New version',
    message: `Contacts ${version} is available.`,
    detail: 'This kind of installation cannot update itself. Download the new package from the releases page, or build it with the install script.',
    buttons: ['Open Releases Page', 'Later'],
    defaultId: 0,
    cancelId: 1,
  };
  const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
  if (response === 0) void shell.openExternal(RELEASES_PAGE);
}

/** Looks for a newer version. `byHand` = from Check Now: the outcome is always told. */
export async function checkForUpdates(byHand = false): Promise<UpdateState> {
  if (!app.isPackaged) {
    set({ status: 'unsupported', message: 'Updates work only in the installed app.' });
    return state;
  }
  if (state.status === 'checking' || state.status === 'downloading') return state;
  manual = byHand;
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    set({ status: 'error', message: friendly(err) });
    if (byHand) void dialog.showMessageBox({ type: 'warning', message: 'Could not check for updates.', detail: state.message });
  }
  return state;
}

function friendly(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|net::ERR_/i.test(m)) return 'No internet connection, or GitHub could not be reached.';
  if (/404/.test(m)) return 'No release has been published to the releases page yet.';
  return m.split('\n')[0].slice(0, 200);
}

export function initUpdates(window: () => BrowserWindow | null): void {
  getWin = window;
  state = { status: 'idle', current: app.getVersion(), auto: readAuto(), canInstall: canInstall() };

  autoUpdater.autoDownload = canInstall();
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.on('checking-for-update', () => set({ status: 'checking', message: undefined, lastCheck: new Date().toISOString() }));
  autoUpdater.on('update-not-available', () => {
    set({ status: 'none', version: undefined });
    if (manual) void dialog.showMessageBox({ type: 'info', message: `Contacts ${state.current} is the latest version.` });
  });
  autoUpdater.on('update-available', (info) => {
    set({ status: canInstall() ? 'downloading' : 'available', version: info.version, percent: 0 });
    if (!canInstall()) void offerDownload(info.version);
  });
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => {
    set({ status: 'ready', version: info.version, percent: 100 });
    void offerRestart(info.version);
  });
  autoUpdater.on('error', (err) => {
    set({ status: 'error', message: friendly(err) });
    // Automatic checks fail quietly (no internet is normal); Check Now reports it (in checkForUpdates).
  });

  // Settings → Updates
  ipcMain.handle('updates-state', () => state);
  ipcMain.handle('updates-check', () => checkForUpdates(true));
  ipcMain.handle('updates-install', () => {
    if (state.status === 'ready') autoUpdater.quitAndInstall(false, true);
  });
  ipcMain.handle('updates-set-auto', (_e, auto: boolean) => {
    writeAuto(!!auto);
    set({ auto: !!auto });
    if (auto) void checkForUpdates();
    return state;
  });
  ipcMain.handle('open-releases-page', () => shell.openExternal(RELEASES_PAGE));

  if (!app.isPackaged) set({ status: 'unsupported', message: 'Updates work only in the installed app.' });
  // First check shortly after start (the window opens first), then twice a day while open.
  if (state.auto && app.isPackaged) {
    setTimeout(() => void checkForUpdates(), 8000);
    setInterval(() => state.auto && void checkForUpdates(), RECHECK_MS).unref();
  }
}
