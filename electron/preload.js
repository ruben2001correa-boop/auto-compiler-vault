const { contextBridge, ipcRenderer } = require('electron');

const sysVersion =
  typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : '';

contextBridge.exposeInMainWorld('autoBuilderDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  osRelease: sysVersion,
  isWindows7: /^6\.1\b/.test(sysVersion),
  offlineReady: true,
  githubRequest: (payload) => ipcRenderer.invoke('autobuilder:github-request', payload),
  detectWin7Browsers: () => ipcRenderer.invoke('autobuilder:detect-win7-browsers'),
  launchWin7Browser: (payload) => ipcRenderer.invoke('autobuilder:launch-win7-browser', payload),
  chooseSavePath: (payload) => ipcRenderer.invoke('autobuilder:choose-save-path', payload),
  writeSaveChunk: (payload) => ipcRenderer.invoke('autobuilder:write-save-chunk', payload),
  finishSaveSession: (payload) => ipcRenderer.invoke('autobuilder:finish-save-session', payload),
  revealSavedFile: (payload) => ipcRenderer.invoke('autobuilder:reveal-saved-file', payload),
  setBackgroundTaskActive: (payload) => ipcRenderer.invoke('autobuilder:set-background-task', payload),
});
