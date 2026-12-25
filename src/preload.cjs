const { contextBridge, ipcRenderer } = require('electron');

const calls = [
  'init', 'go', 'open', 'tab-new', 'tab-close', 'tab-activate', 'back', 'forward', 'reload', 'stop', 'home', 'overlay',
  'focus-page', 'find', 'show-download', 'settings-set', 'check-url', 'default-shortcuts', 'recent-remove', 'recent-clear', 'clear-site-data',
];
const events = ['tabs', 'settings', 'command', 'find-result', 'download', 'fullscreen'];

contextBridge.exposeInMainWorld('fireclock', {
  call: (name, ...args) => (calls.includes(name) ? ipcRenderer.invoke(name, ...args) : Promise.reject(new Error(name))),
  on: (name, fn) => { if (events.includes(name)) ipcRenderer.on(name, (_e, data) => fn(data)); },
});
