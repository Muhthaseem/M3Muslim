import tzLookup from 'tz-lookup';
import type { Position } from './prayers';

export type CalendarDateParts = {
  year: number;
  month: number;
  day: number;
};

export function timeZoneForPosition(position: Position): string {
  return tzLookup(position.latitude, position.longitude);
}

export function calendarDateParts(date: Date, timeZone: string): CalendarDateParts {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const value = (type: 'year' | 'month' | 'day') => {
    const part = parts.find((item) => item.type === type)?.value;
    if (!part) throw new Error(`Could not resolve ${type} in time zone ${timeZone}.`);
    return Number(part);
  };
  return { year: value('year'), month: value('month'), day: value('day') };
}

export function dateInTimeZone(date: Date, timeZone: string): Date {
  const { year, month, day } = calendarDateParts(date, timeZone);
  return new Date(year, month - 1, day, 12);
}

export function addCalendarDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

export function formatTimeInTimeZone(date: Date, timeZone?: string): string {
  if (!Number.isFinite(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat(undefined, {
    ...(timeZone ? { timeZone } : {}),
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}
