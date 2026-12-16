import {
  dailyPrayers,
  defaultPrayerCalculationSettings,
  type Position,
  type PrayerCalculationSettings,
} from './prayers';
import type { AzanSettings, AzanVibrationPatternId, PrayerKey } from './azan';
import { addCalendarDays, dateInTimeZone, formatTimeInTimeZone } from './timezone';

export type PrayerAlarmType = 'reminder' | 'prayer';

export type PrayerAlarmEvent = {
  id: string;
  triggerAt: number;
  type: PrayerAlarmType;
  prayer: PrayerKey;
  title: string;
  body: string;
  soundResource: string;
  volume: number;
  vibrationEnabled: boolean;
  vibrationPattern: number[];
  timeZoneId?: string;
  locationLabel?: string;
};

const vibrationPatterns = {
  short: [0, 180, 850],
  double: [0, 130, 170, 130, 850],
  pulse: [0, 450, 450],
  long: [0, 950, 450],
} as const;

export function getVibrationPattern(patternId: AzanVibrationPatternId): number[] {
  return [...vibrationPatterns[patternId]];
}

const soundResources: Record<AzanSettings[PrayerKey]['presetId'], string> = {
  classic: 'azan_classic',
  makkah: 'azan_makkah',
  madinah: 'azan_madinah',
  'fajr-special': 'azan_fajr_special',
  'omar-hisham': 'azan_omar_hisham',
};

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function buildPrayerAlarmSchedule(
  position: Position & { timeZoneId?: string; placeName?: string },
  settings: AzanSettings,
  now: Date,
  days = 30,
  calculationSettings: PrayerCalculationSettings = defaultPrayerCalculationSettings,
): PrayerAlarmEvent[] {
  const events: PrayerAlarmEvent[] = [];
  const today = position.timeZoneId
    ? dateInTimeZone(now, position.timeZoneId)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const locationLabel = position.placeName?.trim() || undefined;

  for (let dayOffset = 0; dayOffset < days; dayOffset += 1) {
    const date = addCalendarDays(today, dayOffset);
    for (const prayer of dailyPrayers(position, date, calculationSettings)) {
      if (!prayer.hasAzan || !Number.isFinite(prayer.time.getTime())) continue;
      const prayerKey = prayer.name as PrayerKey;
      const setting = settings[prayerKey];

      const common = {
        prayer: prayerKey,
        soundResource: soundResources[setting.presetId],
        volume: setting.volume / 100,
        vibrationEnabled: setting.vibrationEnabled,
        vibrationPattern: getVibrationPattern(setting.vibrationPattern),
        timeZoneId: position.timeZoneId,
        locationLabel,
      };
      const prayerTime = prayer.time.getTime();
      const reminderAt = prayerTime - setting.reminderMinutesBefore * 60_000;
      const keyDate = dateKey(date);

      if (setting.reminderEnabled && reminderAt > now.getTime()) {
        events.push({
          ...common,
          id: `reminder:${keyDate}:${prayerKey}`,
          triggerAt: reminderAt,
          type: 'reminder',
          soundResource: setting.reminderTone,
          volume: setting.reminderVolume / 100,
          vibrationEnabled: false,
          vibrationPattern: [],
          title: `${prayerKey} in ${setting.reminderMinutesBefore} minutes`,
          body: `Prayer starts at ${formatTimeInTimeZone(prayer.time, position.timeZoneId)}.`,
        });
      }

      if (setting.enabled && prayerTime > now.getTime()) {
        events.push({
          ...common,
          id: `prayer:${keyDate}:${prayerKey}`,
          triggerAt: prayerTime,
          type: 'prayer',
          title: `${prayerKey} prayer time`,
          body: 'The Azan is starting now.',
        });
      }
    }
  }

  return events;
}
