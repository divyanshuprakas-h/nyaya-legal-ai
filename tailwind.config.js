/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        legal: {
          950: '#070a13',
          900: '#0b1120',
          800: '#131e36',
          700: '#1e294b',
          600: '#2e3d67',
          500: '#3b82f6',
          gold: '#eab308',
          accent: '#06b6d4',
          emerald: '#10b981',
          crimson: '#ef4444'
        }
      },
      animation: {
        'pulse-glow': 'pulseGlow 3s ease-in-out infinite',
        'ripple': 'ripple 2s linear infinite',
        'float': 'float 4s ease-in-out infinite',
      },
      keyframes: {
        pulseGlow: {
          '0%, 100%': { transform: 'scale(1)', opacity: '0.85', filter: 'drop-shadow(0 0 25px rgba(59, 130, 246, 0.4))' },
          '50%': { transform: 'scale(1.06)', opacity: '1', filter: 'drop-shadow(0 0 50px rgba(6, 182, 212, 0.7))' },
        },
        ripple: {
          '0%': { transform: 'scale(0.8)', opacity: '0.9' },
          '100%': { transform: 'scale(2.2)', opacity: '0' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        }
      }
    },
  },
  plugins: [],
}
