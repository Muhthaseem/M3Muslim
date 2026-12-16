type Location = {
  latitude: number;
  longitude: number;
  countryCode?: string;
  country?: string;
  placeName?: string;
  area?: string;
};

type Point = [longitude: number, latitude: number];
type Polygon = Point[][];
type District = {
  properties: { shapeName: string };
  geometry: { type: 'Polygon'; coordinates: Polygon } | { type: 'MultiPolygon'; coordinates: Polygon[] };
};
type PrayerMinutes = [fajr: number, sunrise: number, dhuhr: number, standardAsr: number, hanafiAsr: number,
  maghrib: number, isha: number];
type Tables = Record<string, Record<string, PrayerMinutes>>;
export type AcjuTimetables = { annual: Tables; ramadan: Tables };

let timetables: AcjuTimetables = require('./acju/timetables.json');

export function setAcjuTimetables(updated: AcjuTimetables) {
  timetables = updated;
}

export const acjuTimetableUrl = 'https://www.acju.lk/prayer-times/';
const zones = [
  ['Colombo', 'Gampaha', 'Kalutara'],
  ['Jaffna'],
  ['Mullaitivu', 'Kilinochchi', 'Vavuniya'],
  ['Mannar', 'Puttalam'],
  ['Anuradhapura', 'Polonnaruwa'],
  ['Kurunegala'],
  ['Kandy', 'Matale', 'Nuwara Eliya'],
  ['Batticaloa', 'Ampara'],
  ['Trincomalee'],
  ['Badulla', 'Monaragala'],
  ['Ratnapura', 'Kegalle'],
  ['Galle', 'Matara'],
  ['Hambantota'],
];

function insideRing(longitude: number, latitude: number, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i];
    const [lastX, lastY] = ring[j];
    if ((y > latitude) !== (lastY > latitude) &&
      longitude < (lastX - x) * (latitude - y) / (lastY - y) + x) inside = !inside;
  }
  return inside;
}

const locationZones = new WeakMap<Location, number | undefined>();

export function acjuZone(location?: Location): number | undefined {
  if (!location) return undefined;
  if (locationZones.has(location)) return locationZones.get(location);
  const { countryCode, country, latitude, longitude } = location;
  if (countryCode && countryCode.toUpperCase() !== 'LK') return undefined;
  if (!countryCode && country && country.trim().toLowerCase() !== 'sri lanka') return undefined;
  if (latitude < 5.8 || latitude > 10 || longitude < 79.5 || longitude > 82) return undefined;

  const { features }: { features: District[] } = require('./acju/districts.json');
  const district = features.find(({ geometry }) => {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    return polygons.some(([outer, ...holes]) => insideRing(longitude, latitude, outer) &&
      !holes.some((hole) => insideRing(longitude, latitude, hole)));
  })?.properties.shapeName;
  const places = [location.placeName, location.area].map((name) => name?.toLowerCase().trim().replace(/ district$/u, ''));
  const confirmedSriLanka = !!(countryCode || country || district);
  const usesZoneTen = confirmedSriLanka && places.some((name) => name &&
    /^(padiyat[h]?alawa|dehiat[h]?t[h]?akandiya)\b/u.test(name));
  const zone = usesZoneTen ? 10 : zones.findIndex((names) => names.some((name) => district
    ? name === district : confirmedSriLanka && places.includes(name.toLowerCase()))) + 1;
  const selected = zone || undefined;
  locationZones.set(location, selected);
  return selected;
}

export function acjuPrayerMinutes(location: Location, date: Date): PrayerMinutes | undefined {
  const zone = acjuZone(location);
  if (!zone) return undefined;
  const monthDay = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return timetables.ramadan[zone]?.[`${date.getFullYear()}-${monthDay}`] ?? timetables.annual[zone]?.[monthDay];
}
