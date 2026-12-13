import { describe, expect, it } from 'vitest';
import { isUserOnline, ONLINE_THRESHOLD_MS } from '@/lib/utils/presence';

describe('Real-time online presence', () => {
  const now = 1_700_000_000_000;

  it('returns true when onlineStatusPreference is true and lastActiveAt is recent', () => {
    expect(
      isUserOnline(
        { onlineStatusPreference: true, lastActiveAt: now - 30_000 },
        now,
      ),
    ).toBe(true);
  });

  it('returns false when user is offline (lastActiveAt older than threshold) even if onlineStatusPreference is true', () => {
    expect(
      isUserOnline(
        { onlineStatusPreference: true, lastActiveAt: now - ONLINE_THRESHOLD_MS - 1_000 },
        now,
      ),
    ).toBe(false);
  });

  it('returns false when lastActiveAt is missing even if onlineStatusPreference is true', () => {
    expect(
      isUserOnline({ onlineStatusPreference: true, lastActiveAt: undefined }, now),
    ).toBe(false);
  });

  it('returns false when onlineStatusPreference is false even if lastActiveAt is recent', () => {
    expect(
      isUserOnline(
        { onlineStatusPreference: false, lastActiveAt: now - 5_000 },
        now,
      ),
    ).toBe(false);
  });

  it('allows super_admin to see true online status with bypassPreference even when onlineStatusPreference is false', () => {
    expect(
      isUserOnline(
        { onlineStatusPreference: false, lastActiveAt: now - 5_000 },
        now,
        { bypassPreference: true },
      ),
    ).toBe(true);
    expect(
      isUserOnline(
        { onlineStatusPreference: false, lastActiveAt: now - ONLINE_THRESHOLD_MS - 1_000 },
        now,
        { bypassPreference: true },
      ),
    ).toBe(false);
  });

  it('supports Firestore Timestamp-like objects with toMillis()', () => {
    expect(
      isUserOnline(
        {
          onlineStatusPreference: true,
          lastActiveAt: { toMillis: () => now - 10_000 },
        },
        now,
      ),
    ).toBe(true);
  });
});
