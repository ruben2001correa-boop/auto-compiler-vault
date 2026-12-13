import { Component, ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import type { Win7BridgeDesktopPerfilesApi } from './utils/perfilesSync';

declare global {
  interface Window {
    __WIN7_STUDIO_MOUNTED__?: boolean;
    win7BridgeDesktop?: {
      isDesktop: boolean;
      platform: string;
      arch: string;
      osRelease?: string;
      isWin7?: boolean;
      softwareRendering: boolean;
      perfiles?: Win7BridgeDesktopPerfilesApi;
      visual?: {
        obtenerEstado: () => Promise<{
          esWin7: boolean;
          osRelease: string;
          softwareRendering: boolean;
          navegadoresChromium: Array<{ id: string; nombre: string; ruta: string }>;
          fuentesEmpaquetadas?: Array<{ archivo: string; ruta: string }>;
          chromeAbierto?: boolean;
          chromeGpuDesactivada?: boolean;
        }>;
        lanzarChromiumSinGpu: (navegadorId?: string) => Promise<{
          ok: boolean;
          error?: string;
          navegador?: { id: string; nombre: string; ruta: string };
          batGenerado?: string | null;
        }>;
        instalarFuentes?: () => Promise<{
          ok: boolean;
          error?: string;
          stdout?: string;
          requiereElevacion?: boolean;
          requiereBat?: boolean;
        }>;
        restaurarFuentes?: () => Promise<{
          ok: boolean;
          error?: string;
          stdout?: string;
          requiereElevacion?: boolean;
          requiereBat?: boolean;
        }>;
        repararChromeGpu?: (opciones?: {
          cerrarChrome?: boolean;
          usarPoliticaHkcu?: boolean;
        }) => Promise<{
          ok: boolean;
          error?: string;
          stdout?: string;
          chromeAbierto?: boolean;
          localStatePath?: string;
          backupPath?: string;
          logPath?: string;
          politicaAplicada?: boolean;
          requiereBat?: boolean;
        }>;
        revertirChromeGpu?: (opciones?: { cerrarChrome?: boolean }) => Promise<{
          ok: boolean;
          error?: string;
          stdout?: string;
          chromeAbierto?: boolean;
          localStatePath?: string;
          backupPath?: string | null;
          logPath?: string;
          requiereBat?: boolean;
        }>;
      };
    };
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class StartupErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Error desconocido al renderizar la interfaz.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Mantiene el diagnóstico visible en la pantalla sin colapsar a blanco/negro.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen cyber-grid-bg text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full cyber-panel-cyan p-6 space-y-4">
            <div>
              <h1 className="text-base font-bold text-cyan-300">
                Win7 Bridge Studio — Recuperación de interfaz
              </h1>
              <p className="text-xs text-slate-300 mt-1">
                Se detectó un fallo de renderizado y se evitó la pantalla en blanco o negro.
              </p>
            </div>
            <pre className="text-xs font-mono bg-rose-950/40 text-rose-200 border border-rose-500/45 rounded-sm p-3 whitespace-pre-wrap break-words">
              {this.state.errorMessage}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cyber-cut-sm px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 cursor-pointer"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  window.__WIN7_STUDIO_MOUNTED__ = true;
  createRoot(rootElement).render(
    <StartupErrorBoundary>
      <App />
    </StartupErrorBoundary>
  );
}
