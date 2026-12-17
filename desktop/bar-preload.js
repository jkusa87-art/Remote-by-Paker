const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('bar', {
  onState: (cb) => ipcRenderer.on('state', (e, st) => cb(st)),
  act: (a) => ipcRenderer.send('barAction', String(a)),
});
