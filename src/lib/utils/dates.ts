import { format, formatDistanceToNow, isPast, isToday, isTomorrow } from 'date-fns';

export type TimestampLike = Date | string | number | { toDate: () => Date } | null | undefined | unknown;

export function toDate(value: TimestampLike): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    const d = value.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatRelativeTime(value: TimestampLike): string {
  const date = toDate(value);
  if (!date) return 'Just now';
  return formatDistanceToNow(date, { addSuffix: true });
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
