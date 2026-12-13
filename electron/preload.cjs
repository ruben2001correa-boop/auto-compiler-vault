const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('win7BridgeDesktop', {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  softwareRendering: true,
  electronVersion: process.versions.electron || '',
  chromeVersion: process.versions.chrome || '',
});
