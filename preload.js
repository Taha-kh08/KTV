'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const listener = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('vpn', {
  getState: () => ipcRenderer.invoke('app:getState'),
  addLinks: (text) => ipcRenderer.invoke('profiles:addLinks', text),
  addManual: (form) => ipcRenderer.invoke('profiles:addManual', form),
  removeProfile: (id) => ipcRenderer.invoke('profiles:remove', id),
  selectProfile: (id) => ipcRenderer.invoke('profiles:select', id),
  addSubscription: (url) => ipcRenderer.invoke('subscriptions:add', url),
  refreshSubscription: (id) => ipcRenderer.invoke('subscriptions:refresh', id),
  removeSubscription: (id) => ipcRenderer.invoke('subscriptions:remove', id),
  connect: () => ipcRenderer.invoke('core:connect'),
  disconnect: () => ipcRenderer.invoke('core:disconnect'),
  testLatency: () => ipcRenderer.invoke('core:testLatency'),
  pingAll: () => ipcRenderer.invoke('pings:testAll'),
  runSpeedtest: (mode, testId) => ipcRenderer.invoke('speedtest:run', mode, testId),
  cancelSpeedtest: () => ipcRenderer.invoke('speedtest:cancel'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  setPin: (payload) => ipcRenderer.invoke('selection:setPin', payload),
  setWarp: (enabled) => ipcRenderer.invoke('warp:set', enabled),
  relaunchElevated: () => ipcRenderer.invoke('appvpn:relaunch-elevated'),
  pickBestAppServer: () => ipcRenderer.invoke('appvpn:pickBest'),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  downloadInstall: () => ipcRenderer.invoke('update:download-install'),
  openDirect: () => ipcRenderer.invoke('update:open-direct'),
  onStatus: on('core:status'),
  onLog: on('core:log'),
  onTraffic: on('core:traffic'),
  onUsage: on('core:usage'),
  onLatency: on('core:latency'),
  onPings: on('pings:result'),
  onSpeedtestProgress: on('speedtest:progress'),
  onUpdateReady: on('app:update-ready'),
  onUpdateStatus: on('app:update-status'),
  onState: on('app:state-changed'),
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-max'),
  closeWindow: () => ipcRenderer.send('window:close'),
  onMaximize: on('window:maximized'),
  debugCloseWindow: () => ipcRenderer.invoke('debug:close-window')
});
