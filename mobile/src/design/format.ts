import { formatMoney, formatMoneyRounded } from '@/domain/purchasing/money';
import { daysBetween, startOfDay } from '@/domain/core/dates';

/** Shared formatting, so dates and money read the same everywhere. */

export function duration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes <= 0) return '0m';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function longDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  return parts.length > 0 ? parts.join(' ') : '0 minutes';
}

/**
 * How a due date should read in a list: "Today", "Tomorrow", "Fri", "3 Mar",
 * or "2 days ago" once it has slipped.
 */
export function relativeDay(date: Date, now: Date = new Date()): string {
  const difference = daysBetween(startOfDay(now), startOfDay(date));
  if (difference === 0) return 'Today';
  if (difference === 1) return 'Tomorrow';
  if (difference === -1) return 'Yesterday';
  if (difference >= 2 && difference <= 6) {
    return date.toLocaleDateString(undefined, { weekday: 'short' });
  }
  if (difference < -1) return `${-difference} days ago`;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function time(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function timeRange(start: Date, end: Date): string {
  return `${time(start)} – ${time(end)}`;
}

export function longDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long',
  });
}

export function weekLabel(weekStart: Date): string {
  return `Week of ${weekStart.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Drops a trailing ".0" so KPI values read as people write them. */
export function metric(value: number, unit = ''): string {
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return unit === '' ? text : `${text} ${unit}`;
}

export function signed(value: number, unit = ''): string {
  return `${value > 0 ? '+' : ''}${metric(value, unit)}`;
}

export { formatMoney as money, formatMoneyRounded as moneyRounded };
