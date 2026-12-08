import AsyncStorage from '@react-native-async-storage/async-storage';

export type PrayerKey = 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';

export type AzanPreset = {
  id: string;
  name: string;
  description: string;
};

export type PrayerAzanSetting = {
  enabled: boolean;
  presetId: string;
  volume: number;
};

export type AzanSettings = Record<PrayerKey, PrayerAzanSetting>;

export const AZAN_PRESETS: AzanPreset[] = [
  { id: 'classic', name: 'Classic', description: 'Traditional full Azan' },
  { id: 'makkah', name: 'Makkah style', description: 'Distinctive Haramain-style call' },
  { id: 'madinah', name: 'Madinah style', description: 'Madinah-style call' },
  { id: 'fajr-special', name: 'Fajr special', description: 'Dedicated Fajr-style call' },
];

const AZAN_KEY = '@m3muslim/azan-settings';
const AZAN_SCHEMA = 1;

export const defaultAzanSettings: AzanSettings = {
  Fajr: { enabled: true, presetId: 'fajr-special', volume: 80 },
  Dhuhr: { enabled: true, presetId: 'classic', volume: 80 },
  Asr: { enabled: true, presetId: 'classic', volume: 80 },
  Maghrib: { enabled: true, presetId: 'classic', volume: 80 },
  Isha: { enabled: true, presetId: 'classic', volume: 80 },
};

export async function loadAzanSettings(): Promise<AzanSettings> {
  const raw = await AsyncStorage.getItem(AZAN_KEY);
  if (!raw) return defaultAzanSettings;

  const stored = JSON.parse(raw) as { schema: number; settings: AzanSettings };
  if (stored.schema !== AZAN_SCHEMA) return defaultAzanSettings;

  return {
    Fajr: mergeSetting(stored.settings?.Fajr, defaultAzanSettings.Fajr),
    Dhuhr: mergeSetting(stored.settings?.Dhuhr, defaultAzanSettings.Dhuhr),
    Asr: mergeSetting(stored.settings?.Asr, defaultAzanSettings.Asr),
    Maghrib: mergeSetting(stored.settings?.Maghrib, defaultAzanSettings.Maghrib),
    Isha: mergeSetting(stored.settings?.Isha, defaultAzanSettings.Isha),
  };
}

function mergeSetting(value: PrayerAzanSetting | undefined, fallback: PrayerAzanSetting): PrayerAzanSetting {
  if (!value) return fallback;
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : fallback.enabled,
    presetId: typeof value.presetId === 'string' ? value.presetId : fallback.presetId,
    volume: typeof value.volume === 'number'
      ? Math.min(100, Math.max(0, value.volume))
      : fallback.volume,
  };
}

export async function saveAzanSettings(settings: AzanSettings): Promise<void> {
  await AsyncStorage.setItem(
    AZAN_KEY,
    JSON.stringify({ schema: AZAN_SCHEMA, settings } satisfies { schema: number; settings: AzanSettings }),
  );
}
