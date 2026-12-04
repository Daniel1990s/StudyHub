import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';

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
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // ignore storage errors
  }
  return 'system';
}

function applyThemeClass(resolved: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (resolved === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

const initialPref = getInitialPreference();
const initialResolved = initialPref === 'system' ? getSystemTheme() : initialPref;
applyThemeClass(initialResolved);

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: initialPref,
  resolvedTheme: initialResolved,
  setPreference: (preference) => {
    const resolved = preference === 'system' ? getSystemTheme() : preference;
    try {
      if (preference === 'system') {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, preference);
      }
    } catch {
      // ignore storage errors
    }
    applyThemeClass(resolved);
    set({ preference, resolvedTheme: resolved });
  },
  toggleTheme: () => {
    const next = get().resolvedTheme === 'dark' ? 'light' : 'dark';
    get().setPreference(next);
  },
  syncSystemTheme: () => {
    if (get().preference === 'system') {
      const resolved = getSystemTheme();
      applyThemeClass(resolved);
      set({ resolvedTheme: resolved });
    }
  },
}));
