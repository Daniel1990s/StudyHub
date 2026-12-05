import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'midnight' | 'ocean' | 'forest' | 'sunset' | 'system';

const DARK_THEMES = new Set<string>(['dark', 'midnight', 'ocean', 'forest', 'sunset']);
const ALL_THEMES = ['light', 'dark', 'midnight', 'ocean', 'forest', 'sunset', 'system'] as const;

interface ThemeState {
  preference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  setPreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
  syncSystemTheme: () => void;
}

const STORAGE_KEY = 'studyhub-theme';

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && (ALL_THEMES as readonly string[]).includes(stored)) {
      return stored as ThemePreference;
    }
  } catch {
    // ignore storage errors
  }
  return 'system';
}

function applyThemeClass(preference: ThemePreference): 'light' | 'dark' {
  const resolved = preference === 'system' ? getSystemTheme() : DARK_THEMES.has(preference) ? 'dark' : 'light';
  if (typeof document === 'undefined') return resolved;
  const root = document.documentElement;
  root.classList.remove('dark', 'theme-midnight', 'theme-ocean', 'theme-forest', 'theme-sunset');
  if (resolved === 'dark') {
    root.classList.add('dark');
  }
  if (preference !== 'system' && preference !== 'light' && preference !== 'dark') {
    root.classList.add(`theme-${preference}`);
  }
  return resolved;
}

const initialPref = getInitialPreference();
const initialResolved = applyThemeClass(initialPref);

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: initialPref,
  resolvedTheme: initialResolved,
  setPreference: (preference) => {
    try {
      if (preference === 'system') {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, preference);
      }
    } catch {
      // ignore storage errors
    }
    const resolved = applyThemeClass(preference);
    set({ preference, resolvedTheme: resolved });
  },
  toggleTheme: () => {
    const next = get().resolvedTheme === 'dark' ? 'light' : 'dark';
    get().setPreference(next);
  },
  syncSystemTheme: () => {
    if (get().preference === 'system') {
      const resolved = applyThemeClass('system');
      set({ resolvedTheme: resolved });
    }
  },
}));
