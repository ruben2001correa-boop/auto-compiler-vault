/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          red: '#C62828',
          redBright: '#D32F2F',
          redDark: '#9A1D1D',
          green: '#2E7D32',
          blue: '#1565C0',
          orange: '#EF6C00',
        },
      },
    },
  },
  plugins: [],
};
