import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch } from 'expo/fetch';
import { setAcjuTimetables, type AcjuTimetables } from './acju';

const cacheKey = '@m3muslim/acju-timetables/v1';
const lastAttemptKey = '@m3muslim/acju-timetables/last-attempt';
const checkInterval = 24 * 60 * 60 * 1000;
const maximumFeedBytes = 1_000_000;
const defaultFeed = 'https://github.com/Muhthaseem/M3Muslim/releases/download/acju-timetables/timetables.json';
const feedUrl = process.env.EXPO_PUBLIC_ACJU_TIMETABLE_URL || defaultFeed;
const zones = Array.from({ length: 13 }, (_, index) => String(index + 1));
const dateKeys = Array.from({ length: 366 }, (_, index) => new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(5, 10));
let activeData: string | undefined;
let checkingForUpdate = false;

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isAcjuTimetables(value: unknown): value is AcjuTimetables {
  if (!isObject(value) || !isObject(value.annual) || !isObject(value.ramadan)) return false;
  const { annual, ramadan } = value;
  const datedKeys = isObject(ramadan['1']) ? Object.keys(ramadan['1']) : [];
  if (Object.keys(annual).length !== zones.length ||
      (Object.keys(ramadan).length > 0 && (!datedKeys.length || Object.keys(ramadan).length !== zones.length))) return false;
  if (!datedKeys.every((key) => {
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(key)) return false;
    const date = new Date(`${key}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key;
  })) return false;

  const validRows = (rows: unknown, keys: string[]) =>
    isObject(rows) && Object.keys(rows).length === keys.length && keys.every((key) => {
      const minutes = rows[key];
      return Array.isArray(minutes) && minutes.length === 7 && minutes.every((minute, index) =>
        Number.isInteger(minute) && minute >= 0 && minute < 1440 && (index === 0 || minute >= minutes[index - 1]));
    });
  return zones.every((zone) => validRows(annual[zone], dateKeys) &&
    (!datedKeys.length || validRows(ramadan[zone], datedKeys)));
}

export async function restoreAcjuTimetables() {
  const cached = await AsyncStorage.getItem(cacheKey);
  if (!cached || cached.length > maximumFeedBytes) return;
  const data: unknown = JSON.parse(cached);
  if (isAcjuTimetables(data)) {
    setAcjuTimetables(data);
    activeData = cached;
  }
}

export async function refreshAcjuTimetables(): Promise<boolean> {
  if (!feedUrl.startsWith('https://') || checkingForUpdate) return false;
  checkingForUpdate = true;
  try {
    const now = Date.now();
    const lastAttempt = Number(await AsyncStorage.getItem(lastAttemptKey));
    if (lastAttempt > 0 && lastAttempt <= now && now - lastAttempt < checkInterval) return false;
    // Reserve the attempt before contacting the feed, including when the request later fails.
    await AsyncStorage.setItem(lastAttemptKey, String(now));
    return await downloadAcjuTimetables();
  } catch {
    return false;
  } finally {
    checkingForUpdate = false;
  }
}

async function downloadAcjuTimetables(): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const requestUrl = feedUrl === defaultFeed
      ? `${feedUrl}?day=${new Date().toISOString().slice(0, 10)}`
      : feedUrl;
    const response = await fetch(requestUrl, { signal: controller.signal });
    const advertisedSize = Number(response.headers.get('content-length'));
    if (!response.ok || advertisedSize > maximumFeedBytes || !response.body) return false;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximumFeedBytes) return false;
      text += decoder.decode(value, { stream: true });
    }
    const json = (text + decoder.decode()).trim();
    if (json === activeData) return false;
    const data: unknown = JSON.parse(json);
    if (!isAcjuTimetables(data)) return false;
    await AsyncStorage.setItem(cacheKey, json);
    setAcjuTimetables(data);
    activeData = json;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
