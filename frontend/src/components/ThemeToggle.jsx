import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../app/themeContext.js';

export function ThemeToggle({ className = '' }) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={toggleTheme}
      className={`group inline-flex h-8 items-center gap-1 rounded-full border border-line-strong bg-rail p-0.5 transition-colors hover:border-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-canvas ${className}`}
    >
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
          !isDark
            ? 'bg-surface text-ink shadow-2xs'
            : 'text-ink-muted group-hover:text-ink'
        }`}
        aria-hidden="true"
      >
        <Sun className="h-3.5 w-3.5" />
      </span>
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
          isDark
            ? 'bg-surface text-accent shadow-2xs'
            : 'text-ink-muted group-hover:text-ink'
        }`}
        aria-hidden="true"
      >
        <Moon className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}
