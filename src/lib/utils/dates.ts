import { format, formatDistance, isPast, isToday, isTomorrow } from 'date-fns';

export type TimestampLike =
  | Date
  | string
  | number
  | { toDate: () => Date }
  | { seconds: number; nanoseconds?: number }
  | { _seconds: number; _nanoseconds?: number }
  | null
  | undefined
  | unknown;

let serverClockOffsetMs = 0;
let clockCalibrated = false;

export function calibrateServerClock(serverDateHeader: string | null | undefined) {
  if (!serverDateHeader) return;
  const serverMs = new Date(serverDateHeader).getTime();
  if (!Number.isNaN(serverMs)) {
    serverClockOffsetMs = serverMs - Date.now();
    clockCalibrated = true;
  }
}

export function initServerClockCalibration() {
  if (clockCalibrated || typeof window === 'undefined') return;
  clockCalibrated = true;
  void fetch(`${window.location.origin}/?clock=${Date.now()}`, { method: 'HEAD', cache: 'no-store' })
    .then((res) => calibrateServerClock(res.headers.get('date')))
    .catch(() => null);
}

export function getCalibratedNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

export function toDate(value: TimestampLike): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === 'object') {
    if ('toDate' in value && typeof value.toDate === 'function') {
      const d = value.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if ('seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
      return new Date((value as { seconds: number }).seconds * 1000);
    }
    if ('_seconds' in value && typeof (value as { _seconds?: unknown })._seconds === 'number') {
      return new Date((value as { _seconds: number })._seconds * 1000);
    }
  }
  return null;
}

export function formatRelativeTime(value: TimestampLike): string {
  const date = toDate(value);
  if (!date) return 'Just now';
  const nowMs = getCalibratedNowMs();
  const safeDate = new Date(Math.min(date.getTime(), nowMs));
  return formatDistance(safeDate, new Date(nowMs), { addSuffix: true });
}

export function formatShortDate(value: TimestampLike): string {
  const date = toDate(value);
  if (!date) return '—';
  return format(date, 'MMM d, yyyy');
}

export function formatDateTime(value: TimestampLike): string {
  const date = toDate(value);
  if (!date) return '—';
  return format(date, 'MMM d, yyyy · h:mm a');
}

export function formatDeadlineLabel(value: TimestampLike): { label: string; isOverdue: boolean } {
  const date = toDate(value);
  if (!date) return { label: 'No deadline', isOverdue: false };
  if (isToday(date)) return { label: `Today, ${format(date, 'h:mm a')}`, isOverdue: isPast(date) };
  if (isTomorrow(date)) return { label: `Tomorrow, ${format(date, 'h:mm a')}`, isOverdue: false };
  return {
    label: format(date, 'MMM d, yyyy'),
    isOverdue: isPast(date),
  };
}
