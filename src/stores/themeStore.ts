import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { removeAppPreference, setAppPreference } from '@/lib/mobile/preferences';
import type { HomeLayoutPreference } from '@/types';

export type ThemePreference =
  | 'purple_dark'
  | 'midnight_blue'
  | 'dark_indigo'
  | 'emerald_night'
  | 'cyberpunk'
  | 'ocean_deep'
  | 'pure_white'
  | 'lavender_mist'
  | 'mint_fresh'
  | 'rose_blush'
  | 'gold_luxury'
  | 'violet_galaxy'
  | 'graphite'
  | 'silver_cloud'
  | 'burgundy'
  | 'light'
  | 'dark'
  | 'midnight'
  | 'ocean'
  | 'forest'
  | 'sunset'
  | 'system';

export type FontSizePreference = 'sm' | 'md' | 'lg';
export type DensityPreference = 'compact' | 'comfortable' | 'spacious';

const DARK_THEMES = new Set<string>([
  'dark',
  'midnight',
  'ocean',
  'forest',
  'sunset',
  'purple_dark',
  'midnight_blue',
  'dark_indigo',
  'emerald_night',
  'cyberpunk',
  'ocean_deep',
  'violet_galaxy',
  'graphite',
  'burgundy',
]);
const ALL_THEMES = [
  'purple_dark',
  'midnight_blue',
  'dark_indigo',
  'emerald_night',
  'cyberpunk',
  'ocean_deep',
  'pure_white',
  'lavender_mist',
  'mint_fresh',
  'rose_blush',
  'gold_luxury',
  'violet_galaxy',
  'graphite',
  'silver_cloud',
  'burgundy',
  'light',
  'dark',
  'midnight',
  'ocean',
  'forest',
  'sunset',
  'system',
] as const;

interface ThemeState {
  preference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  fontSize: FontSizePreference;
  density: DensityPreference;
  homeLayout: HomeLayoutPreference;
  setPreference: (preference: ThemePreference) => void;
  setFontSize: (size: FontSizePreference) => void;
  setDensity: (density: DensityPreference) => void;
  setHomeLayout: (layout: HomeLayoutPreference) => void;
  resetToDefault: () => void;
  toggleTheme: () => void;
  syncSystemTheme: () => void;
  rehydrateFromStorage: () => void;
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
  root.classList.remove(
    'dark',
    ...ALL_THEMES.filter((t) => t !== 'system' && t !== 'light' && t !== 'dark').map((t) => `theme-${t}`)
  );
  if (resolved === 'dark') {
    root.classList.add('dark');
  }
  if (preference !== 'system' && preference !== 'light' && preference !== 'dark') {
    root.classList.add(`theme-${preference}`);
  }
  if (Capacitor.isNativePlatform()) {
    void StatusBar.setStyle({ style: resolved === 'dark' ? Style.Dark : Style.Light }).catch(() => null);
    void StatusBar.setBackgroundColor({ color: resolved === 'dark' ? '#09090b' : '#f8fafc' }).catch(() => null);
  }
  return resolved;
}

const initialPref = getInitialPreference();
const initialResolved = applyThemeClass(initialPref);

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: initialPref,
  resolvedTheme: initialResolved,
  fontSize: (typeof window !== 'undefined' && (localStorage.getItem('studyhub-font-size') as FontSizePreference)) || 'md',
  density: (typeof window !== 'undefined' && (localStorage.getItem('studyhub-density') as DensityPreference)) || 'comfortable',
  homeLayout:
    (typeof window !== 'undefined' && (localStorage.getItem('studyhub-home-layout') as HomeLayoutPreference)) ||
    'dashboard_first',
  setPreference: (preference) => {
    if (preference === 'system') {
      void removeAppPreference(STORAGE_KEY);
    } else {
      void setAppPreference(STORAGE_KEY, preference);
    }
    const resolved = applyThemeClass(preference);
    set({ preference, resolvedTheme: resolved });
  },
  setFontSize: (fontSize) => {
    void setAppPreference('studyhub-font-size', fontSize);
    try {
      document.documentElement.style.fontSize = fontSize === 'sm' ? '14px' : fontSize === 'lg' ? '18px' : '16px';
    } catch {
      // ignore
    }
    set({ fontSize });
  },
  setDensity: (density) => {
    void setAppPreference('studyhub-density', density);
    try {
      document.documentElement.dataset.density = density;
    } catch {
      // ignore
    }
    set({ density });
  },
  setHomeLayout: (homeLayout) => {
    void setAppPreference('studyhub-home-layout', homeLayout);
    set({ homeLayout });
  },
  rehydrateFromStorage: () => {
    const pref = getInitialPreference();
    const resolved = applyThemeClass(pref);
    const fontSize = (typeof window !== 'undefined' && (localStorage.getItem('studyhub-font-size') as FontSizePreference)) || 'md';
    const density = (typeof window !== 'undefined' && (localStorage.getItem('studyhub-density') as DensityPreference)) || 'comfortable';
    const homeLayout =
      (typeof window !== 'undefined' && (localStorage.getItem('studyhub-home-layout') as HomeLayoutPreference)) ||
      'dashboard_first';
    try {
      document.documentElement.style.fontSize = fontSize === 'sm' ? '14px' : fontSize === 'lg' ? '18px' : '16px';
      document.documentElement.dataset.density = density;
    } catch {
      // ignore
    }
    set({ preference: pref, resolvedTheme: resolved, fontSize, density, homeLayout });
  },
  resetToDefault: () => {
    get().setPreference('system');
    get().setFontSize('md');
    get().setDensity('comfortable');
    get().setHomeLayout('dashboard_first');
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
