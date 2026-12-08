import { dailyPrayers, type Position } from './prayers';
import type { PrayerKey } from './azan';

export type PrayerWidgetPrayerKey = PrayerKey | 'Sunrise';

export type PrayerWidgetPrayer = {
  key: PrayerWidgetPrayerKey;
  label: string;
  time: string;
  triggerAt: number;
};

export type PrayerWidgetData = {
  locationLabel: string;
  days: Array<{
    dateKey: string;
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
  position: (Position & { placeName?: string }) | undefined,
  now: Date,
  daysToSchedule = 30,
): PrayerWidgetData {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days: PrayerWidgetData['days'] = [];
  const upcoming: PrayerWidgetData['upcoming'] = [];

  if (position) {
    for (let offset = -1; offset <= daysToSchedule; offset += 1) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      const dailySchedule = dailyPrayers(position, date);
      const prayers = dailySchedule
        .filter((prayer) => Number.isFinite(prayer.time.getTime()))
        .map((prayer) => {
          const key = prayer.name as PrayerWidgetPrayerKey;
          const triggerAt = prayer.time.getTime();
          if (prayer.hasAzan && key !== 'Sunrise') upcoming.push({ key, triggerAt });
          return {
            key,
            label: prayerLabels[key],
            time: prayer.time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true }),
            triggerAt,
          };
        });

      days.push({ dateKey: dateKey(date), prayers });
    }
  }

  return {
    locationLabel: position?.placeName?.trim()
      || (position ? `${position.latitude.toFixed(2)}, ${position.longitude.toFixed(2)}` : 'Set your location'),
    days,
    upcoming,
  };
}
