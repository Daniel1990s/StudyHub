import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerOfflineHandler, useOfflineSyncStore } from '@/lib/mobile/offlineQueue';
import { resolveNotificationRoute } from '@/lib/mobile/pushNotifications';

describe('Mobile offline queue & push notification routing', () => {
  beforeEach(async () => {
    localStorage.clear();
    await useOfflineSyncStore.getState().setUid(null);
    useOfflineSyncStore.getState().setOnline(false);
  });

  it('queues operations offline, deduplicates by dedupeKey, and isolates per user account', async () => {
    await useOfflineSyncStore.getState().setUid('user_a');

    await useOfflineSyncStore.getState().enqueue({
      uid: 'user_a',
      kind: 'api_call',
      label: 'Send notification',
      dedupeKey: 'notif:1',
      payload: { endpoint: '/api/notify-broadcast', body: { title: 'Test' } },
    });

    // Duplicate dedupeKey should not create a second item
    await useOfflineSyncStore.getState().enqueue({
      uid: 'user_a',
      kind: 'api_call',
      label: 'Send notification',
      dedupeKey: 'notif:1',
      payload: { endpoint: '/api/notify-broadcast', body: { title: 'Test' } },
    });

    expect(useOfflineSyncStore.getState().items).toHaveLength(1);

    // Switching to user_b isolates queue completely
    await useOfflineSyncStore.getState().setUid('user_b');
    expect(useOfflineSyncStore.getState().items).toHaveLength(0);

    // Switching back to user_a restores user_a's pending operation
    await useOfflineSyncStore.getState().setUid('user_a');
    expect(useOfflineSyncStore.getState().items).toHaveLength(1);
  });

  it('syncs pending operations when connectivity returns and marks failures for retry', async () => {
    const handler = vi.fn().mockRejectedValueOnce(new Error('Temporary network error')).mockResolvedValueOnce(undefined);
    registerOfflineHandler('api_call', handler);

    await useOfflineSyncStore.getState().setUid('user_sync');
    await useOfflineSyncStore.getState().enqueue({
      uid: 'user_sync',
      kind: 'api_call',
      label: 'Sync test',
      dedupeKey: 'sync:1',
      payload: { endpoint: '/api/notify-broadcast', body: {} },
    });

    // Coming online triggers flush -> first attempt fails
    useOfflineSyncStore.getState().setOnline(true);
    await new Promise((r) => setTimeout(r, 30));
    expect(handler).toHaveBeenCalledTimes(1);
    expect(useOfflineSyncStore.getState().items[0]?.status).toBe('failed');

    // Retry succeeds and clears item
    await useOfflineSyncStore.getState().retryFailed();
    expect(handler).toHaveBeenCalledTimes(2);
    expect(useOfflineSyncStore.getState().items).toHaveLength(0);
  });

  it('resolves native push notification deep-link routes accurately', () => {
    expect(resolveNotificationRoute({ targetType: 'message' })).toBe('/app/messages');
    expect(resolveNotificationRoute({ type: 'meeting_reminder' })).toBe('/app/meetings');
    expect(resolveNotificationRoute({ targetType: 'calendar_reminder' })).toBe('/app/calendar');
    expect(resolveNotificationRoute({ targetType: 'announcement' })).toBe('/app/announcements');
    expect(resolveNotificationRoute({ targetType: 'other' })).toBe('/app/notifications');
  });
});
