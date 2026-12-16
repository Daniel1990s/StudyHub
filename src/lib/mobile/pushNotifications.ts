import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { toast } from 'sonner';
import { db, isFirebaseConfigured } from '@/lib/firebase/config';

export function resolveNotificationRoute(data?: Record<string, unknown>): string {
  const targetType = String(data?.targetType ?? data?.type ?? '').toLowerCase();
  if (targetType === 'message' || targetType === 'new_message' || targetType === 'chat_request') {
    return '/app/messages';
  }
  if (targetType === 'meeting' || targetType === 'meeting_invite' || targetType === 'meeting_reminder') {
    return '/app/meetings';
  }
  if (targetType === 'event' || targetType === 'calendar' || targetType === 'calendar_reminder') {
    return '/app/calendar';
  }
  if (
    targetType === 'announcement' ||
    targetType === 'poll' ||
    targetType === 'new_announcement' ||
    targetType === 'new_poll'
  ) {
    return '/app/announcements';
  }
  return '/app/notifications';
}

function tokenDocId(token: string): string {
  return token.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export async function unregisterPushNotifications(uid?: string): Promise<void> {
  if (!Capacitor.isNativePlatform() || !uid || !isFirebaseConfigured || !db) return;
  try {
    const { value: storedToken } = await Preferences.get({ key: `studyhub_push_token_${uid}` });
    if (storedToken) {
      await deleteDoc(doc(db, 'users', uid, 'pushTokens', tokenDocId(storedToken))).catch(() => null);
      await Preferences.remove({ key: `studyhub_push_token_${uid}` }).catch(() => null);
    }
  } catch {
    // ignore cleanup failures on sign-out
  }
}

export async function initNativePushNotifications(
  uid: string,
  onNavigate: (route: string) => void,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform() || !uid || !isFirebaseConfigured || !db) {
    return () => {};
  }

  const handles: Array<{ remove: () => Promise<void> }> = [];

  try {
    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }
    if (permStatus.receive !== 'granted') {
      return () => {};
    }

    const regHandle = await PushNotifications.addListener('registration', async (token) => {
      if (!db) return;
      const platform = Capacitor.getPlatform();
      if (platform !== 'android' && platform !== 'ios') return;
      try {
        await Preferences.set({ key: `studyhub_push_token_${uid}`, value: token.value });
        await setDoc(doc(db, 'users', uid, 'pushTokens', tokenDocId(token.value)), {
          token: token.value,
          platform,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // non-fatal if offline; will re-register on next launch
      }
    });
    handles.push(regHandle);

    const errHandle = await PushNotifications.addListener('registrationError', () => {
      // FCM/APNs may be unavailable on emulators without Play Services or missing google-services.json
    });
    handles.push(errHandle);

    const recvHandle = await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      const title = notification.title || 'StudyHub';
      const body = notification.body || '';
      toast.info(body ? `${title}: ${body}` : title);
    });
    handles.push(recvHandle);

    const actionHandle = await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const route = resolveNotificationRoute(
        action.notification.data as Record<string, unknown> | undefined,
      );
      onNavigate(route);
    });
    handles.push(actionHandle);

    await PushNotifications.register();
  } catch {
    // ignore if native push is unavailable in current build
  }

  return () => {
    for (const h of handles) {
      void h.remove().catch(() => null);
    }
  };
}
