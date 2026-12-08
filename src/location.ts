import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Position } from './prayers';

export type SavedLocation = Position & {
  source: 'gps' | 'manual';
  accuracy?: number;
  updatedAt: string;
  placeName?: string;
  country?: string;
  countryCode?: string;
};

const LOCATION_KEY = '@m3muslim/location';
const LOCATION_SCHEMA = 1;

type StoredLocation = {
  schema: number;
  location: SavedLocation;
};

export async function loadSavedLocation(): Promise<SavedLocation | undefined> {
  const raw = await AsyncStorage.getItem(LOCATION_KEY);
  if (!raw) return undefined;

  const stored = JSON.parse(raw) as StoredLocation;
  if (stored.schema !== LOCATION_SCHEMA) return undefined;

  const { location } = stored;
  if (
    !location ||
    typeof location.latitude !== 'number' ||
    typeof location.longitude !== 'number' ||
    location.latitude < -90 ||
    location.latitude > 90 ||
    location.longitude < -180 ||
    location.longitude > 180
  ) {
    return undefined;
  }

  return location;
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
