import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const ROOT_DIR = import.meta.dirname ?? path.resolve('.');

export default defineConfig(() => {
  return {
    // Imprescindible para que dist/index.html cargue rutas relativas (./assets/...)
    // dentro de file:// en el ejecutable de escritorio de Windows 7.
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build' as const,
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      // Compatibilidad con motores Chromium/Electron antiguos en Windows 7 (Chrome 95+ / Electron 22)
      target: ['chrome95', 'es2020'],
      cssTarget: 'chrome95',
      cssMinify: 'lightningcss' as const,
      assetsInlineLimit: 4096,
    },
    css: {
      lightningcss: {
        // Baja colores oklch() / color-mix() a rgb()/hex para Chromium <=109 en Windows 7
        targets: {
          chrome: 95 << 16,
        },
      },
    },
    resolve: {
      alias: {
        '@': ROOT_DIR,
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
