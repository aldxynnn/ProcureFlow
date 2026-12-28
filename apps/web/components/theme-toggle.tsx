'use client';
import { useLanguage } from './language';

import { useTheme } from '../lib/theme';
import { MoonIcon, SunIcon } from './icons';

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { tr } = useLanguage();
  const { resolved, toggleTheme } = useTheme();
  const isDark = resolved === 'dark';
  const nextLabel = isDark
    ? tr('Switch to light theme')
    : tr('Switch to dark theme');
  return (
    <button
      type="button"
      className="pf-icon-btn"
      onClick={toggleTheme}
      aria-label={nextLabel}
      title={nextLabel}
    >
      {isDark ? (
        <SunIcon size={compact ? 16 : 18} />
      ) : (
        <MoonIcon size={compact ? 16 : 18} />
      )}
    </button>
  );
}
