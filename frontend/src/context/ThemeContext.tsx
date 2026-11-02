import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'dark' | 'light' | 'system' | 'calm' | 'deep-blue';
export type AccentColor = 'cyan' | 'indigo' | 'emerald' | 'violet' | 'amber' | 'rose';

interface ThemeContextType {
  theme: Theme;
  resolvedTheme: 'dark' | 'light' | 'calm' | 'deep-blue';
  accentColor: AccentColor;
  setTheme: (theme: Theme) => void;
  setAccentColor: (accent: AccentColor) => void;
  toggleTheme: () => void;
  isReducedMotion: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'ghostflow_theme_preference';
const ACCENT_STORAGE_KEY = 'ghostflow_accent_preference';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(THEME_STORAGE_KEY) as Theme | null;
      if (stored && ['dark', 'light', 'system', 'calm', 'deep-blue'].includes(stored)) {
        return stored;
      }
    }
    return 'dark'; // default to dark
  });

  const [accentColor, setAccentColorState] = useState<AccentColor>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(ACCENT_STORAGE_KEY) as AccentColor | null;
      if (stored && ['cyan', 'indigo', 'emerald', 'violet', 'amber', 'rose'].includes(stored)) {
        return stored;
      }
    }
    return 'cyan';
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });

  const [isReducedMotion, setIsReducedMotion] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });

  // Listen to system color scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleColorScheme = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    colorSchemeQuery.addEventListener('change', handleColorScheme);

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotion = (e: MediaQueryListEvent) => setIsReducedMotion(e.matches);
    motionQuery.addEventListener('change', handleMotion);

    return () => {
      colorSchemeQuery.removeEventListener('change', handleColorScheme);
      motionQuery.removeEventListener('change', handleMotion);
    };
  }, []);

  // Compute resolved theme
  let resolvedTheme: 'dark' | 'light' | 'calm' | 'deep-blue' = 'dark';
  if (theme === 'system') {
    resolvedTheme = systemDark ? 'dark' : 'light';
  } else {
    resolvedTheme = theme;
  }

  // Synchronize document attributes and class list
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', resolvedTheme);
      document.documentElement.setAttribute('data-accent', accentColor);
      document.documentElement.classList.remove('theme-dark', 'theme-light', 'theme-calm', 'theme-deep-blue');
      document.documentElement.classList.add(`theme-${resolvedTheme}`);
    }
  }, [resolvedTheme, accentColor]);

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
    if (typeof window !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, newTheme);
    }
  };

  const setAccentColor = (newAccent: AccentColor) => {
    setAccentColorState(newAccent);
    if (typeof window !== 'undefined') {
      localStorage.setItem(ACCENT_STORAGE_KEY, newAccent);
    }
  };

  const toggleTheme = () => {
    if (resolvedTheme === 'dark') setTheme('light');
    else if (resolvedTheme === 'light') setTheme('calm');
    else if (resolvedTheme === 'calm') setTheme('deep-blue');
    else setTheme('dark');
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        resolvedTheme,
        accentColor,
        setTheme,
        setAccentColor,
        toggleTheme,
        isReducedMotion,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) {
    return {
      theme: 'dark',
      resolvedTheme: 'dark',
      accentColor: 'cyan',
      setTheme: () => {},
      setAccentColor: () => {},
      toggleTheme: () => {},
      isReducedMotion: false,
    };
  }
  return context;
}
