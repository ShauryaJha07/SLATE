/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        navy: {
          50: '#EEF2F7',
          100: '#D8E1EC',
          200: '#B0C2D8',
          600: '#1B3358',
          700: '#142744',
          800: '#0F1F38',
          900: '#0B1628',
          950: '#060D18',
        },
        emerald: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(11, 22, 40, 0.04), 0 4px 16px -4px rgba(11, 22, 40, 0.06)',
        'card-dark': '0 1px 2px rgba(0, 0, 0, 0.35), 0 8px 24px -8px rgba(0, 0, 0, 0.5)',
        elevated: '0 12px 32px -8px rgba(11, 22, 40, 0.14)',
      },
    },
  },
  plugins: [],
};
