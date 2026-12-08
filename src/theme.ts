import AsyncStorage from '@react-native-async-storage/async-storage';

const THEME_STORAGE_KEY = 'm3muslim:theme:v1';

export type ThemeMode = 'dark' | 'light';

export async function loadThemePreference(): Promise<ThemeMode> {
  const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
  return stored === 'light' ? 'light' : 'dark';
}

export async function saveThemePreference(theme: ThemeMode): Promise<void> {
  await AsyncStorage.setItem(THEME_STORAGE_KEY, theme);
}
