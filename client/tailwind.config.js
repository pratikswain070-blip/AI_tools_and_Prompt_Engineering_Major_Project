/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        warm: {
          main: '#F9F8F6',
          card: '#EFE9E3',
          hover: '#E8E1D9',
          border: '#D9CFC7',
          subtle: '#E8E0D8',
          tan: '#C9B59C',
          tanDark: '#A89173',
          ink: '#1A1614',
          secondary: '#5A4F48',
          muted: '#7E7269',
          espresso: '#26201C',
          espressoHover: '#3D352F',
        },
      },
      boxShadow: {
        glow: '0 4px 16px rgba(35, 31, 28, 0.08)',
        warm: '0 1px 3px rgba(35, 31, 28, 0.05)',
      },
    },
  },
  plugins: [],
};
