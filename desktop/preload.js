const { contextBridge, ipcRenderer } = require('electron');
const sync = (k) => ipcRenderer.sendSync('sync', k);
contextBridge.exposeInMainWorld('paker', {
  hostname: () => sync('hostname'),
  platform: () => sync('platform'),
  version: () => sync('version'),
  canControl: () => sync('canControl'),
  clipRead: () => sync('clipRead'),
  clipWrite: (s) => ipcRenderer.send('clipWrite', String(s)),
  sources: () => ipcRenderer.invoke('sources'),
  useDisplay: (id) => ipcRenderer.send('useDisplay', String(id)),
  input: (m) => ipcRenderer.send('input', m),
  privacy: (on) => ipcRenderer.send('privacy', !!on),
  sessionBar: (st) => ipcRenderer.send('sessionBar', st),
  onBar: (cb) => ipcRenderer.on('bar', (e, a) => cb(a)),
  programs: () => ipcRenderer.invoke('programs'),
  uninstall: (id) => ipcRenderer.invoke('uninstall', id),
  action: (a) => ipcRenderer.invoke('action', a),
  saveFile: (name, bytes) => ipcRenderer.invoke('saveFile', name, bytes),
  attention: () => ipcRenderer.send('attention'),
  setLang: (l) => ipcRenderer.send('setLang', l),
  loginItem: (on) => (on === undefined ? sync('loginItem') : ipcRenderer.send('loginItem', !!on)),
});
