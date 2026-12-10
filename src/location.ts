import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import * as Location from 'expo-location';
import type { Address } from 'expo-location/next';
import { Platform } from 'react-native';
import type { Position } from './prayers';
import { timeZoneForPosition } from './timezone';

export type SavedLocation = Position & {
  source: 'gps' | 'manual';
  timeZoneId: string;
  accuracy?: number;
  updatedAt: string;
  placeName?: string;
  area?: string;
  country?: string;
  countryCode?: string;
};

const LOCATION_KEY = '@m3muslim/location';
const LOCATION_SCHEMA = 2;
const cityLookup = requireOptionalNativeModule<{
  geocode(query: string): Promise<Address[]>;
}>('LocationModuleNext');
let citySearchPermissionRequest: ReturnType<typeof Location.requestForegroundPermissionsAsync> | undefined;

export function areaForAddress(
  address: Pick<Location.LocationGeocodedAddress, 'region' | 'subregion' | 'district' | 'country'>,
  placeName: string,
): string | undefined {
  const distinctFrom = [placeName, address.country].map((name) => name?.trim().toLowerCase());
  return [address.region, address.subregion, address.district]
    .map((name) => name?.trim())
    .find((name) => name && !distinctFrom.includes(name.toLowerCase()));
}

export async function searchCityLocations(query: string): Promise<SavedLocation[] | null> {
  let matches: { coordinates: Position; placeName: string; area?: string; country?: string; countryCode?: string }[];
  if (cityLookup?.geocode) {
    matches = (await cityLookup.geocode(query)).map((address) => ({
      coordinates: address.coordinates,
      placeName: address.city ?? address.name ?? address.formattedAddress ?? query,
      country: address.country ?? undefined,
      countryCode: address.isoCountryCode ?? undefined,
    }));
  } else {
    if (Platform.OS === 'android') {
      const existing = await Location.getForegroundPermissionsAsync();
      if (!existing.granted) {
        if (!existing.canAskAgain) return null;
        citySearchPermissionRequest ??= Location.requestForegroundPermissionsAsync().catch((error) => {
          citySearchPermissionRequest = undefined;
          throw error;
        });
        if (!(await citySearchPermissionRequest).granted) return null;
      }
    }

    const coordinates = await Location.geocodeAsync(query);
    matches = await Promise.all(coordinates.slice(0, 4).map(async (position) => {
      const [address] = await Location.reverseGeocodeAsync(position).catch(() => []);
      const placeName = address?.city ?? address?.district ?? address?.name ?? query;
      return {
        coordinates: position,
        placeName,
        area: address ? areaForAddress(address, placeName) : undefined,
        country: address?.country ?? undefined,
        countryCode: address?.isoCountryCode ?? undefined,
      };
    }));
  }

  const results = new Map<string, SavedLocation>();
  const updatedAt = new Date().toISOString();
  for (const match of matches) {
    const { latitude, longitude } = match.coordinates;
    const key = `${latitude}:${longitude}`;
    if (results.has(key)) continue;
    results.set(key, {
      latitude,
      longitude,
      timeZoneId: timeZoneForPosition(match.coordinates),
      source: 'manual',
      updatedAt,
      placeName: match.placeName,
      area: match.area,
      country: match.country,
      countryCode: match.countryCode?.toUpperCase(),
    });
  }
  return [...results.values()];
}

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
