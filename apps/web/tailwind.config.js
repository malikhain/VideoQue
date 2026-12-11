/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ["'Space Grotesk'", 'system-ui', 'sans-serif'],
        body: ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif']
      },
      colors: {
        ink: '#080A12',
        panel: '#111827',
        raised: '#171D35',
        line: '#28334B',
        ice: '#F5F8FF',
        haze: '#A1A9BA',
        cyan: '#00D9FF',
        electric: '#0055FF',
        magenta: '#F000FF',
        gold: '#FFD600',
        ok: '#22C55E',
        bad: '#FF5268'
      },
      boxShadow: {
        glow: '0 12px 32px -24px rgba(0, 0, 0, 0.9)'
      },
      keyframes: {
        rise: {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' }
        }
      },
      animation: {
        rise: 'rise 220ms ease-out both'
      }
    }
  },
  plugins: []
};
