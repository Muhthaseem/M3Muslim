import { CalculationMethod, Coordinates, HighLatitudeRule, Madhab, PrayerTimes, Qibla } from 'adhan';
import type { PrayerKey } from './azan';
import { acjuPrayerMinutes, acjuZone } from './acju';

export type Position = {
  latitude: number; longitude: number; countryCode?: string; country?: string; placeName?: string; area?: string;
};

export const calculationMethodOptions = [
  { id: 'ACJU', label: 'ACJU (Sri Lanka)' },
  { id: 'MuslimWorldLeague', label: 'Muslim World League' },
  { id: 'Egyptian', label: 'Egyptian' },
  { id: 'Karachi', label: 'Karachi' },
  { id: 'UmmAlQura', label: 'Umm Al-Qura' },
  { id: 'Dubai', label: 'Dubai' },
  { id: 'MoonsightingCommittee', label: 'Moonsighting Committee' },
  { id: 'NorthAmerica', label: 'North America' },
  { id: 'Kuwait', label: 'Kuwait' },
  { id: 'Qatar', label: 'Qatar' },
  { id: 'Singapore', label: 'Singapore' },
  { id: 'Tehran', label: 'Tehran' },
  { id: 'Turkey', label: 'Turkey' },
] as const;

export type CalculationMethodId = (typeof calculationMethodOptions)[number]['id'];
export type AsrMethod = 'standard' | 'hanafi';
export type PrayerCalculationSettings = {
  calculationMethod: CalculationMethodId | 'automatic';
  asrMethod: AsrMethod;
  adjustments: Record<PrayerKey, number>;
};

export const defaultPrayerCalculationSettings: PrayerCalculationSettings = {
  calculationMethod: 'automatic',
  asrMethod: 'standard',
  adjustments: { Fajr: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 },
};

const calculationMethods: Record<Exclude<CalculationMethodId, 'ACJU'>, () => ReturnType<typeof CalculationMethod.MuslimWorldLeague>> = {
  MuslimWorldLeague: CalculationMethod.MuslimWorldLeague,
  Egyptian: CalculationMethod.Egyptian,
  Karachi: CalculationMethod.Karachi,
  UmmAlQura: CalculationMethod.UmmAlQura,
  Dubai: CalculationMethod.Dubai,
  MoonsightingCommittee: CalculationMethod.MoonsightingCommittee,
  NorthAmerica: CalculationMethod.NorthAmerica,
  Kuwait: CalculationMethod.Kuwait,
  Qatar: CalculationMethod.Qatar,
  Singapore: CalculationMethod.Singapore,
  Tehran: CalculationMethod.Tehran,
  Turkey: CalculationMethod.Turkey,
};

export function calculationMethodsForLocation(position?: Position) {
  return calculationMethodOptions.filter(({ id }) => id !== 'ACJU' || acjuZone(position) !== undefined);
}

export function resolveCalculationMethod(
  position: Position | undefined,
  method: PrayerCalculationSettings['calculationMethod'],
): CalculationMethodId {
  if (method === 'automatic') return acjuZone(position) === undefined ? 'MuslimWorldLeague' : 'ACJU';
  if (method === 'ACJU' && acjuZone(position) === undefined) return 'MuslimWorldLeague';
  return method;
}

export function dailyPrayerSchedule(
  position: Position & { timeZoneId?: string },
  date: Date,
  settings: PrayerCalculationSettings = defaultPrayerCalculationSettings,
) {
  const selectedMethod = resolveCalculationMethod(position, settings.calculationMethod);
  if (selectedMethod === 'ACJU') {
    const minutes = acjuPrayerMinutes(position, date);
    if (minutes) {
      // The ACJU tables are in Sri Lanka standard time (UTC+05:30).
      const at = (time: number) => new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, time - 330));
      const [fajr, sunrise, dhuhr, standardAsr, hanafiAsr, maghrib, isha] = minutes;
      return {
        prayers: [
          { name: 'Fajr', time: at(fajr + settings.adjustments.Fajr), hasAzan: true },
          { name: 'Sunrise', time: at(sunrise), hasAzan: false },
          { name: 'Dhuhr', time: at(dhuhr + settings.adjustments.Dhuhr), hasAzan: true },
          { name: 'Asr', time: at((settings.asrMethod === 'hanafi' ? hanafiAsr : standardAsr) + settings.adjustments.Asr), hasAzan: true },
          { name: 'Maghrib', time: at(maghrib + settings.adjustments.Maghrib), hasAzan: true },
          { name: 'Isha', time: at(isha + settings.adjustments.Isha), hasAzan: true },
        ],
        sunset: at(maghrib),
      };
    }
  }
  const coordinates = new Coordinates(position.latitude, position.longitude);
  const method = selectedMethod === 'ACJU' ? 'MuslimWorldLeague' : selectedMethod;
  const parameters = calculationMethods[method]();
  parameters.highLatitudeRule = HighLatitudeRule.recommended(coordinates);
  parameters.madhab = settings.asrMethod === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  parameters.adjustments.fajr += settings.adjustments.Fajr;
  parameters.adjustments.dhuhr += settings.adjustments.Dhuhr;
  parameters.adjustments.asr += settings.adjustments.Asr;
  parameters.adjustments.maghrib += settings.adjustments.Maghrib;
  parameters.adjustments.isha += settings.adjustments.Isha;
  const times = new PrayerTimes(coordinates, date, parameters);
  return {
    prayers: [
      { name: 'Fajr', time: times.fajr, hasAzan: true },
      { name: 'Sunrise', time: times.sunrise, hasAzan: false },
      { name: 'Dhuhr', time: times.dhuhr, hasAzan: true },
      { name: 'Asr', time: times.asr, hasAzan: true },
      { name: 'Maghrib', time: times.maghrib, hasAzan: true },
      { name: 'Isha', time: times.isha, hasAzan: true },
    ],
    sunset: times.sunset,
  };
}

export function dailyPrayers(
  position: Position & { timeZoneId?: string },
  date: Date,
  settings: PrayerCalculationSettings = defaultPrayerCalculationSettings,
) {
  return dailyPrayerSchedule(position, date, settings).prayers;
}

export function qiblaBearing(position: Position) {
  return Qibla(new Coordinates(position.latitude, position.longitude));
}

export function countdown(target: Date, now: Date) {
  const seconds = Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}
