'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['graph', 'progress', 'note-changed', 'note-opened', 'claude', 'menu', 'update', 'update-progress', 'cloud'];

contextBridge.exposeInMainWorld('nebula', {
  state: () => ipcRenderer.invoke('state'),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  openVault: (p) => ipcRenderer.invoke('open-vault', p),
  readNote: (p) => ipcRenderer.invoke('read-note', p),
  openInObsidian: (p) => ipcRenderer.invoke('open-in-obsidian', p),
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  saveView: (v) => ipcRenderer.invoke('save-view', v),
  claudeStatus: () => ipcRenderer.invoke('claude-status'),
  claudeConnect: () => ipcRenderer.invoke('claude-connect'),
  claudeDisconnect: () => ipcRenderer.invoke('claude-disconnect'),
  codexConnect: () => ipcRenderer.invoke('codex-connect'),
  codexDisconnect: () => ipcRenderer.invoke('codex-disconnect'),
  licenseActivate: (k) => ipcRenderer.invoke('license-activate', k),
  recap: (since) => ipcRenderer.invoke('recap', since),
  copy: (t) => ipcRenderer.invoke('copy', t),
  cloudState: () => ipcRenderer.invoke('cloud-state'),
  cloudOn: () => ipcRenderer.invoke('cloud-on'),
  cloudOff: () => ipcRenderer.invoke('cloud-off'),
  cloudKey: () => ipcRenderer.invoke('cloud-key'),
  cloudNewKey: () => ipcRenderer.invoke('cloud-new-key'),
  cloudCanSave: (on) => ipcRenderer.invoke('cloud-can-save', on),
  updateInfo: () => ipcRenderer.invoke('update-info'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  updatePage: () => ipcRenderer.invoke('update-page'),
  on: (channel, cb) => {
    if (!EVENTS.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => cb(data));
  },
});
