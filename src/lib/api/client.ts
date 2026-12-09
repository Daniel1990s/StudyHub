import { requireAuth } from '@/lib/firebase/config';
import { calibrateServerClock } from '@/lib/utils/dates';

export async function callApi<TResponse = unknown>(
  endpoint: string,
  body: Record<string, unknown>
): Promise<TResponse> {
  const user = requireAuth().currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }

  const token = await user.getIdToken();
  const res = await fetch(endpoint, {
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
