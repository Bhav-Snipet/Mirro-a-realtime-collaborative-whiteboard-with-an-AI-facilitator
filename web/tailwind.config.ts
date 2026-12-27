/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#050811',
          900: '#070B14',
          850: '#0B1120',
          800: '#0F172A',
          700: '#1E293B',
        },
        aurora: {
          indigo: '#6366F1',
          cobalt: '#4F46E5',
          violet: '#A78BFA',
          cyan: '#22D3EE',
          emerald: '#10B981',
          amber: '#F59E0B',
          rose: '#F43F5E',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Outfit', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glass: '0 8px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255,255,255,0.06)',
        aurora: '0 0 28px rgba(99, 102, 241, 0.35)',
        'ai-glow': '0 0 32px rgba(167, 139, 250, 0.42), 0 0 14px rgba(34, 211, 238, 0.25)',
      },
      animation: {
        'pulse-soft': 'pulseSoft 2.6s ease-in-out infinite',
        'shimmer-border': 'shimmerBorder 2.4s linear infinite',
      },
      keyframes: {
        pulseSoft: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.82', transform: 'scale(0.97)' },
        },
        shimmerBorder: {
          '0%': { backgroundPosition: '0% 50%' },
          '100%': { backgroundPosition: '200% 50%' },
        },
      },
    },
  },
  plugins: [],
};

