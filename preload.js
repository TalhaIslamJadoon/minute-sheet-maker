const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  pickFolder: () => ipcRenderer.invoke('db:pickFolder'),
  status: () => ipcRenderer.invoke('db:status'),
  write: (name, text) => ipcRenderer.invoke('db:write', name, text),
  read: (name) => ipcRenderer.invoke('db:read', name),
  savePdf: (name, html) => ipcRenderer.invoke('db:savePdf', name, html),
  saveDoc: (name, html) => ipcRenderer.invoke('db:saveDoc', name, html)
});
