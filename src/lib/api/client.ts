import { Capacitor } from '@capacitor/core';
import { requireAuth } from '@/lib/firebase/config';
import { calibrateServerClock } from '@/lib/utils/dates';

const DEFAULT_NATIVE_API_BASE = 'https://studyhub-one-phi.vercel.app';

export function resolveApiUrl(endpoint: string): string {
  if (/^https?:\/\//i.test(endpoint)) return endpoint;
  const configuredBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (configuredBase) {
    return `${configuredBase}${endpoint}`;
  }
  if (Capacitor.isNativePlatform()) {
    return `${DEFAULT_NATIVE_API_BASE}${endpoint}`;
  }
  return endpoint;
}

export async function callApi<TResponse = unknown>(
  endpoint: string,
  body: Record<string, unknown>
): Promise<TResponse> {
  const user = requireAuth().currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }

  const token = await user.getIdToken();
  const res = await fetch(resolveApiUrl(endpoint), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  calibrateServerClock(res.headers.get('date'));

  const data = (await res.json().catch(() => ({}))) as { error?: string } & TResponse;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status}).`);
  }
  return data;
}
