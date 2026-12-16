import AsyncStorage from '@react-native-async-storage/async-storage';

export type PrayerKey = 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';
export type AzanPresetId = 'classic' | 'makkah' | 'madinah' | 'fajr-special' | 'omar-hisham';
export type AzanVibrationPatternId = 'short' | 'double' | 'pulse' | 'long';

export const REMINDER_TONES = [
  { id: 'reminder_chime', name: 'Chime' },
  { id: 'reminder_bells', name: 'Bells' },
  { id: 'reminder_pulse', name: 'Pulse' },
  { id: 'reminder_marimba', name: 'Marimba' },
  { id: 'reminder_harp', name: 'Harp' },
  { id: 'reminder_ascending', name: 'Ascending' },
] as const;
export type ReminderToneId = (typeof REMINDER_TONES)[number]['id'];

export type AzanPreset = {
  id: AzanPresetId;
  name: string;
  description: string;
};

export type PrayerAzanSetting = {
  enabled: boolean;
  presetId: AzanPresetId;
  volume: number;
  reminderEnabled: boolean;
  reminderMinutesBefore: number;
  reminderTone: ReminderToneId;
  reminderVolume: number;
  vibrationEnabled: boolean;
  vibrationPattern: AzanVibrationPatternId;
};

export type AzanSettings = Record<PrayerKey, PrayerAzanSetting>;

export const AZAN_PRESETS: AzanPreset[] = [
  { id: 'classic', name: 'Abdullah Al-Zaili', description: 'Al-Furqan Mosque · Jeddah' },
  { id: 'makkah', name: 'Sheikh Shaya Al-Tamimi', description: 'Soothing voice' },
  { id: 'fajr-special', name: 'Mishary Rashid Alafasy', description: 'Fajr Azan' },
  { id: 'madinah', name: 'Mohamed Tarek', description: 'Best Azan' },
  { id: 'omar-hisham', name: 'Omar Hisham Al Arabi', description: 'The call to prayer' },
];

const AZAN_KEY = '@m3muslim/azan-settings';
const AZAN_SCHEMA = 3;
const vibrationPatternIds: AzanVibrationPatternId[] = ['short', 'double', 'pulse', 'long'];
const defaultReminderAudio = { reminderTone: REMINDER_TONES[0].id, reminderVolume: 60 };

export const defaultAzanSettings: AzanSettings = {
  Fajr: {
    enabled: true,
    presetId: 'fajr-special',
    volume: 80,
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    ...defaultReminderAudio,
    vibrationEnabled: false,
    vibrationPattern: 'short',
  },
  Dhuhr: {
    enabled: true,
    presetId: 'classic',
    volume: 80,
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    ...defaultReminderAudio,
    vibrationEnabled: false,
    vibrationPattern: 'short',
  },
  Asr: {
    enabled: true,
    presetId: 'classic',
    volume: 80,
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    ...defaultReminderAudio,
    vibrationEnabled: false,
    vibrationPattern: 'short',
  },
  Maghrib: {
    enabled: true,
    presetId: 'classic',
    volume: 80,
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    ...defaultReminderAudio,
    vibrationEnabled: false,
    vibrationPattern: 'short',
  },
  Isha: {
    enabled: true,
    presetId: 'classic',
    volume: 80,
    reminderEnabled: true,
    reminderMinutesBefore: 10,
    ...defaultReminderAudio,
    vibrationEnabled: false,
    vibrationPattern: 'short',
  },
};

export async function loadAzanSettings(): Promise<AzanSettings> {
  const raw = await AsyncStorage.getItem(AZAN_KEY);
  if (!raw) return defaultAzanSettings;

  const stored = JSON.parse(raw) as { schema: number; settings: Partial<AzanSettings> };
  if (stored.schema !== 1 && stored.schema !== 2 && stored.schema !== AZAN_SCHEMA) {
    return defaultAzanSettings;
  }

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
    presetId: AZAN_PRESETS.some((preset) => preset.id === value.presetId)
      ? value.presetId
      : fallback.presetId,
    volume: typeof value.volume === 'number'
      ? Math.min(100, Math.max(0, value.volume))
      : fallback.volume,
    reminderEnabled: typeof value.reminderEnabled === 'boolean'
      ? value.reminderEnabled
      : typeof value.enabled === 'boolean'
        ? value.enabled
        : fallback.reminderEnabled,
    reminderMinutesBefore: typeof value.reminderMinutesBefore === 'number'
      ? Math.min(60, Math.max(1, Math.round(value.reminderMinutesBefore)))
      : fallback.reminderMinutesBefore,
    reminderTone: REMINDER_TONES.some(({ id }) => id === value.reminderTone)
      ? value.reminderTone
      : fallback.reminderTone,
    reminderVolume: Number.isFinite(value.reminderVolume)
      ? Math.min(100, Math.max(0, Math.round(value.reminderVolume)))
      : fallback.reminderVolume,
    vibrationEnabled: typeof value.vibrationEnabled === 'boolean'
      ? value.vibrationEnabled
      : fallback.vibrationEnabled,
    vibrationPattern: vibrationPatternIds.includes(value.vibrationPattern)
      ? value.vibrationPattern
      : fallback.vibrationPattern,
  };
}

export async function saveAzanSettings(settings: AzanSettings): Promise<void> {
  await AsyncStorage.setItem(
    AZAN_KEY,
    JSON.stringify({ schema: AZAN_SCHEMA, settings } satisfies { schema: number; settings: AzanSettings }),
  );
}
