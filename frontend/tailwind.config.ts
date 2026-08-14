import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: 'oklch(var(--color-bg-primary) / <alpha-value>)',
          secondary: 'oklch(var(--color-bg-secondary) / <alpha-value>)',
        },
        surface: {
          DEFAULT: 'oklch(var(--color-surface) / <alpha-value>)',
          elevated: 'oklch(var(--color-surface-elevated) / <alpha-value>)',
        },
        sidebar: {
          DEFAULT: 'oklch(var(--color-sidebar) / <alpha-value>)',
          bg: 'var(--color-sidebar-bg)',
          text: 'var(--color-sidebar-text)',
          muted: 'var(--color-sidebar-muted)',
          'active-bg': 'var(--color-sidebar-active-bg)',
          border: 'var(--color-sidebar-border)',
        },
        content: {
          primary: 'oklch(var(--color-content-primary) / <alpha-value>)',
          secondary: 'oklch(var(--color-content-secondary) / <alpha-value>)',
          muted: 'oklch(var(--color-content-muted) / <alpha-value>)',
          disabled: 'oklch(var(--color-content-disabled) / <alpha-value>)',
        },
        border: {
          DEFAULT: 'oklch(var(--color-border) / <alpha-value>)',
          focus: 'oklch(var(--color-border-focus) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'oklch(var(--color-accent) / <alpha-value>)',
          hover: 'oklch(var(--color-accent-hover) / <alpha-value>)',
          pressed: 'oklch(var(--color-accent-pressed) / <alpha-value>)',
          foreground: 'oklch(var(--color-accent-foreground) / <alpha-value>)',
          subtle: 'oklch(var(--color-accent-subtle) / <alpha-value>)',
        },
        ink: 'oklch(var(--color-ink) / <alpha-value>)',
        status: {
          success: 'oklch(var(--color-status-success) / <alpha-value>)',
          warning: 'oklch(var(--color-status-warning) / <alpha-value>)',
          error: 'oklch(var(--color-status-error) / <alpha-value>)',
          info: 'oklch(var(--color-status-info) / <alpha-value>)',
        },
        badge: {
          live: 'var(--color-badge-live)',
          failed: 'var(--color-badge-failed)',
          configuring: 'var(--color-badge-configuring)',
          soon: 'var(--color-badge-soon)',
        },
        card: {
          border: 'var(--card-border)',
        },
      },
      fontFamily: {
        sans: ['Figtree', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Figtree', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1rem' }],
        sm: ['0.875rem', { lineHeight: '1.25rem' }],
        base: ['1rem', { lineHeight: '1.5rem' }],
        lg: ['1.125rem', { lineHeight: '1.75rem' }],
        xl: ['1.25rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.5rem', { lineHeight: '2rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
        '4xl': ['2.25rem', { lineHeight: '2.5rem' }],
      },
      backdropBlur: {
        xs: '2px',
        glass: '12px',
      },
      boxShadow: {
        glass: '0 4px 30px oklch(var(--elevation-shadow) / 0.08)',
        'glass-lg': '0 8px 32px oklch(var(--elevation-shadow) / 0.1)',
        elevated: '0 10px 40px -10px oklch(var(--elevation-shadow) / 0.14)',
        card: '0 1px 2px oklch(var(--elevation-shadow) / 0.04), 0 8px 24px -12px oklch(var(--elevation-shadow) / 0.1)',
      },
      // Rounded scale mirrors the landing page's soft geometry
      borderRadius: {
        md: '0.375rem',
        lg: '0.625rem',
        xl: '0.875rem',
        '2xl': '1.125rem',
        '3xl': '1.375rem',
        '4xl': '1.75rem',
        '5xl': '2rem',
        card: 'var(--card-radius)',
      },
      spacing: {
        '18': '4.5rem',
        '88': '22rem',
        '112': '28rem',
        '128': '32rem',
        'card-padding': 'var(--card-padding)',
        'sidebar-w': '256px',
        'topbar-h': '64px',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-down': 'slideDown 0.3s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
