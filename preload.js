const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  pickFolder: () => ipcRenderer.invoke('db:pickFolder'),
  status: () => ipcRenderer.invoke('db:status'),
  write: (name, text) => ipcRenderer.invoke('db:write', name, text),
  read: (name) => ipcRenderer.invoke('db:read', name),
  savePdf: (name, html) => ipcRenderer.invoke('db:savePdf', name, html),
  saveDoc: (name, html) => ipcRenderer.invoke('db:saveDoc', name, html),

  /* Auto-update */
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  getUpdateState: () => ipcRenderer.invoke('update:getState'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (callback) => {
    const listener = (event, state) => {
      try { callback(state); } catch (e) { /* renderer handler error */ }
    };
    ipcRenderer.on('update:status', listener);
    return () => ipcRenderer.removeListener('update:status', listener);
  }
});
