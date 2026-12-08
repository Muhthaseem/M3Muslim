import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Position } from './prayers';
import { timeZoneForPosition } from './timezone';

export type SavedLocation = Position & {
  source: 'gps' | 'manual';
  timeZoneId: string;
  accuracy?: number;
  updatedAt: string;
  placeName?: string;
  country?: string;
  countryCode?: string;
};

const LOCATION_KEY = '@m3muslim/location';
const LOCATION_SCHEMA = 2;

type StoredLocation = {
  schema: number;
  location: SavedLocation;
};

export async function loadSavedLocation(): Promise<SavedLocation | undefined> {
  const raw = await AsyncStorage.getItem(LOCATION_KEY);
  if (!raw) return undefined;

  const stored = JSON.parse(raw) as StoredLocation;
  if (stored.schema !== 1 && stored.schema !== LOCATION_SCHEMA) return undefined;

  const { location } = stored;
  if (
    !location ||
    typeof location.latitude !== 'number' ||
    typeof location.longitude !== 'number' ||
    location.latitude < -90 ||
    location.latitude > 90 ||
    location.longitude < -180 ||
    location.longitude > 180 ||
    (location.source !== 'gps' && location.source !== 'manual') ||
    typeof location.updatedAt !== 'string'
  ) {
    return undefined;
  }

  const timeZoneId = stored.schema === LOCATION_SCHEMA
    && typeof location.timeZoneId === 'string'
    && isValidTimeZone(location.timeZoneId)
    ? location.timeZoneId
    : timeZoneForPosition(location);
  const migrated = { ...location, timeZoneId };
  if (stored.schema !== LOCATION_SCHEMA || location.timeZoneId !== timeZoneId) {
    await saveLocation(migrated);
  }
  return migrated;
}

export async function saveLocation(location: SavedLocation): Promise<void> {
  await AsyncStorage.setItem(
    LOCATION_KEY,
    JSON.stringify({ schema: LOCATION_SCHEMA, location } satisfies StoredLocation),
  );
}

export async function clearLocation(): Promise<void> {
  await AsyncStorage.removeItem(LOCATION_KEY);
}

function isValidTimeZone(timeZoneId: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timeZoneId });
    return true;
  } catch {
    return false;
  }
}
