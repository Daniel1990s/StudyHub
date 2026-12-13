import { useEffect, useState } from 'react';
import type { UserProfile } from '@/types';

export const ONLINE_THRESHOLD_MS = 2 * 60 * 1000;

export function toMillis(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof value === 'object') {
    const obj = value as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      return obj.toMillis();
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000;
    }
  }
  return null;
}

export function isUserOnline(
  user?: Pick<UserProfile, 'onlineStatusPreference' | 'lastActiveAt'> | null,
  nowMs = Date.now(),
  options?: { bypassPreference?: boolean },
): boolean {
  if (!user) return false;
  if (!options?.bypassPreference && user.onlineStatusPreference === false) return false;
  const lastActiveMs = toMillis(user.lastActiveAt);
  if (lastActiveMs === null) return false;
  return nowMs - lastActiveMs <= ONLINE_THRESHOLD_MS;
}

export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
