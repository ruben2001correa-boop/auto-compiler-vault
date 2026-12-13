const os = require('os');
const { contextBridge, ipcRenderer } = require('electron');

const osRelease = os.release();
const isWin7 = os.platform() === 'win32' && (osRelease === '6.1' || osRelease.startsWith('6.1.'));

contextBridge.exposeInMainWorld('win7BridgeDesktop', {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  osRelease,
  isWin7,
  softwareRendering: true,
  electronVersion: process.versions.electron || '',
  chromeVersion: process.versions.chrome || '',
  perfiles: {
    leer: () => ipcRenderer.invoke('win7:perfiles:leer'),
    guardar: (doc) => ipcRenderer.invoke('win7:perfiles:guardar', doc),
    eliminarPrograma: (rutaExe) => ipcRenderer.invoke('win7:perfiles:eliminar-programa', rutaExe),
    suscribirCambios: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('win7:perfiles:actualizado', listener);
      return () => ipcRenderer.removeListener('win7:perfiles:actualizado', listener);
    },
  },
  visual: {
    obtenerEstado: () => ipcRenderer.invoke('win7:visual:estado'),
    lanzarChromiumSinGpu: (navegadorId) =>
      ipcRenderer.invoke('win7:visual:lanzar-chromium-sin-gpu', navegadorId),
    instalarFuentes: () => ipcRenderer.invoke('win7:visual:instalar-fuentes'),
    restaurarFuentes: () => ipcRenderer.invoke('win7:visual:restaurar-fuentes'),
    repararChromeGpu: (opciones) =>
      ipcRenderer.invoke('win7:visual:reparar-chrome-gpu', opciones || {}),
    revertirChromeGpu: (opciones) =>
      ipcRenderer.invoke('win7:visual:revertir-chrome-gpu', opciones || {}),
  },
});
