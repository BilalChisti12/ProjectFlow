import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export const THEME_STORAGE_KEY = 'pf-theme';

export const ThemeContext = createContext(null);

export function resolveInitialTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

export function applyDocumentTheme(theme) {
  if (typeof document === 'undefined') return;
  const isDark = theme === 'dark';
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  const [fallbackTheme, setFallbackTheme] = useState(resolveInitialTheme);

  const setFallback = useCallback((nextThemeOrUpdater) => {
    setFallbackTheme((prev) => {
      const next =
        typeof nextThemeOrUpdater === 'function'
          ? nextThemeOrUpdater(prev)
          : nextThemeOrUpdater;
      const normalized = next === 'dark' ? 'dark' : 'light';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch {
        // Ignore storage write errors
      }
      applyDocumentTheme(normalized);
      return normalized;
    });
  }, []);

  const toggleFallback = useCallback(() => {
    setFallback((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, [setFallback]);

  useEffect(() => {
    if (!ctx) {
      applyDocumentTheme(fallbackTheme);
    }
  }, [ctx, fallbackTheme]);

  if (ctx) return ctx;
  return {
    theme: fallbackTheme,
    isDark: fallbackTheme === 'dark',
    setTheme: setFallback,
    toggleTheme: toggleFallback,
  };
}
