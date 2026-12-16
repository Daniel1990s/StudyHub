import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export const PREFERENCE_KEYS = [
  'studyhub-theme',
  'studyhub-font-size',
  'studyhub-density',
  'studyhub-home-layout',
  'studyhub_last_route',
  'studyhub_msg_dock',
  'studyhub_msg_min_v2',
  'studyhub_sidebar_pinned',
] as const;

export async function setAppPreference(key: string, value: string): Promise<void> {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
  if (Capacitor.isNativePlatform()) {
    await Preferences.set({ key, value }).catch(() => null);
  }
}

export async function removeAppPreference(key: string): Promise<void> {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
  if (Capacitor.isNativePlatform()) {
    await Preferences.remove({ key }).catch(() => null);
  }
}

export async function hydratePreferencesFromNative(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await Promise.all(
    PREFERENCE_KEYS.map(async (key) => {
      try {
        const { value } = await Preferences.get({ key });
        if (value !== null) {
          localStorage.setItem(key, value);
        } else {
          const existing = localStorage.getItem(key);
          if (existing !== null) {
            await Preferences.set({ key, value: existing });
          }
        }
      } catch {
        // ignore
      }
    }),
  );
}

export async function clearAccountLocalData(uid?: string): Promise<void> {
  const userScopedKeys = ['studyhub_recent_searches', 'studyhub_last_route'];
  for (const key of userScopedKeys) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
    if (Capacitor.isNativePlatform()) {
      await Preferences.remove({ key }).catch(() => null);
    }
  }

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (
        k &&
        (k.startsWith('studyhub_pending_reg_') || k.startsWith('studyhub_verif_sent_'))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      sessionStorage.removeItem(k);
    }
  } catch {
    // ignore
  }

  if (uid && Capacitor.isNativePlatform()) {
    await Preferences.remove({ key: `studyhub_push_token_${uid}` }).catch(() => null);
  }
}
