import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  calculationMethodOptions,
  defaultPrayerCalculationSettings,
  type PrayerCalculationSettings,
} from './prayers';
import type { PrayerKey } from './azan';

const SETTINGS_KEY = '@m3muslim/prayer-calculation-settings';
const SETTINGS_SCHEMA = 1;
const prayerKeys: PrayerKey[] = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

export async function loadPrayerCalculationSettings(): Promise<PrayerCalculationSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) return defaultPrayerCalculationSettings;

  const stored = JSON.parse(raw) as { schema: number; settings?: Partial<PrayerCalculationSettings> };
  if (stored.schema !== SETTINGS_SCHEMA) return defaultPrayerCalculationSettings;

  const settings = stored.settings;
  const adjustments = Object.fromEntries(prayerKeys.map((prayer) => {
    const value = settings?.adjustments?.[prayer];
    return [prayer, typeof value === 'number' && Number.isFinite(value)
      ? Math.max(-30, Math.min(30, Math.round(value)))
      : defaultPrayerCalculationSettings.adjustments[prayer]];
  })) as PrayerCalculationSettings['adjustments'];
  const calculationMethod = calculationMethodOptions.find(
    ({ id }) => id === settings?.calculationMethod,
  )?.id ?? defaultPrayerCalculationSettings.calculationMethod;

  return {
    calculationMethod,
    asrMethod: settings?.asrMethod === 'hanafi' ? 'hanafi' : 'standard',
    adjustments,
  };
}

export async function savePrayerCalculationSettings(
  settings: PrayerCalculationSettings,
): Promise<void> {
  await AsyncStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({ schema: SETTINGS_SCHEMA, settings }),
  );
}
