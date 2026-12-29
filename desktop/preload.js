// Safe bridge between the Malayalam Studio page and the Windows app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mlDesktop', {
  version: ipcRenderer.sendSync('app:version'),
  minimize: () => ipcRenderer.send('win:minimize'),
  toggleMaximize: () => ipcRenderer.send('win:toggle-max'),
  close: () => ipcRenderer.send('win:close'),
  isMaximized: () => ipcRenderer.invoke('win:is-max'),
  onMaximized: (cb) => ipcRenderer.on('win:max', (_e, m) => cb(!!m)),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  openExternal: (u) => ipcRenderer.send('app:open-external', String(u)),
  fetchBytes: (u) => ipcRenderer.invoke('net:bytes', String(u)),
  aiFetch: (id, url, method, headers, body) => ipcRenderer.invoke('ai:fetch', id, url, method, headers, body),
  aiAbort: (id) => ipcRenderer.send('ai:abort', id),
  onAi: (cb) => { const mk = (ch) => { const f = (_e, id, p) => cb(ch, id, p); ipcRenderer.on(`ai:${ch}`, f); return () => ipcRenderer.removeListener(`ai:${ch}`, f); }; const offs = ['head', 'chunk', 'end'].map(mk); return () => offs.forEach((o) => o()); },
  updSupport: () => ipcRenderer.invoke('upd:support'),
  updDownload: () => ipcRenderer.invoke('upd:download'),
  updInstall: () => ipcRenderer.invoke('upd:install'),
  onUpdProgress: (cb) => { const f = (_e, p) => cb(p); ipcRenderer.on('upd:progress', f); return () => ipcRenderer.removeListener('upd:progress', f); },
  secretAvailable: () => ipcRenderer.invoke('secret:available'),
  secretGet: (n) => ipcRenderer.invoke('secret:get', String(n)),
  secretSet: (n, v) => ipcRenderer.invoke('secret:set', String(n), String(v)),
  installFont: (name, bytes) => ipcRenderer.invoke('fonts:install-file', String(name), bytes),
});
