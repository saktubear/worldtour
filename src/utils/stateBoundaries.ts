import * as THREE from 'three';
import type { CityRecord, CountryRecord, StateRecord } from '../types/world';
import { getStatesForCountry } from '../data/worldData';
import { latLngToVector3 } from './earthTextures';

export interface RawAdmin1Feature {
  id: string;
  name: string;
  type: string;
  lat: number;
  lng: number;
  code: string;
  region: string;
  population?: number;
  polys: number[][][]; // array of outer rings: [lng, lat][]
}

export interface Admin1StateRecord {
  id: string;
  name: string;
  cca2: string;
  countryName: string;
  type: string;
  code: string;
  region: string;
  lat: number;
  lng: number;
  timezone: string;
  population: number;
  largestCity: string;
  cities: CityRecord[];
  polys: number[][][];
  bbox: [number, number, number, number];
}

const admin1Cache = new Map<string, Admin1StateRecord[]>();
const pendingLoads = new Map<string, Promise<Admin1StateRecord[]>>();

function computeRingsBBox(polys: number[][][]): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const ring of polys) {
    for (const pt of ring) {
      if (pt[0] < minLng) minLng = pt[0];
      if (pt[0] > maxLng) maxLng = pt[0];
      if (pt[1] < minLat) minLat = pt[1];
      if (pt[1] > maxLat) maxLat = pt[1];
    }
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
    if (Math.abs(xi - xj) > 180) continue;
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function matchStateMetadata(
  raw: RawAdmin1Feature,
  country: CountryRecord,
  cityStates: StateRecord[]
): StateRecord | null {
  const normTarget = normalizeName(raw.name);
  const exact = cityStates.find((s) => normalizeName(s.name) === normTarget);
  if (exact) return exact;

  const partial = cityStates.find((s) => {
    const ns = normalizeName(s.name);
    return ns.includes(normTarget) || normTarget.includes(ns);
  });
  if (partial) return partial;

  // Spatial nearest fallback within ~3 degrees
  let best: StateRecord | null = null;
  let bestDist = 3.5;
  for (const s of cityStates) {
    const d = Math.hypot(s.lat - raw.lat, s.lng - raw.lng);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  if (best) return best;

  return {
    id: `${country.cca2}:${raw.id}`,
    name: raw.name,
    cca2: country.cca2,
    countryName: country.name,
    lat: raw.lat,
    lng: raw.lng,
    timezone: country.primaryTimezone,
    population: 0,
    largestCity: raw.name,
    cities: [],
  };
}

export async function loadAdmin1StatesForCountry(
  country: CountryRecord
): Promise<Admin1StateRecord[]> {
  const key = country.cca2.toUpperCase();
  const cached = admin1Cache.get(key);
  if (cached) return cached;

  const inflight = pendingLoads.get(key);
  if (inflight) return inflight;

  const promise = (async () => {
    const cityStates = getStatesForCountry(key);
    try {
      const res = await fetch(`/data/states/${key}.json`);
      if (!res.ok) {
        admin1Cache.set(key, []);
        return [];
      }
      const rawList = (await res.json()) as RawAdmin1Feature[];
      const enriched: Admin1StateRecord[] = rawList.map((raw) => {
        const meta = matchStateMetadata(raw, country, cityStates);
        return {
          id: `${key}:${raw.id}`,
          name: raw.name,
          cca2: key,
          countryName: country.name,
          type: raw.type || 'Region',
          code: raw.code || '',
          region: raw.region || '',
          lat: raw.lat,
          lng: raw.lng,
          timezone: meta?.timezone || country.primaryTimezone,
          population: raw.population && raw.population > 0 ? raw.population : meta?.population || 0,
          largestCity: meta?.largestCity || raw.name,
          cities: meta?.cities || [],
          polys: raw.polys,
          bbox: computeRingsBBox(raw.polys),
        };
      });
      admin1Cache.set(key, enriched);
      return enriched;
    } catch {
      admin1Cache.set(key, []);
      return [];
    } finally {
      pendingLoads.delete(key);
    }
  })();

  pendingLoads.set(key, promise);
  return promise;
}

export function findAdmin1StateAtLatLng(
  states: Admin1StateRecord[],
  lat: number,
  lng: number
): Admin1StateRecord | null {
  for (const st of states) {
    const [minLng, minLat, maxLng, maxLat] = st.bbox;
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;
    for (const ring of st.polys) {
      if (pointInRing(lng, lat, ring)) {
        return st;
      }
    }
  }
  return null;
}

export function buildAdmin1BordersGeometry(
  states: Admin1StateRecord[],
  radius = 1.0052
): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const st of states) {
    for (const ring of st.polys) {
      for (let i = 0; i < ring.length; i++) {
        const [lng1, lat1] = ring[i];
        const [lng2, lat2] = ring[(i + 1) % ring.length];
        if (Math.abs(lng1 - lng2) > 90) continue;
        const p1 = latLngToVector3(lat1, lng1, radius);
        const p2 = latLngToVector3(lat2, lng2, radius);
        positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geom;
}
