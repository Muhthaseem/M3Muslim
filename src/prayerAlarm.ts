import { dailyPrayers, type Position } from './prayers';
import type { AzanSettings, AzanVibrationPatternId, PrayerKey } from './azan';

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

const formatTime = (date: Date) =>
  date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });

export function buildPrayerAlarmSchedule(
  position: Position,
  settings: AzanSettings,
  now: Date,
  days = 30,
): PrayerAlarmEvent[] {
  const events: PrayerAlarmEvent[] = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  for (let dayOffset = 0; dayOffset < days; dayOffset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + dayOffset);
    for (const prayer of dailyPrayers(position, date)) {
      if (!prayer.hasAzan || !Number.isFinite(prayer.time.getTime())) continue;
      const prayerKey = prayer.name as PrayerKey;
      const setting = settings[prayerKey];

      const common = {
        prayer: prayerKey,
        soundResource: soundResources[setting.presetId],
        volume: setting.volume / 100,
        vibrationEnabled: setting.vibrationEnabled,
        vibrationPattern: getVibrationPattern(setting.vibrationPattern),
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
          title: `${prayerKey} in ${setting.reminderMinutesBefore} minutes`,
          body: `Azan is scheduled for ${formatTime(prayer.time)}.`,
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
