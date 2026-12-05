declare module 'world-atlas/countries-50m.json' {
  const value: {
    type: 'Topology';
    objects: {
      countries: {
        type: 'GeometryCollection';
        geometries: Array<{
          type: string;
          id?: string | number;
          properties: { name?: string };
          arcs?: unknown;
        }>;
      };
      land?: unknown;
    };
    arcs: number[][][];
    transform?: {
      scale: [number, number];
      translate: [number, number];
    };
  };
  export default value;
}

declare module 'world-atlas/countries-110m.json' {
  const value: {
    type: 'Topology';
    objects: {
      countries: {
        type: 'GeometryCollection';
        geometries: Array<{
          type: string;
          id?: string | number;
          properties: { name?: string };
          arcs?: unknown;
        }>;
      };
    };
    arcs: number[][][];
  };
  export default value;
}

declare module 'countries-and-timezones' {
  export interface CountryTzInfo {
    id: string;
    name: string;
    timezones: string[];
  }
  export interface TimezoneInfo {
    name: string;
    countries: string[];
    utcOffset: number;
    utcOffsetStr: string;
    dstOffset: number;
    dstOffsetStr: string;
    aliasOf: string | null;
  }
  export function getCountry(id: string): CountryTzInfo | null;
  export function getAllCountries(): Record<string, CountryTzInfo>;
  export function getAllTimezones(): Record<string, TimezoneInfo>;
  export function getTimezone(name: string): TimezoneInfo | null;
}

declare module 'city-timezones' {
  export interface CityData {
    city: string;
    city_ascii: string;
    lat: number;
    lng: number;
    pop: number;
    country: string;
    iso2: string;
    iso3: string;
    province: string;
    timezone: string;
  }
  export const cityMapping: CityData[];
}

declare module 'world-countries' {
  export interface WorldCountryRaw {
    name: {
      common: string;
      official: string;
    };
    cca2: string;
    ccn3: string;
    cca3: string;
    independent?: boolean;
    status?: string;
    unMember?: boolean;
    currencies?: Record<string, { name: string; symbol: string }>;
    capital?: string[];
    altSpellings?: string[];
    region: string;
    subregion: string;
    languages?: Record<string, string>;
    latlng: [number, number];
    landlocked?: boolean;
    borders?: string[];
    area: number;
    flag: string;
  }
  const countries: WorldCountryRaw[];
  export default countries;
}
