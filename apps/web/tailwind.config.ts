import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      canvas: 'var(--bg-canvas)',
      surface: 'var(--bg-surface)',
      sidebar: 'var(--bg-sidebar)',
      subtle: 'var(--bg-subtle)',
      muted: 'var(--bg-muted)',
      graphite: 'var(--surface-graphite)',
      obsidian: 'var(--surface-obsidian)',
      ink: {
        DEFAULT: 'var(--ink-primary)',
        secondary: 'var(--ink-secondary)',
        tertiary: 'var(--ink-tertiary)',
        dark: 'var(--ink-on-dark)',
        darkMuted: 'var(--ink-on-dark-muted)',
      },
      line: {
        DEFAULT: 'var(--border-default)',
        strong: 'var(--border-strong)',
        subtle: 'var(--border-subtle)',
      },
      accent: {
        DEFAULT: 'var(--accent)',
        hover: 'var(--accent-hover)',
        deep: 'var(--accent-deep)',
        soft: 'var(--accent-soft)',
        border: 'var(--accent-border)',
        fg: 'var(--on-accent)',
      },
      danger: {
        DEFAULT: 'var(--danger)',
        soft: 'var(--danger-soft)',
        border: 'var(--danger-border)',
      },
      success: {
        DEFAULT: 'var(--success)',
        soft: 'var(--success-soft)',
        border: 'var(--success-border)',
      },
      warning: {
        DEFAULT: 'var(--warning)',
        soft: 'var(--warning-soft)',
        border: 'var(--warning-border)',
      },
      commit: 'var(--commit-bar)',
      scrim: 'var(--scrim)',
    },
    fontSize: {
      xs: ['12px', { lineHeight: '16px' }],
      sm: ['13px', { lineHeight: '19px' }],
      base: ['14px', { lineHeight: '21px' }],
      md: ['16px', { lineHeight: '22px' }],
      lg: ['20px', { lineHeight: '26px' }],
      xl: ['28px', { lineHeight: '34px' }],
      '2xl': ['34px', { lineHeight: '38px' }],
    },
    borderRadius: {
      none: '0px',
      sm: '8px',
      md: '14px',
      lg: '22px',
      full: '9999px',
    },
    extend: {
      fontFamily: {
        sans: [
          'var(--font-sans)',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'sans-serif',
        ],
        mono: [
          'var(--font-mono)',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
