import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const wompiPublicKey = (
    env.VITE_WOMPI_PUBLIC_KEY ||
    process.env.VITE_WOMPI_PUBLIC_KEY ||
    env.WOMPI_PUBLIC_KEY ||
    process.env.WOMPI_PUBLIC_KEY ||
    ''
  ).trim();
  const wompiPaymentLink = (
    env.VITE_WOMPI_PAYMENT_LINK ||
    process.env.VITE_WOMPI_PAYMENT_LINK ||
    env.WOMPI_PAYMENT_LINK ||
    process.env.WOMPI_PAYMENT_LINK ||
    ''
  ).trim();

  const define: Record<string, string> = {};
  if (wompiPublicKey) {
    define['import.meta.env.VITE_WOMPI_PUBLIC_KEY'] =
      JSON.stringify(wompiPublicKey);
  }
  if (wompiPaymentLink) {
    define['import.meta.env.VITE_WOMPI_PAYMENT_LINK'] =
      JSON.stringify(wompiPaymentLink);
  }

  return {
    plugins: [react()],
    base: './',
    define,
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
