export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  corePlugins: {
    preflight: false
  },
  theme: {
    extend: {
      colors: {
        brand: {
          orange: '#F37021',
          navy: '#0F172A'
        }
      }
    }
  },
  plugins: []
};
