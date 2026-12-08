import { CalculationMethod, Coordinates, HighLatitudeRule, PrayerTimes, Qibla } from 'adhan';

export type Position = { latitude: number; longitude: number };

export function dailyPrayers(position: Position, date: Date) {
  const coordinates = new Coordinates(position.latitude, position.longitude);
  const parameters = CalculationMethod.MuslimWorldLeague();
  parameters.highLatitudeRule = HighLatitudeRule.recommended(coordinates);
  const times = new PrayerTimes(coordinates, date, parameters);
  return [
    { name: 'Fajr', time: times.fajr, hasAzan: true },
    { name: 'Sunrise', time: times.sunrise, hasAzan: false },
    { name: 'Dhuhr', time: times.dhuhr, hasAzan: true },
    { name: 'Asr', time: times.asr, hasAzan: true },
    { name: 'Maghrib', time: times.maghrib, hasAzan: true },
    { name: 'Isha', time: times.isha, hasAzan: true },
  ];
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
