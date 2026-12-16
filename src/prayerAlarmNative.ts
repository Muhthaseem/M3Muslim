import { requireOptionalNativeModule } from 'expo';
import type { PrayerAlarmEvent } from './prayerAlarm';
import type { PrayerWidgetData } from './prayerWidget';
import type { ReminderToneId } from './azan';

type PrayerAlarmNativeModule = {
  ensureNotificationChannels: () => void;
  allowsPrayerSound?: () => boolean;
  hasRecitationPlaybackService?: () => boolean;
  previewReminderTone?: (tone: ReminderToneId, volume: number) => Promise<void>;
  stopReminderTonePreview?: () => Promise<void>;
  replaceSchedule: (schedule: string) => Promise<void>;
  updatePrayerWidget: (data: string) => Promise<void>;
  requestWidgetPin: (automatic: boolean) => boolean;
  requestPrayerCountdownWidgetPin: (automatic: boolean) => boolean;
  requestPrayerLiveClockWidgetPin?: () => boolean;
  requestPrayerWeatherWidgetPin?: () => boolean;
  requestPrayerScheduleWidgetPin?: () => boolean;
  formatHijriDate?: (timestamp: number, zoneId: string) => string;
  canUseFullScreenIntent?: () => boolean;
  requestFullScreenIntentAccess?: () => boolean;
  canOpenAlarmOverApps?: () => boolean;
  requestAlarmOverAppsAccess?: () => boolean;
};

const nativeModule = requireOptionalNativeModule<PrayerAlarmNativeModule>('M3MuslimPrayerAlarm');

export const prayerAlarmNativeAvailable = nativeModule !== null;
export const reminderTonesAvailable = typeof nativeModule?.previewReminderTone === 'function';
export const alarmOverAppsAccessAvailable = typeof nativeModule?.requestAlarmOverAppsAccess === 'function';

export function allowsPrayerSound() {
  return nativeModule?.allowsPrayerSound?.() ?? true;
}

export function hasRecitationPlaybackService() {
  return nativeModule?.hasRecitationPlaybackService?.() ?? false;
}

export function previewReminderTone(tone: ReminderToneId, volume: number) {
  return nativeModule?.previewReminderTone?.(tone, volume / 100) ?? Promise.resolve();
}

export function stopReminderTonePreview() {
  return nativeModule?.stopReminderTonePreview?.() ?? Promise.resolve();
}

export function ensurePrayerAlarmChannels() {
  nativeModule?.ensureNotificationChannels();
}

export function replaceNativePrayerAlarmSchedule(events: PrayerAlarmEvent[]) {
  if (!nativeModule) {
    throw new Error('Native prayer alarms require an Android development build.');
  }
  return nativeModule.replaceSchedule(JSON.stringify(events));
}

export function updatePrayerWidget(data: PrayerWidgetData) {
  if (!nativeModule) return Promise.resolve();
  return nativeModule.updatePrayerWidget(JSON.stringify(data));
}

export function requestPrayerWidgetPin(automatic = true) {
  return nativeModule?.requestWidgetPin(automatic) ?? false;
}

export function requestPrayerCountdownWidgetPin(automatic = false) {
  return nativeModule?.requestPrayerCountdownWidgetPin(automatic) ?? false;
}

export function requestPrayerLiveClockWidgetPin() {
  return nativeModule?.requestPrayerLiveClockWidgetPin?.() ?? false;
}

export function requestPrayerWeatherWidgetPin() {
  return nativeModule?.requestPrayerWeatherWidgetPin?.() ?? false;
}

export function requestPrayerScheduleWidgetPin() {
  return nativeModule?.requestPrayerScheduleWidgetPin?.() ?? false;
}

export function formatPrayerHijriDate(date: Date, timeZone?: string) {
  const nativeDate = nativeModule?.formatHijriDate?.(date.getTime(), timeZone ?? '');
  if (nativeDate && /^\d+ [A-Za-z].* \d+ AH$/u.test(nativeDate)) return nativeDate;
  const parts = new Intl.DateTimeFormat('en', {
    calendar: 'islamic',
    year: 'numeric',
    day: 'numeric',
    month: 'numeric',
    timeZone,
  }).formatToParts(date);
  const day = parts.find((part) => part.type === 'day')?.value;
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const months = [
    'Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani',
    'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', 'Shaban',
    'Ramadan', 'Shawwal', 'Dhul Qadah', 'Dhul Hijjah',
  ];
  return day && year && months[month - 1] ? `${day} ${months[month - 1]} ${year} AH` : '';
}

export function canUseFullScreenIntent() {
  return nativeModule?.canUseFullScreenIntent?.() ?? true;
}

export function requestFullScreenIntentAccess() {
  return nativeModule?.requestFullScreenIntentAccess?.() ?? false;
}

export function canOpenAlarmOverApps() {
  return nativeModule?.canOpenAlarmOverApps?.() ?? false;
}

export function requestAlarmOverAppsAccess() {
  return nativeModule?.requestAlarmOverAppsAccess?.() ?? false;
}
