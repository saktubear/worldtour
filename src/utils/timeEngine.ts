import * as SunCalc from 'suncalc';
import type { DayPeriod, SolarPhase, SolarTelemetry, TimeSnapshot } from '../types/world';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(key: string, options: Intl.DateTimeFormatOptions, locale = 'en-US'): Intl.DateTimeFormat {
  const fullKey = `${locale}|${key}`;
  let fmt = formatterCache.get(fullKey);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(fullKey, fmt);
  }
  return fmt;
}

/**
 * Safely computes UTC offset in minutes for any IANA timezone at a given Date,
 * supporting half-hour (+05:30), quarter-hour (+05:45, +12:45), and DST changes.
 */
export function getOffsetMinutes(date: Date, timeZone: string): number {
  try {
    const fmt = getFormatter(`offset:${timeZone}`, {
      timeZone,
      timeZoneName: 'longOffset',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    if (tzPart === 'GMT' || tzPart === 'UTC') return 0;
    const match = tzPart.match(/GMT([+-])(\d{1,2}):?(\d{2})?/);
    if (match) {
      const sign = match[1] === '-' ? -1 : 1;
      const hours = parseInt(match[2], 10);
      const mins = match[3] ? parseInt(match[3], 10) : 0;
      return sign * (hours * 60 + mins);
    }
    // Fallback via wall-clock comparison
    const wallFmt = getFormatter(`wall:${timeZone}`, {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const wParts = Object.fromEntries(wallFmt.formatToParts(date).map((p) => [p.type, p.value]));
    const wallUtc = Date.UTC(
      Number(wParts.year),
      Number(wParts.month) - 1,
      Number(wParts.day),
      Number(wParts.hour === '24' ? '0' : wParts.hour),
      Number(wParts.minute),
      Number(wParts.second)
    );
    return Math.round((wallUtc - date.getTime()) / 60000);
  } catch {
    return 0;
  }
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const h = String(Math.floor(abs / 60)).padStart(2, '0');
  const m = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${h}:${m}`;
}

export function getTimeZoneAbbrev(date: Date, timeZone: string): string {
  try {
    const fmt = getFormatter(`abbr:${timeZone}`, {
      timeZone,
      timeZoneName: 'short',
    });
    const parts = fmt.formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isDaylightSavingTime(date: Date, timeZone: string): boolean {
  const jan = new Date(Date.UTC(date.getUTCFullYear(), 0, 1, 12, 0, 0));
  const jul = new Date(Date.UTC(date.getUTCFullYear(), 6, 1, 12, 0, 0));
  const janOff = getOffsetMinutes(jan, timeZone);
  const julOff = getOffsetMinutes(jul, timeZone);
  if (janOff === julOff) return false;
  const stdOffset = Math.min(janOff, julOff);
  return getOffsetMinutes(date, timeZone) > stdOffset;
}

export function getPeriodOfDay(hour: number): DayPeriod {
  if (hour >= 5 && hour < 8) return 'Early Morning';
  if (hour >= 8 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Night';
}

export function getSolarPhase(date: Date, lat: number, lng: number): { phase: SolarPhase; altitudeDeg: number } {
  const pos = SunCalc.getPosition(date, lat, lng);
  const altitudeDeg = (pos.altitude * 180) / Math.PI;
  if (altitudeDeg > 2) return { phase: 'Daytime', altitudeDeg };
  if (altitudeDeg >= -12) return { phase: 'Twilight', altitudeDeg };
  return { phase: 'Nighttime', altitudeDeg };
}

export function getTimeSnapshot(
  date: Date,
  timeZone: string,
  lat = 0,
  lng = 0
): TimeSnapshot {
  let validTz = timeZone;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
  } catch {
    validTz = 'UTC';
  }

  const partsFmt = getFormatter(`parts:${validTz}`, {
    timeZone: validTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'long',
    hour12: false,
  });

  const rawParts = partsFmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of rawParts) {
    map[p.type] = p.value;
  }

  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const dateISO = `${map.year}-${map.month}-${map.day}`;

  const time24 = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
  const shortTime24 = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const time12 = `${String(h12).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')} ${ampm}`;
  const shortTime12 = `${h12}:${String(minute).padStart(2, '0')} ${ampm}`;

  const dateFmt = getFormatter(`date:${validTz}`, {
    timeZone: validTz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const dateFormatted = dateFmt.format(date);

  const utcISO = date.toISOString().slice(0, 10);
  let relativeDay: 'Yesterday' | 'Today' | 'Tomorrow' = 'Today';
  if (dateISO < utcISO) relativeDay = 'Yesterday';
  else if (dateISO > utcISO) relativeDay = 'Tomorrow';

  const offsetMinutes = getOffsetMinutes(date, validTz);
  const offsetLabel = formatUtcOffset(offsetMinutes);
  const tzAbbrev = getTimeZoneAbbrev(date, validTz);
  const isDST = isDaylightSavingTime(date, validTz);
  const periodOfDay = getPeriodOfDay(hour);
  const { phase: solarPhase, altitudeDeg: solarAltitudeDeg } = getSolarPhase(date, lat, lng);

  return {
    timezone: validTz,
    time24,
    time12,
    shortTime24,
    shortTime12,
    dateFormatted,
    dateISO,
    weekday: map.weekday || '',
    hour,
    minute,
    second,
    offsetMinutes,
    offsetLabel,
    tzAbbrev,
    isDST,
    relativeDay,
    periodOfDay,
    solarPhase,
    solarAltitudeDeg,
  };
}

export function getSolarTelemetry(date: Date, lat: number, lng: number): SolarTelemetry {
  const times = SunCalc.getTimes(date, lat, lng);
  const sunrise = times.sunrise && !isNaN(times.sunrise.getTime()) ? times.sunrise : null;
  const sunset = times.sunset && !isNaN(times.sunset.getTime()) ? times.sunset : null;
  const solarNoon = times.solarNoon && !isNaN(times.solarNoon.getTime()) ? times.solarNoon : null;
  const dawn = times.dawn && !isNaN(times.dawn.getTime()) ? times.dawn : null;
  const dusk = times.dusk && !isNaN(times.dusk.getTime()) ? times.dusk : null;

  let daylightMinutes = 0;
  let polarState: 'normal' | 'midnight-sun' | 'polar-night' = 'normal';

  if (sunrise && sunset) {
    daylightMinutes = Math.max(0, Math.round((sunset.getTime() - sunrise.getTime()) / 60000));
  } else {
    const noonCheck = solarNoon ?? date;
    const alt = SunCalc.getPosition(noonCheck, lat, lng).altitude;
    if (alt > 0) {
      polarState = 'midnight-sun';
      daylightMinutes = 1440;
    } else {
      polarState = 'polar-night';
      daylightMinutes = 0;
    }
  }

  return {
    sunrise,
    sunset,
    solarNoon,
    dawn,
    dusk,
    daylightMinutes,
    polarState,
  };
}

export function formatClockInZone(date: Date, timeZone: string, use24h: boolean): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: !use24h,
    }).format(date);
  } catch {
    return '--:--';
  }
}

/**
 * Computes the real-time Subsolar Point (latitude & longitude where the Sun is directly overhead)
 * for accurate 3D Earth lighting and 2D Day/Night terminator visualization.
 */
export function getSubsolarPoint(date: Date): { lat: number; lng: number } {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = (date.getTime() - startOfYear) / 86400000;
  const fractionalYear = ((2 * Math.PI) / 365.2422) * (dayOfYear - 1);

  // Solar declination in radians
  const decl =
    0.006918 -
    0.399912 * Math.cos(fractionalYear) +
    0.070257 * Math.sin(fractionalYear) -
    0.006758 * Math.cos(2 * fractionalYear) +
    0.000907 * Math.sin(2 * fractionalYear) -
    0.002697 * Math.cos(3 * fractionalYear) +
    0.00148 * Math.sin(3 * fractionalYear);

  // Equation of time in minutes
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(fractionalYear) -
      0.032077 * Math.sin(fractionalYear) -
      0.014615 * Math.cos(2 * fractionalYear) -
      0.040849 * Math.sin(2 * fractionalYear));

  const utcMinutes =
    date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const trueSolarMinutes = utcMinutes + eqTime;
  let lng = 180 - (trueSolarMinutes / 4);
  if (lng > 180) lng -= 360;
  if (lng < -180) lng += 360;

  return {
    lat: (decl * 180) / Math.PI,
    lng,
  };
}

/**
 * Maps a UTC offset in minutes (-720 to +840) to a calibrated cartographic color
 * on an oceanic cyan -> cobalt -> violet -> amber spectrum.
 */
export function getOffsetColor(offsetMinutes: number): string {
  const normalized = Math.max(0, Math.min(1, (offsetMinutes + 720) / 1560));
  // Smooth multi-stop scientific palette
  const stops = [
    [99, 102, 241],   // -12: Indigo
    [59, 130, 246],   // -6: Cobalt
    [6, 182, 212],    // 0: Cyan
    [16, 185, 129],   // +4: Emerald-Teal
    [245, 158, 11],   // +9: Amber
    [168, 85, 247],   // +14: Violet
  ];
  const scaled = normalized * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const t = scaled - idx;
  const r = Math.round(stops[idx][0] + (stops[idx + 1][0] - stops[idx][0]) * t);
  const g = Math.round(stops[idx][1] + (stops[idx + 1][1] - stops[idx][1]) * t);
  const b = Math.round(stops[idx][2] + (stops[idx + 1][2] - stops[idx][2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}
