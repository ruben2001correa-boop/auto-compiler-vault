import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const DEFAULT_WOMPI_PUBLIC_KEY = 'pub_prod_b7bHH7zlwvKLEdKKuLueXYmluDMf1DLi';

function pickValidWompiPublicKey(...values: Array<string | undefined>): string {
  for (const v of values) {
    const trimmed = (v || '').replace(/[<>"'`\s]/g, '').trim();
    const lower = trimmed.toLowerCase();
    if (
      trimmed &&
      /^pub_[A-Za-z0-9_.-]{8,}$/.test(trimmed) &&
      !lower.includes('tu_llave') &&
      !lower.includes('pega_aqui') &&
      !lower.includes('placeholder')
    ) {
      return trimmed;
    }
  }
  return DEFAULT_WOMPI_PUBLIC_KEY;
}

function pickValidWompiPaymentLink(...values: Array<string | undefined>): string {
  for (const v of values) {
    const trimmed = (v || '').replace(/[<>"'`\s]/g, '').trim();
    const lower = trimmed.toLowerCase();
    if (
      trimmed &&
      !trimmed.includes('...') &&
      !trimmed.includes('](') &&
      !lower.includes('tu_url') &&
      !lower.includes('pega_aqui') &&
      !lower.includes('placeholder') &&
      !lower.includes('/estado') &&
      !lower.includes('/crear-pago') &&
      !lower.includes('/sync-cartera') &&
      !lower.includes('/respaldo') &&
      /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/[^\s]*)?$/i.test(trimmed)
    ) {
      return trimmed;
    }
  }
  return '';
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const wompiPublicKey = pickValidWompiPublicKey(
    env.VITE_WOMPI_PUBLIC_KEY,
    process.env.VITE_WOMPI_PUBLIC_KEY,
    env.WOMPI_PUBLIC_KEY,
    process.env.WOMPI_PUBLIC_KEY
  );
  const wompiPaymentLink = pickValidWompiPaymentLink(
    env.VITE_WOMPI_PAYMENT_LINK,
    process.env.VITE_WOMPI_PAYMENT_LINK,
    env.WOMPI_PAYMENT_LINK,
    process.env.WOMPI_PAYMENT_LINK
  );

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
