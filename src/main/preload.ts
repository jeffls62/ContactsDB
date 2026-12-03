// Gives the screens a few functions: calling the Contacts API in the main process, and the data folder
// (shown and moved in Settings).
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('contactsApp', {
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('api', method, args),
  dataFolder: () => ipcRenderer.invoke('data-folder'),
  moveDataFolder: () => ipcRenderer.invoke('move-data-folder'),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  /** File menu items that open a dialog in the screens */
  onMenu: (listener: (action: string) => void) => ipcRenderer.on('menu', (_e, action: string) => listener(action)),
  updates: {
    state: () => ipcRenderer.invoke('updates-state'),
    check: () => ipcRenderer.invoke('updates-check'),
    install: () => ipcRenderer.invoke('updates-install'),
    setAuto: (auto: boolean) => ipcRenderer.invoke('updates-set-auto', auto),
    openReleasesPage: () => ipcRenderer.invoke('open-releases-page'),
  },
});
