const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('autoBuilderDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  offlineReady: true,
});
