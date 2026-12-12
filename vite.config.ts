import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const wompiPublicKey =
    env.VITE_WOMPI_PUBLIC_KEY || env.WOMPI_PUBLIC_KEY || '';

  return {
    plugins: [react()],
    base: './',
    define: {
      'import.meta.env.VITE_WOMPI_PUBLIC_KEY': JSON.stringify(wompiPublicKey),
    },
    build: {
      emptyOutDir: true,
      target: 'es2020',
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom'],
            icons: ['lucide-react'],
          },
        },
      },
    },
  };
});
