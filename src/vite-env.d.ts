/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_APP_SERVER_URL?: string;
  readonly VITE_TITAN_BRIDGE_URL?: string;
  readonly VITE_TITAN_BRIDGE_TOKEN?: string;
  readonly VITE_TURN_URLS?: string;
  readonly VITE_TURN_USERNAME?: string;
  readonly VITE_TURN_CREDENTIAL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /**
   * URL pública base del servidor Cloudflare Workers (ej. "https://one-pice-marea-mutante.tu-subdominio.workers.dev").
   * Útil para builds de Capacitor/Android donde window.location.origin es https://localhost.
   */
  __APP_SERVER_URL__?: string;
}
