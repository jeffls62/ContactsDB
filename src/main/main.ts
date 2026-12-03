// Electron main process: opens the database, makes the start-up backup, creates the window,
// and answers the screen's API calls. Also: import from Access, backups, restore, About.
import { app, BrowserWindow, dialog, ipcMain, Menu, shell, screen, type Rectangle } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase, getMeta, type DB } from '../core/db';
import { callApi, createApi } from '../core/api';
import { UserError } from '../core/errors';
import { backupDatabase } from '../core/backup';
import { MIGRATIONS } from '../core/schema';
import { readExport } from '../core/import/readExport';
import { importAccessExport, reportText } from '../core/import/importAccess';
import { stopOcr } from '../core/ocr';
import { initUpdates } from './updates';
import { hasContactsData, isNetworkPath, moveDataFolder, readDataLocation, writeDataLocation } from '../core/dataFolder';

let db: DB;
let api: ReturnType<typeof createApi>;
let win: BrowserWindow | null = null;

// Test hooks (used only by automated tests; harmless otherwise).
if (process.env.CONTACTS_USER_DATA_DIR) app.setPath('userData', process.env.CONTACTS_USER_DATA_DIR);

/**
 * The data folder (contacts.db, Backups, Import reports): chosen on first start, saved in
 * data-location.json in the app's settings folder, and changed with Settings → Move Database (or
 * File → Move Database Folder). Installing a new version never touches it.
 */
let currentDataDir = '';
const dataDir = () => currentDataDir;
const locationFile = () => path.join(app.getPath('userData'), 'data-location.json');
const defaultDataDir = () => path.join(app.getPath('documents'), 'Contacts');
const NETWORK_NOTE = 'This folder is on another computer. That works, but only one person may have Contacts open at a time, and the network must be connected whenever Contacts runs.';

/** Works out the data folder at start-up, asking the first time (or if the saved folder is missing). */
async function chooseDataDir(): Promise<string | null> {
  if (process.env.CONTACTS_DATA_DIR) return process.env.CONTACTS_DATA_DIR; // automated test
  const saved = readDataLocation(locationFile());
  if (saved) {
    while (!fs.existsSync(saved)) {
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        title: 'Contacts data folder not found',
        message: 'Contacts cannot find its data folder.',
        detail: `${saved}\n\nIf it is on another drive or a network folder, connect it and click Try Again.`,
        buttons: ['Try Again', 'Choose Another Folder…', 'Quit'],
        defaultId: 0,
        cancelId: 2,
      });
      if (response === 2) return null;
      if (response === 1) return askForDataDir();
    }
    return saved;
  }
  // Data already in the old default place (0.1.x): keep using it, and remember it.
  if (hasContactsData(defaultDataDir())) {
    writeDataLocation(locationFile(), defaultDataDir());
    return defaultDataDir();
  }
  return askForDataDir();
}

async function askForDataDir(): Promise<string | null> {
  for (;;) {
    const { response } = await dialog.showMessageBox({
      type: 'question',
      title: 'Where should Contacts keep its data?',
      message: 'Where should Contacts keep its data?',
      detail: `Contacts keeps its database and its backups together in one folder, on any drive. Choose a folder, or use ${defaultDataDir()}.\n\nThis can be changed later in Settings → Move Database.`,
      buttons: ['Choose a Folder…', `Use ${defaultDataDir()}`, 'Quit'],
      defaultId: 0,
      cancelId: 2,
    });
    if (response === 2) return null;
    let dir = defaultDataDir();
    if (response === 0) {
      const pick = await dialog.showOpenDialog({ title: "Choose the folder for Contacts' data", properties: ['openDirectory', 'createDirectory', 'promptToCreate'] });
      if (pick.canceled || !pick.filePaths[0]) continue;
      dir = pick.filePaths[0];
      if (hasContactsData(dir)) {
        const { response: use } = await dialog.showMessageBox({
          type: 'question',
          message: 'This folder already has Contacts data.',
          detail: `${dir}\n\nUse the data that is there?`,
          buttons: ['Use This Data', 'Choose Another Folder'],
          defaultId: 0,
          cancelId: 1,
        });
        if (use === 1) continue;
      }
      if (isNetworkPath(dir)) await dialog.showMessageBox({ type: 'info', message: 'A folder on another computer', detail: NETWORK_NOTE });
    }
    fs.mkdirSync(dir, { recursive: true });
    writeDataLocation(locationFile(), dir);
    return dir;
  }
}

/** Settings → Move Database: moves contacts.db, Backups and Import reports to another folder. */
async function moveData(): Promise<{ moved: boolean; folder: string }> {
  if (!win) return { moved: false, folder: dataDir() };
  const pick = await dialog.showOpenDialog(win, {
    title: "Choose the new folder for Contacts' data",
    defaultPath: path.dirname(dataDir()),
    properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
  });
  if (pick.canceled || !pick.filePaths[0]) return { moved: false, folder: dataDir() };
  const to = pick.filePaths[0];
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    title: 'Move the database?',
    message: "Move Contacts' database to this folder?",
    detail: `From: ${dataDir()}\nTo: ${to}\n\nContacts makes a backup, copies the database with its backups and import reports, checks the copy, and then removes the old copies.${isNetworkPath(to) ? `\n\n${NETWORK_NOTE}` : ''}`,
    buttons: ['Move', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  });
  if (response !== 0) return { moved: false, folder: dataDir() };
  await backupDatabase(db, backupDir(), 'before-move');
  db.close();
  let ok = false;
  let message = '';
  try {
    const r = moveDataFolder(dataDir(), to);
    writeDataLocation(locationFile(), r.to);
    currentDataDir = r.to;
    ok = true;
    message = `The database is now in ${r.to} (${r.contacts} contacts).${r.leftBehind.length ? `\n\nSome old files could not be removed and can be deleted by hand:\n${r.leftBehind.join('\n')}` : ''}`;
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  } finally {
    db = openDatabase(dbFile());
    api = createApi(db);
  }
  await dialog.showMessageBox(win, { type: ok ? 'info' : 'warning', message: ok ? 'Database moved.' : 'The database was not moved.', detail: message });
  win.webContents.reload();
  return { moved: ok, folder: dataDir() };
}
const dbFile = () => path.join(dataDir(), 'contacts.db');
const backupDir = () => path.join(dataDir(), 'Backups');
const reportDir = () => path.join(dataDir(), 'Import reports');
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');

const stamp = (d = new Date()) => d.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
const countContacts = () => (db.prepare('SELECT COUNT(*) AS n FROM contacts').get() as { n: number }).n;

async function start() {
  const chosen = await chooseDataDir();
  if (!chosen) return app.quit();
  currentDataDir = chosen;
  fs.mkdirSync(dataDir(), { recursive: true });
  const isNew = !fs.existsSync(dbFile());
  db = openDatabase(dbFile());
  if (!isNew) await backupDatabase(db, backupDir(), 'startup');

  api = createApi(db);
  ipcMain.handle('api', async (_e, method: string, args: unknown[]) => {
    try {
      return { ok: true, value: await callApi(api, method, args) };
    } catch (err) {
      if (!(err instanceof UserError)) console.error(err);
      return { ok: false, error: err instanceof Error ? err.message : String(err), user: err instanceof UserError };
    }
  });

  // Settings screen: where the data is, and moving it (dialogs belong to the main process)
  ipcMain.handle('data-folder', () => dataDir());
  ipcMain.handle('move-data-folder', () => moveData());
  ipcMain.handle('open-data-folder', () => shell.openPath(dataDir()));

  createMenu();
  if (isNew && process.env.CONTACTS_IMPORT_ON_FIRST_RUN) runImport(process.env.CONTACTS_IMPORT_ON_FIRST_RUN);
  win = createWindow();
  initUpdates(() => win);

  if (isNew && !process.env.CONTACTS_IMPORT_ON_FIRST_RUN) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Welcome to Contacts',
      message: 'Contacts has no data yet.',
      detail: 'Import the export from the Access Contact Database now? (You can also do this later from File → Import from Access.)',
      buttons: ['Import from Access…', 'Later'],
    });
    if (response === 0) await importFromAccess();
  }
}

function createWindow(): BrowserWindow {
  let saved: { bounds?: Rectangle; maximized?: boolean } = {};
  try {
    saved = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
  } catch {
    /* first start */
  }
  const b = saved.bounds;
  const visible = b && screen.getAllDisplays().some((d) => b.x < d.workArea.x + d.workArea.width - 50 && b.x + b.width > d.workArea.x + 50 && b.y >= d.workArea.y - 10 && b.y < d.workArea.y + d.workArea.height - 50);
  const icon = path.join(__dirname, '..', '..', 'assets', 'icon.png');
  const w = new BrowserWindow({
    ...(visible ? b : { width: 1300, height: 860 }),
    title: 'Contacts',
    ...(fs.existsSync(icon) ? { icon } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  if (saved.maximized) w.maximize();
  const save = () => {
    try {
      fs.writeFileSync(boundsFile(), JSON.stringify({ bounds: w.getNormalBounds(), maximized: w.isMaximized() }));
    } catch {
      /* not important */
    }
  };
  w.on('close', save);
  // Links (web sites, mailto:) open in the normal browser / email program, never inside the app.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:') && !url.startsWith(process.env.VITE_DEV_SERVER_URL ?? '\0')) {
      e.preventDefault();
      if (/^(https?:|mailto:)/i.test(url)) void shell.openExternal(url);
    }
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) void w.loadURL(devUrl);
  else void w.loadFile(path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html'));
  return w;
}

/** Imports an export and saves a report file. */
function runImport(source: string) {
  const tables = readExport(source);
  const report = importAccessExport(db, tables, path.basename(source));
  api.clearUndo(); // an import replaces everything and cannot be undone (the backup made first can restore it)
  fs.mkdirSync(reportDir(), { recursive: true });
  const reportFile = path.join(reportDir(), `import-${stamp()}.txt`);
  fs.writeFileSync(reportFile, reportText(report, source));
  return { report, reportFile };
}

async function importFromAccess() {
  if (!win) return;
  const pick = await dialog.showOpenDialog(win, {
    title: 'Choose the Access export (.zip)',
    filters: [{ name: 'Access export', extensions: ['zip'] }],
    properties: ['openFile'],
  });
  if (pick.canceled || !pick.filePaths[0]) return;
  const source = pick.filePaths[0];
  if (countContacts() > 0) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      title: 'Replace all data?',
      message: 'Importing replaces ALL contacts, types and territories with the data from the export.',
      detail: 'A backup of the current data is made first (File → Restore from Backup can bring it back).',
      buttons: ['Replace all data', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    });
    if (response !== 0) return;
  }
  try {
    await backupDatabase(db, backupDir(), 'before-import');
    const { report, reportFile } = runImport(source);
    win.webContents.reload();
    const cleaned = Object.entries(report.cleaned).map(([k, v]) => `${k}: ${v}`);
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Import finished',
      message: `Imported ${report.counts.contacts} contacts, ${report.counts.types} types and ${report.counts.territories} territory rows.`,
      detail: [
        cleaned.length ? `Cleaned automatically:\n• ${cleaned.join('\n• ')}` : '',
        report.notes.length ? `\n${report.notes.length} record(s) to check:\n• ${report.notes.slice(0, 10).join('\n• ')}${report.notes.length > 10 ? `\n• … and ${report.notes.length - 10} more` : ''}` : '\nNothing to check.',
        `\nThe full report is saved in ${reportFile}`,
      ].join('\n'),
      buttons: ['OK', 'Open full report'],
    });
    if (response === 1) void shell.openPath(reportFile);
  } catch (err) {
    dialog.showErrorBox('Import failed — nothing was changed', err instanceof Error ? err.message : String(err));
  }
}

/** Replaces the current data with a backup copy (after backing up the current data). */
async function restoreFromBackup() {
  if (!win) return;
  const pick = await dialog.showOpenDialog(win, {
    title: 'Choose a backup to restore',
    defaultPath: backupDir(),
    filters: [{ name: 'Contacts backup', extensions: ['db'] }],
    properties: ['openFile'],
  });
  if (pick.canceled || !pick.filePaths[0]) return;
  const source = pick.filePaths[0];
  let contacts = 0;
  try {
    const probe = new Database(source, { readonly: true, fileMustExist: true });
    const version = probe.pragma('user_version', { simple: true }) as number;
    if (version < 1 || version > MIGRATIONS.length) throw new Error(`it was made by ${version > MIGRATIONS.length ? 'a newer' : 'an unknown'} version of Contacts`);
    contacts = (probe.prepare('SELECT COUNT(*) AS n FROM contacts').get() as { n: number }).n;
    probe.close();
  } catch (err) {
    dialog.showErrorBox('Not a Contacts backup', `That file cannot be restored: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Restore from backup?',
    message: `Replace ALL current data with this backup (${contacts} contacts)?`,
    detail: `${path.basename(source)}\n\nA backup of the current data is made first, so this can be reversed the same way.`,
    buttons: ['Restore', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  });
  if (response !== 0) return;
  try {
    await backupDatabase(db, backupDir(), 'before-restore');
    db.close();
    fs.copyFileSync(source, dbFile());
    db = openDatabase(dbFile());
    api = createApi(db);
    win.webContents.reload();
    await dialog.showMessageBox(win, { type: 'info', message: 'Backup restored.', detail: path.basename(source) });
  } catch (err) {
    dialog.showErrorBox('Restore failed', err instanceof Error ? err.message : String(err));
    db = openDatabase(dbFile());
    api = createApi(db);
  }
}

async function showAbout() {
  const backups = fs.existsSync(backupDir()) ? fs.readdirSync(backupDir()).filter((f) => f.endsWith('.db')).length : 0;
  const from = getMeta(db, 'imported_from');
  const at = getMeta(db, 'imported_at');
  const { response } = await dialog.showMessageBox(win!, {
    type: 'info',
    title: 'About Contacts',
    message: `Contacts\nVersion ${app.getVersion()}`,
    detail: [
      `Data file: ${dbFile()}`,
      `Contacts: ${countContacts()}`,
      `Backups: ${backups} in ${backupDir()}`,
      from ? `Imported from: ${from}${at ? ` on ${new Date(at).toLocaleString()}` : ''}` : 'Not imported from Access',
      'Address lookups: US Census Bureau geocoder (free, no account).',
      '',
      `Electron ${process.versions.electron} · SQLite ${(db.prepare('SELECT sqlite_version() AS v').get() as { v: string }).v}`,
    ].join('\n'),
    buttons: ['OK', 'Open Data Folder'],
  });
  if (response === 1) void shell.openPath(dataDir());
}

/** The user guide PDF: shipped in resources/docs (extraResources), or docs/ when running from the code. */
function guidePath(): string {
  const packaged = path.join(process.resourcesPath, 'docs', 'Contacts-User-Guide.pdf');
  return app.isPackaged ? packaged : path.join(__dirname, '..', '..', 'docs', 'Contacts-User-Guide.pdf');
}

async function openGuide() {
  const file = guidePath();
  if (!fs.existsSync(file)) {
    dialog.showErrorBox('User guide not found', `The user guide is not in this installation (${file}).`);
    return;
  }
  const err = await shell.openPath(file);
  if (err) dialog.showErrorBox('Could not open the user guide', `${err}\n\n${file}\n\nA PDF reader is needed to open it.`);
}

function createMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [
          { label: 'Import from Access…', click: () => void importFromAccess() },
          { type: 'separator' },
          {
            label: 'Back Up Now',
            click: async () => {
              const file = await backupDatabase(db, backupDir(), 'manual');
              await dialog.showMessageBox(win!, { message: 'Backup saved.', detail: file });
            },
          },
          { label: 'Restore from Backup…', click: () => void restoreFromBackup() },
          { label: 'Open Data Folder', click: () => void shell.openPath(dataDir()) },
          { label: 'Move Database Folder…', click: () => void moveData() },
          { type: 'separator' },
          { role: 'quit', label: 'Exit' },
        ],
      },
      // Undo/Redo are handled by the screen (Ctrl+Z / Ctrl+Y), which undo data changes.
      { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
      {
        label: 'Help',
        submenu: [
          { label: 'User Guide', accelerator: 'F1', click: () => void openGuide() },
          { type: 'separator' },
          { label: 'About Contacts', click: () => void showAbout() },
        ],
      },
    ]),
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(start).catch((err) => {
    dialog.showErrorBox('Contacts could not start', err instanceof Error ? (err.stack ?? err.message) : String(err));
    app.quit();
  });
  app.on('window-all-closed', () => {
    void stopOcr();
    db?.close();
    app.quit();
  });
}
