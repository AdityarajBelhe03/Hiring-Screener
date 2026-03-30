import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: '#3353E3',
        brandDark: '#2842C8',
        ink: '#17181A',
        inkDeep: '#0B0C0C',
        surface: '#F7F8F9',
        muted: '#A6A7A8',
        subtle: '#606163',
        periwinkle: '#AEBFE0',
        success: '#10B981',
        successDark: '#059669',
        warning: '#F59E0B',
        warningDark: '#D97706',
        danger: '#EF4444',
        dangerDark: '#DC2626',
        info: '#6366F1',
      },
      boxShadow: {
        card: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)',
        'card-md': '0 4px 6px rgba(0,0,0,0.07), 0 2px 4px rgba(0,0,0,0.04)',
        'card-lg': '0 10px 15px rgba(0,0,0,0.08), 0 4px 6px rgba(0,0,0,0.04)',
        'card-hover': '0 20px 25px rgba(0,0,0,0.10), 0 8px 10px rgba(0,0,0,0.04)',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      fontSize: {
        hero: ['56px', { lineHeight: '1.1', fontWeight: '700', letterSpacing: '-0.02em' }],
        display: ['40px', { lineHeight: '1.2', fontWeight: '700', letterSpacing: '-0.01em' }],
        title: ['28px', { lineHeight: '1.3', fontWeight: '600', letterSpacing: '-0.01em' }],
        heading: ['22px', { lineHeight: '1.4', fontWeight: '600', letterSpacing: '0' }],
        subhead: ['18px', { lineHeight: '1.5', fontWeight: '500', letterSpacing: '0' }],
      },
    },
  },
  plugins: [],
}

export default config
