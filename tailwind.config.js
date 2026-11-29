/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  safelist: ['grid-mode-line', 'grid-mode-dot', 'grid-mode-none'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        toolbar: '0 1px 0 rgba(15, 23, 42, 0.08)'
      }
    }
  },
  plugins: []
};
