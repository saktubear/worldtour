import { feature } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson';
import worldAtlas50m from 'world-atlas/countries-50m.json';
import rawCountries from 'world-countries';
import ct from 'countries-and-timezones';
import { cityMapping } from 'city-timezones';
import { COUNTRY_POPULATIONS } from './populations';
import { STATE_TOTAL_POPULATIONS } from './statePopulations';
import type {
  CityRecord,
  ContinentName,
  CountryRecord,
  CurrencyInfo,
  GeoPolygon,
  StateRecord,
} from '../types/world';

// Primary timezone overrides for multi-timezone or overseas-territory-spanning nations
// so the national capital / main territory timezone is always listed first.
const PRIMARY_TIMEZONE_OVERRIDES: Record<string, string> = {
  US: 'America/New_York',
  CA: 'America/Toronto',
  RU: 'Europe/Moscow',
  BR: 'America/Sao_Paulo',
  AU: 'Australia/Sydney',
  ID: 'Asia/Jakarta',
  MX: 'America/Mexico_City',
  FR: 'Europe/Paris',
  GB: 'Europe/London',
  ES: 'Europe/Madrid',
  PT: 'Europe/Lisbon',
  DK: 'Europe/Copenhagen',
  NL: 'Europe/Amsterdam',
  NO: 'Europe/Oslo',
  NZ: 'Pacific/Auckland',
  CN: 'Asia/Shanghai',
  IN: 'Asia/Kolkata',
  NP: 'Asia/Kathmandu',
  KZ: 'Asia/Almaty',
  AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago',
  EC: 'America/Guayaquil',
  UA: 'Europe/Kyiv',
  CD: 'Africa/Kinshasa',
  MN: 'Asia/Ulaanbaatar',
  MY: 'Asia/Kuala_Lumpur',
  FM: 'Pacific/Pohnpei',
  KI: 'Pacific/Tarawa',
  PF: 'Pacific/Tahiti',
  UM: 'Pacific/Wake',
  AQ: 'Antarctica/McMurdo',
  GL: 'America/Nuuk',
  PG: 'Pacific/Port_Moresby',
  UZ: 'Asia/Tashkent',
  XK: 'Europe/Belgrade',
};

const FALLBACK_CONTINENT_TIMEZONE: Record<ContinentName, string> = {
  Africa: 'Africa/Nairobi',
  Antarctica: 'Antarctica/McMurdo',
  Asia: 'Asia/Tokyo',
  Europe: 'Europe/London',
  'North America': 'America/New_York',
  Oceania: 'Pacific/Auckland',
  'South America': 'America/Sao_Paulo',
};

function resolveContinent(region: string, subregion: string): ContinentName {
  if (region === 'Americas') {
    return subregion === 'South America' ? 'South America' : 'North America';
  }
  if (
    region === 'Africa' ||
    region === 'Antarctica' ||
    region === 'Asia' ||
    region === 'Europe' ||
    region === 'Oceania'
  ) {
    return region;
  }
  return 'Europe';
}

function computePolygonBBox(rings: number[][][]): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const ring of rings) {
    for (const pt of ring) {
      const lng = pt[0];
      const lat = pt[1];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return [minLng, minLat, maxLng, maxLat];
}

function extractPolygons(geometry: Geometry | null): GeoPolygon[] {
  if (!geometry) return [];
  const polys: GeoPolygon[] = [];
  if (geometry.type === 'Polygon') {
    const poly = geometry as Polygon;
    polys.push({
      rings: poly.coordinates,
      bbox: computePolygonBBox(poly.coordinates),
    });
  } else if (geometry.type === 'MultiPolygon') {
    const mp = geometry as MultiPolygon;
    for (const rings of mp.coordinates) {
      polys.push({
        rings,
        bbox: computePolygonBBox(rings),
      });
    }
  }
  return polys;
}

function mergeBBoxes(polys: GeoPolygon[]): [number, number, number, number] {
  if (polys.length === 0) return [0, 0, 0, 0];
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const p of polys) {
    if (p.bbox[0] < minLng) minLng = p.bbox[0];
    if (p.bbox[1] < minLat) minLat = p.bbox[1];
    if (p.bbox[2] > maxLng) maxLng = p.bbox[2];
    if (p.bbox[3] > maxLat) maxLat = p.bbox[3];
  }
  return [minLng, minLat, maxLng, maxLat];
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    // Skip seam jumps across the antimeridian
    if (Math.abs(xi - xj) > 180) continue;
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInGeoPolygon(lng: number, lat: number, poly: GeoPolygon): boolean {
  const [minLng, minLat, maxLng, maxLat] = poly.bbox;
  if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) return false;
  if (poly.rings.length === 0) return false;
  if (!pointInRing(lng, lat, poly.rings[0])) return false;
  // Exclude interior holes (e.g. Lesotho inside South Africa, Vatican/San Marino inside Italy)
  for (let i = 1; i < poly.rings.length; i++) {
    if (pointInRing(lng, lat, poly.rings[i])) return false;
  }
  return true;
}

// Build GeoJSON feature collection from bundled Natural Earth 50m TopoJSON
const atlasTopology = worldAtlas50m as unknown as Parameters<typeof feature>[0];
const atlasCountriesObj = (worldAtlas50m as unknown as {
  objects: { countries: Parameters<typeof feature>[1] };
}).objects.countries;

export const WORLD_GEOJSON = feature(
  atlasTopology,
  atlasCountriesObj
) as unknown as FeatureCollection<Geometry, { name?: string }>;

// Index GeoJSON features by padded ISO numeric ID & fallback name
const featuresByCcn3 = new Map<string, Feature<Geometry, { name?: string }>[]>();
const featuresByName = new Map<string, Feature<Geometry, { name?: string }>[]>();

for (const feat of WORLD_GEOJSON.features) {
  if (feat.id !== undefined && feat.id !== null) {
    const key = String(feat.id).padStart(3, '0');
    const arr = featuresByCcn3.get(key) ?? [];
    arr.push(feat);
    featuresByCcn3.set(key, arr);
  }
  const fName = feat.properties?.name?.toLowerCase().trim();
  if (fName) {
    const arr = featuresByName.get(fName) ?? [];
    arr.push(feat);
    featuresByName.set(fName, arr);
  }
}

// Index city-timezones by cca2 for capital coordinate & timezone matching
const citiesByIso2 = new Map<string, typeof cityMapping>();
for (const c of cityMapping) {
  if (!c.iso2 || !c.timezone) continue;
  const arr = citiesByIso2.get(c.iso2) ?? [];
  arr.push(c);
  citiesByIso2.set(c.iso2, arr);
}

// Build unified CountryRecord list
const countryList: CountryRecord[] = [];
const countryByCca2 = new Map<string, CountryRecord>();
const countryByCca3 = new Map<string, CountryRecord>();

for (const raw of rawCountries) {
  const continent = resolveContinent(raw.region, raw.subregion);
  const capitalName = raw.capital?.[0] || raw.name.common;
  const countryCities = citiesByIso2.get(raw.cca2) ?? [];

  // Match capital in cityMapping for accurate capital coords & timezone
  const normalizedCap = capitalName.toLowerCase();
  const matchedCapitalCity =
    countryCities.find((c) => c.city.toLowerCase() === normalizedCap) ||
    countryCities.find((c) => c.city_ascii.toLowerCase() === normalizedCap) ||
    countryCities.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0))[0];

  const ctInfo = ct.getCountry(raw.cca2);
  let tzList = ctInfo?.timezones ? [...ctInfo.timezones] : [];

  // Deduplicate and verify with Intl
  tzList = Array.from(new Set(tzList)).filter((tz) => {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  });

  if (tzList.length === 0 && matchedCapitalCity?.timezone) {
    tzList = [matchedCapitalCity.timezone];
  }
  if (tzList.length === 0) {
    tzList = [FALLBACK_CONTINENT_TIMEZONE[continent]];
  }

  let primaryTz =
    PRIMARY_TIMEZONE_OVERRIDES[raw.cca2] ||
    matchedCapitalCity?.timezone ||
    tzList[0];

  if (!tzList.includes(primaryTz)) {
    tzList = [primaryTz, ...tzList];
  } else {
    tzList = [primaryTz, ...tzList.filter((t) => t !== primaryTz)];
  }

  const currencies: CurrencyInfo[] = raw.currencies
    ? Object.entries(raw.currencies).map(([code, val]) => ({
        code,
        name: val.name,
        symbol: val.symbol || code,
      }))
    : [];

  const languages = raw.languages ? Object.values(raw.languages) : [];

  // Match geometries
  let matchedFeatures = raw.ccn3 ? featuresByCcn3.get(raw.ccn3) : undefined;
  if (!matchedFeatures) {
    matchedFeatures = featuresByName.get(raw.name.common.toLowerCase());
  }
  const polygons: GeoPolygon[] = [];
  if (matchedFeatures) {
    for (const f of matchedFeatures) {
      polygons.push(...extractPolygons(f.geometry));
    }
  }

  const bbox = mergeBBoxes(polygons);
  const lat = raw.latlng?.[0] ?? 0;
  const lng = raw.latlng?.[1] ?? 0;

  const record: CountryRecord = {
    cca2: raw.cca2,
    cca3: raw.cca3,
    ccn3: raw.ccn3 || '',
    name: raw.name.common,
    officialName: raw.name.official,
    capital: capitalName,
    lat,
    lng,
    capitalLat: matchedCapitalCity?.lat ?? lat,
    capitalLng: matchedCapitalCity?.lng ?? lng,
    continent,
    subregion: raw.subregion || raw.region || continent,
    population: COUNTRY_POPULATIONS[raw.cca2] ?? 0,
    area: raw.area || 0,
    currencies,
    languages,
    timezones: tzList,
    primaryTimezone: primaryTz,
    flagEmoji: raw.flag || '',
    independent: raw.independent ?? false,
    polygons,
    bbox,
  };

  countryList.push(record);
  countryByCca2.set(record.cca2, record);
  countryByCca3.set(record.cca3, record);
}

// Sort countries alphabetically by default
countryList.sort((a, b) => a.name.localeCompare(b.name));

export const ALL_COUNTRIES: CountryRecord[] = countryList;
export const COUNTRIES_WITH_GEOMETRY: CountryRecord[] = countryList.filter(
  (c) => c.polygons.length > 0
);

export function getCountryByCode(code: string): CountryRecord | undefined {
  const upper = code.toUpperCase();
  return countryByCca2.get(upper) ?? countryByCca3.get(upper);
}

/**
 * Spatial lookup: returns the exact country under (lat, lng).
 * Checks smallest area first when bounding boxes overlap (so Vatican, Monaco, Lesotho, Singapore win cleanly!).
 */
const COUNTRIES_SORTED_BY_AREA = [...COUNTRIES_WITH_GEOMETRY].sort(
  (a, b) => (a.area || 1e9) - (b.area || 1e9)
);

export function findCountryAtLatLng(lat: number, lng: number): CountryRecord | null {
  for (const country of COUNTRIES_SORTED_BY_AREA) {
    const [minLng, minLat, maxLng, maxLat] = country.bbox;
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;
    for (const poly of country.polygons) {
      if (pointInGeoPolygon(lng, lat, poly)) {
        return country;
      }
    }
  }
  return null;
}

// Build unified CityRecord database (all capitals + top world cities from city-timezones)
const builtCities: CityRecord[] = [];
const seenCityKeys = new Set<string>();

// 1. Ensure every country capital is included
for (const c of countryList) {
  if (!c.capital) continue;
  const key = `${c.cca2}:${c.capital.toLowerCase()}`;
  seenCityKeys.add(key);
  builtCities.push({
    id: `${c.cca2}-${c.capital.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: c.capital,
    country: c.name,
    cca2: c.cca2,
    cca3: c.cca3,
    lat: c.capitalLat,
    lng: c.capitalLng,
    population: c.population,
    timezone: c.primaryTimezone,
    isCapital: true,
    province: c.subregion,
  });
}

// 2. Add major cities from city-timezones (pop >= 150,000 or significant regional centers)
for (const item of cityMapping) {
  if (!item.iso2 || !item.timezone || !item.city) continue;
  const parent = countryByCca2.get(item.iso2);
  if (!parent) continue;
  const key = `${item.iso2}:${item.city.toLowerCase()}`;
  if (seenCityKeys.has(key)) continue;
  if ((item.pop || 0) < 100000) continue;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: item.timezone });
  } catch {
    continue;
  }
  seenCityKeys.add(key);
  builtCities.push({
    id: `${item.iso2}-${item.city_ascii.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.round(item.lat * 10)}`,
    name: item.city,
    country: parent.name,
    cca2: parent.cca2,
    cca3: parent.cca3,
    lat: item.lat,
    lng: item.lng,
    population: item.pop || 0,
    timezone: item.timezone,
    isCapital: false,
    province: item.province || parent.subregion,
  });
}

// Sort by capital / population prominence
builtCities.sort((a, b) => {
  if (a.isCapital !== b.isCapital) return a.isCapital ? -1 : 1;
  return b.population - a.population;
});

export const ALL_CITIES: CityRecord[] = builtCities;

// Build unified State / Province database grouped by (cca2, province) from city-timezones
const stateGroupMap = new Map<
  string,
  {
    name: string;
    cca2: string;
    countryName: string;
    cca3: string;
    rawCities: typeof cityMapping;
  }
>();

for (const item of cityMapping) {
  if (!item.iso2 || !item.timezone || !item.city) continue;
  const parent = countryByCca2.get(item.iso2);
  if (!parent) continue;
  const provinceName = (item.province || '').trim();
  if (!provinceName) continue;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: item.timezone });
  } catch {
    continue;
  }
  const groupKey = `${parent.cca2}:${provinceName.toLowerCase()}`;
  let grp = stateGroupMap.get(groupKey);
  if (!grp) {
    grp = {
      name: provinceName,
      cca2: parent.cca2,
      countryName: parent.name,
      cca3: parent.cca3,
      rawCities: [],
    };
    stateGroupMap.set(groupKey, grp);
  }
  grp.rawCities.push(item);
}

function normalizeStateKey(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]/g, ' ')
    .replace(
      /\b(state|province|provinces|provincia|citta|metropolitana|regione|region|regions|oblast|krai|prefecture|governorate|department|departement|autonomous|territory|territories|federal|capital|city|municipality|voivodeship|kraj|district|parish|county|metropolitan|borough|canton|zupanija|judet|republic|of|the|and|de|la|du|des|da|do|di|del|d|na|nad)\b/g,
      ' '
    )
    .replace(/[^a-z0-9]/g, '');
}

function lookupStateTotalPop(cca2: string, stateName: string, urbanFallback: number): number {
  const countryMap = STATE_TOTAL_POPULATIONS[cca2.toUpperCase()];
  if (countryMap) {
    const key = normalizeStateKey(stateName);
    if (key && countryMap[key]) return countryMap[key];
    if (key.length >= 2) {
      for (const [k, v] of Object.entries(countryMap)) {
        if (k.length >= 2 && (k.includes(key) || key.includes(k))) return v;
      }
    }
  }
  return urbanFallback;
}

const builtStates: StateRecord[] = [];
const statesByCca2 = new Map<string, StateRecord[]>();

for (const [, grp] of stateGroupMap.entries()) {
  const sortedRaw = grp.rawCities.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0));
  const topCity = sortedRaw[0];
  if (!topCity) continue;

  let weightSum = 0;
  let latSum = 0;
  let lngSum = 0;
  let urbanSum = 0;

  const cities: CityRecord[] = [];
  const seenCity = new Set<string>();

  for (const rc of sortedRaw) {
    const pop = Math.max(0, rc.pop || 0);
    const w = Math.max(1, pop);
    weightSum += w;
    latSum += rc.lat * w;
    lngSum += rc.lng * w;
    urbanSum += pop;

    const cKey = rc.city.toLowerCase();
    if (!seenCity.has(cKey) && cities.length < 18) {
      seenCity.add(cKey);
      const parent = countryByCca2.get(grp.cca2);
      cities.push({
        id: `${grp.cca2}-${grp.name}-${rc.city_ascii}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: rc.city,
        country: grp.countryName,
        cca2: grp.cca2,
        cca3: grp.cca3,
        lat: rc.lat,
        lng: rc.lng,
        population: pop,
        timezone: rc.timezone,
        isCapital: parent ? parent.capital.toLowerCase() === rc.city.toLowerCase() : false,
        province: grp.name,
      });
    }
  }

  const totalStatePop = lookupStateTotalPop(grp.cca2, grp.name, urbanSum);

  const stateRec: StateRecord = {
    id: `${grp.cca2}:${grp.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: grp.name,
    cca2: grp.cca2,
    countryName: grp.countryName,
    lat: latSum / weightSum,
    lng: lngSum / weightSum,
    timezone: topCity.timezone,
    population: totalStatePop,
    largestCity: topCity.city,
    cities,
  };

  builtStates.push(stateRec);
  const arr = statesByCca2.get(grp.cca2) ?? [];
  arr.push(stateRec);
  statesByCca2.set(grp.cca2, arr);
}

// Sort each country's states by total population descending, then name
for (const [cca2, list] of statesByCca2.entries()) {
  list.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name));
  statesByCca2.set(cca2, list);
}

builtStates.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name));

export const ALL_STATES: StateRecord[] = builtStates;

export function getStatesForCountry(cca2: string): StateRecord[] {
  const existing = statesByCca2.get(cca2.toUpperCase());
  if (existing && existing.length > 0) return existing;
  // Fallback for microstates/territories without province breakdown: expose capital / major city region
  const country = countryByCca2.get(cca2.toUpperCase());
  if (!country) return [];
  const countryCities = builtCities.filter((c) => c.cca2 === country.cca2).slice(0, 6);
  if (countryCities.length === 0) return [];
  return [
    {
      id: `${country.cca2}:capital-region`,
      name: `${country.capital || country.name} Capital Region`,
      cca2: country.cca2,
      countryName: country.name,
      lat: country.capitalLat,
      lng: country.capitalLng,
      timezone: country.primaryTimezone,
      population: country.population,
      largestCity: country.capital || country.name,
      cities: countryCities,
    },
  ];
}

// Top 1,800 cities with coords & population for rendering realistic city-lights on the night side of Earth
export const CITY_LIGHTS_DATA: Array<{ lat: number; lng: number; weight: number }> =
  cityMapping
    .filter((c) => typeof c.lat === 'number' && typeof c.lng === 'number' && (c.pop || 0) > 40000)
    .sort((a, b) => (b.pop || 0) - (a.pop || 0))
    .slice(0, 2200)
    .map((c) => ({
      lat: c.lat,
      lng: c.lng,
      weight: Math.min(1, Math.log10(Math.max(40000, c.pop || 40000)) / 7.2),
    }));

export const CONTINENTS: ContinentName[] = [
  'Africa',
  'Asia',
  'Europe',
  'North America',
  'Oceania',
  'South America',
  'Antarctica',
];
