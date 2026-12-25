const { contextBridge, ipcRenderer } = require('electron');

const calls = [
  'init', 'go', 'open', 'tab-new', 'tab-close', 'tab-activate', 'back', 'forward', 'reload', 'stop', 'home', 'overlay',
  'focus-page', 'find', 'show-download', 'open-release', 'settings-set', 'check-url', 'default-shortcuts', 'recent-remove', 'recent-clear', 'clear-site-data', 'window',
  'login-answer', 'login-menu', 'login-list', 'login-show', 'login-copy', 'login-remove', 'login-clear', 'login-never-clear',
];
const events = ['tabs', 'settings', 'command', 'find-result', 'download', 'fullscreen', 'update', 'login-offer'];

contextBridge.exposeInMainWorld('fireclock', {
  call: (name, ...args) => (calls.includes(name) ? ipcRenderer.invoke(name, ...args) : Promise.reject(new Error(name))),
  on: (name, fn) => { if (events.includes(name)) ipcRenderer.on(name, (_e, data) => fn(data)); },
});
