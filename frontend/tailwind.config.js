/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 950: '#070d1a', 900: '#0b1220', 800: '#111a2e', 700: '#1a2540', 600: '#26345a' },
      },
      boxShadow: { card: '0 4px 24px -8px rgba(0,0,0,0.5)' },
    },
  },
  plugins: [],
}
