export type ContinentName =
  | 'Africa'
  | 'Antarctica'
  | 'Asia'
  | 'Europe'
  | 'North America'
  | 'Oceania'
  | 'South America';

export type GlobeMapStyle = 'realistic' | 'political' | 'timezone' | 'minimal';

export type SolarPhase = 'Daytime' | 'Twilight' | 'Nighttime';

export type DayPeriod =
  | 'Early Morning'
  | 'Morning'
  | 'Afternoon'
  | 'Evening'
  | 'Night';

export type TourMode =
  | 'complete'
  | 'continents'
  | 'capitals'
  | 'timezone'
  | 'daynight'
  | 'custom';

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
}

export interface GeoPolygon {
  rings: number[][][]; // array of rings, each ring is array of [lng, lat]
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
}

export interface CountryRecord {
  cca2: string;
  cca3: string;
  ccn3: string;
  name: string;
  officialName: string;
  capital: string;
  lat: number;
  lng: number;
  capitalLat: number;
  capitalLng: number;
  continent: ContinentName;
  subregion: string;
  population: number;
  area: number;
  currencies: CurrencyInfo[];
  languages: string[];
  timezones: string[];
  primaryTimezone: string;
  flagEmoji: string;
  independent: boolean;
  polygons: GeoPolygon[];
  bbox: [number, number, number, number];
}

export interface CityRecord {
  id: string;
  name: string;
  country: string;
  cca2: string;
  cca3: string;
  lat: number;
  lng: number;
  population: number;
  timezone: string;
  isCapital: boolean;
  province: string;
}

export interface StateRecord {
  id: string;
  name: string;
  cca2: string;
  countryName: string;
  lat: number;
  lng: number;
  timezone: string;
  population: number;
  largestCity: string;
  cities: CityRecord[];
  type?: string;
  code?: string;
  region?: string;
}

export interface TimeSnapshot {
  timezone: string;
  time24: string;
  time12: string;
  shortTime24: string;
  shortTime12: string;
  dateFormatted: string;
  dateISO: string;
  weekday: string;
  hour: number;
  minute: number;
  second: number;
  offsetMinutes: number;
  offsetLabel: string;
  tzAbbrev: string;
  isDST: boolean;
  relativeDay: 'Yesterday' | 'Today' | 'Tomorrow';
  periodOfDay: DayPeriod;
  solarPhase: SolarPhase;
  solarAltitudeDeg: number;
}

export interface SolarTelemetry {
  sunrise: Date | null;
  sunset: Date | null;
  solarNoon: Date | null;
  dawn: Date | null;
  dusk: Date | null;
  daylightMinutes: number;
  polarState: 'normal' | 'midnight-sun' | 'polar-night';
}

export type ActiveSection =
  | 'explore'
  | 'clock'
  | 'map'
  | 'tour'
  | 'tools'
  | 'myworld';

export type ToolSubTab =
  | 'timemachine'
  | 'meeting'
  | 'compare'
  | 'analytics';

