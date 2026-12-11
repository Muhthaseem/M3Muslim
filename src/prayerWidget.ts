import {
  dailyPrayerSchedule,
  defaultPrayerCalculationSettings,
  type Position,
  type PrayerCalculationSettings,
} from './prayers';
import type { PrayerKey } from './azan';
import { addCalendarDays, dateInTimeZone, formatTimeInTimeZone } from './timezone';

export type PrayerWidgetPrayerKey = PrayerKey | 'Sunrise';

export type PrayerWidgetPrayer = {
  key: PrayerWidgetPrayerKey;
  label: string;
  time: string;
  triggerAt: number;
};

export type PrayerWidgetData = {
  locationLabel: string;
  timeZoneId: string;
  weatherLocation?: Position;
  days: Array<{
    dateKey: string;
    sunsetAt?: number;
    prayers: PrayerWidgetPrayer[];
  }>;
  upcoming: Array<{
    key: PrayerKey;
    triggerAt: number;
  }>;
};

const prayerLabels: Record<PrayerWidgetPrayerKey, string> = {
  Fajr: 'FJR',
  Sunrise: 'SHK',
  Dhuhr: 'DHR',
  Asr: 'ASR',
  Maghrib: 'MGB',
  Isha: 'ISH',
};

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function buildPrayerWidgetData(
  position: (Position & { placeName?: string; timeZoneId?: string }) | undefined,
  now: Date,
  daysToSchedule = 30,
  calculationSettings: PrayerCalculationSettings = defaultPrayerCalculationSettings,
): PrayerWidgetData {
  const today = position?.timeZoneId
    ? dateInTimeZone(now, position.timeZoneId)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const days: PrayerWidgetData['days'] = [];
  const upcoming: PrayerWidgetData['upcoming'] = [];

  if (position) {
    for (let offset = -1; offset <= daysToSchedule; offset += 1) {
      const date = addCalendarDays(today, offset);
      const dailySchedule = dailyPrayerSchedule(position, date, calculationSettings);
      const sunsetAt = dailySchedule.sunset.getTime();
      const prayers = dailySchedule
        .prayers
        .filter((prayer) => Number.isFinite(prayer.time.getTime()))
        .map((prayer) => {
          const key = prayer.name as PrayerWidgetPrayerKey;
          const triggerAt = prayer.time.getTime();
          if (prayer.hasAzan && key !== 'Sunrise') upcoming.push({ key, triggerAt });
          return {
            key,
            label: prayerLabels[key],
            time: formatTimeInTimeZone(prayer.time, position.timeZoneId),
            triggerAt,
          };
        });

      days.push({
        dateKey: dateKey(date),
        sunsetAt: Number.isFinite(sunsetAt) ? sunsetAt : undefined,
        prayers,
      });
    }
  }

  return {
    locationLabel: position?.placeName?.trim()
      || (position ? `${position.latitude.toFixed(2)}, ${position.longitude.toFixed(2)}` : 'Set your location'),
    timeZoneId: position?.timeZoneId ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    weatherLocation: position && {
      latitude: Number(position.latitude.toFixed(2)),
      longitude: Number(position.longitude.toFixed(2)),
    },
    days,
    upcoming,
  };
}
