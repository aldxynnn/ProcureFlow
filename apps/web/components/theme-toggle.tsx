'use client';

import { useTheme } from '../lib/theme';
import { MoonIcon, SunIcon } from './icons';

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { resolved, toggleTheme } = useTheme();
  const isDark = resolved === 'dark';
  const nextLabel = isDark ? 'Switch to light theme' : 'Switch to dark theme';

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={nextLabel}
        title={nextLabel}
        className="pf-theme-pill pf-theme-pill-compact"
      >
        <span className={`pf-theme-pill-opt ${!isDark ? 'is-active' : ''}`}>
          <SunIcon size={13} />
        </span>
        <span className={`pf-theme-pill-opt ${isDark ? 'is-active' : ''}`}>
          <MoonIcon size={13} />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={nextLabel}
      title={nextLabel}
      className="pf-theme-pill"
    >
      <span className={`pf-theme-pill-opt ${!isDark ? 'is-active' : ''}`}>
        <SunIcon size={15} />
      </span>
      <span className={`pf-theme-pill-opt ${isDark ? 'is-active' : ''}`}>
        <MoonIcon size={15} />
      </span>
    </button>
  );
}
