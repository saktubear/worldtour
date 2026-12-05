import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bookmark,
  Building2,
  Clock,
  Compass,
  Home,
  Languages,
  MapPin,
  Moon,
  Navigation,
  Plane,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { CountryRecord, StateRecord } from '../types/world';
import {
  formatClockInZone,
  getOffsetMinutes,
  getSolarTelemetry,
  getTimeSnapshot,
} from '../utils/timeEngine';

interface CountryDetailDrawerProps {
  country: CountryRecord | null;
  selectedState: StateRecord | null;
  homeBaseCountry: CountryRecord | null;
  onSetHomeBaseCountry: (country: CountryRecord | null) => void;
  referenceDate: Date;
  use24h: boolean;
  onSelectState: (state: StateRecord | null) => void;
  onFlyToLocation: (lat: number, lng: number, distance?: number) => void;
  onClose: () => void;
  savedCountryCodes: string[];
  onToggleSaveCountry: (cca2: string) => void;
}

function formatPopulation(pop: number): string {
  if (!pop || pop <= 0) return 'N/A';
  if (pop >= 1_000_000_000) return `${(pop / 1_000_000_000).toFixed(2)}B`;
  if (pop >= 1_000_000) return `${(pop / 1_000_000).toFixed(2)}M`;
  if (pop >= 1_000) return `${(pop / 1_000).toFixed(1)}K`;
  return pop.toLocaleString();
}

function formatArea(area: number): string {
  if (!area || area <= 0) return 'N/A';
  return `${Math.round(area).toLocaleString()} km²`;
}

function formatDaylight(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatHourDelta(deltaMinutes: number, originLabel: string): string {
  if (deltaMinutes === 0) return `Same time as ${originLabel}`;
  const hrs = Math.abs(deltaMinutes) / 60;
  const formatted = Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
  return deltaMinutes > 0
    ? `${formatted} ahead of ${originLabel}`
    : `${formatted} behind ${originLabel}`;
}

export const CountryDetailDrawer: React.FC<CountryDetailDrawerProps> = ({
  country,
  selectedState,
  homeBaseCountry,
  onSetHomeBaseCountry,
  referenceDate,
  use24h,
  onSelectState,
  onFlyToLocation,
  onClose,
  savedCountryCodes,
  onToggleSaveCountry,
}) => {
  const [previewTz, setPreviewTz] = useState<string | null>(null);

  useEffect(() => {
    setPreviewTz(null);
  }, [country?.cca2]);

  const activeState =
    selectedState && country && selectedState.cca2 === country.cca2 ? selectedState : null;

  const activeTimezone = useMemo(() => {
    if (!country) return 'UTC';
    if (activeState) return activeState.timezone;
    return previewTz || country.primaryTimezone;
  }, [country, activeState, previewTz]);

  const activeCoords = useMemo(() => {
    if (!country) return { lat: 0, lng: 0 };
    if (activeState) {
      return { lat: activeState.lat, lng: activeState.lng };
    }
    return { lat: country.capitalLat, lng: country.capitalLng };
  }, [country, activeState]);

  const snapshot = useMemo(() => {
    return getTimeSnapshot(referenceDate, activeTimezone, activeCoords.lat, activeCoords.lng);
  }, [referenceDate, activeTimezone, activeCoords.lat, activeCoords.lng]);

  const solar = useMemo(() => {
    return getSolarTelemetry(referenceDate, activeCoords.lat, activeCoords.lng);
  }, [referenceDate, activeCoords.lat, activeCoords.lng]);

  // Relative time delta & distance from Home Base (or user's local browser timezone)
  const comparisonTelemetry = useMemo(() => {
    if (!country) return null;
    if (homeBaseCountry && homeBaseCountry.cca2 !== country.cca2) {
      const homeOffset = getOffsetMinutes(referenceDate, homeBaseCountry.primaryTimezone);
      const deltaMins = snapshot.offsetMinutes - homeOffset;
      const distKm = Math.round(
        haversineKm(
          homeBaseCountry.capitalLat,
          homeBaseCountry.capitalLng,
          activeCoords.lat,
          activeCoords.lng
        )
      );
      const flightHours = distKm / 850;
      const fh = Math.floor(flightHours);
      const fm = Math.round((flightHours - fh) * 60);
      return {
        timeDeltaText: formatHourDelta(deltaMins, homeBaseCountry.name),
        distanceText: `${distKm.toLocaleString()} km`,
        flightText: `~${fh}h ${String(fm).padStart(2, '0')}m flight`,
      };
    }

    // Compare against user's local device clock
    const localOffset = -referenceDate.getTimezoneOffset();
    const deltaMins = snapshot.offsetMinutes - localOffset;
    return {
      timeDeltaText: formatHourDelta(deltaMins, 'your local time'),
      distanceText: null,
      flightText: null,
    };
  }, [country, homeBaseCountry, referenceDate, snapshot.offsetMinutes, activeCoords.lat, activeCoords.lng]);

  const isCountrySaved = country ? savedCountryCodes.includes(country.cca2) : false;
  const isHomeBase = country ? homeBaseCountry?.cca2 === country.cca2 : false;

  return (
    <AnimatePresence mode="wait">
      {country && (
        <motion.aside
          key={country.cca2}
          initial={{ opacity: 0, x: 36, scale: 0.98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 36, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          className="w-full lg:w-[420px] xl:w-[445px] shrink-0 h-full bg-[#0c1227]/92 backdrop-blur-2xl border-l border-[rgba(178,197,255,0.16)] flex flex-col overflow-hidden z-30 shadow-[-20px_0_60px_rgba(0,0,0,0.55)]"
        >
          {/* Top Country Header */}
          <div className="p-5 pb-4 border-b border-[rgba(178,197,255,0.13)] bg-gradient-to-br from-[#151e38]/90 via-[#11182d]/80 to-[#0c1227]/90">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-3xl shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
                  {country.flagEmoji || '🌍'}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#63e4ee] font-semibold">
                    {country.continent} • {country.subregion}
                  </div>
                  <h2 className="font-display font-bold text-xl text-white leading-tight truncate mt-0.5">
                    {country.name}
                  </h2>
                  <p className="text-xs text-[#a3aecb] truncate mt-0.5">
                    {country.officialName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onSetHomeBaseCountry(isHomeBase ? null : country)}
                  title={isHomeBase ? 'Clear Home Base' : 'Set as Home Base for distance & time comparison'}
                  className={`p-2 rounded-xl border transition-all ${
                    isHomeBase
                      ? 'bg-[#75e2b0]/20 border-[#75e2b0] text-[#75e2b0]'
                      : 'bg-white/[0.05] border-white/10 text-[#a3aecb] hover:text-white hover:border-[#75e2b0]/50'
                  }`}
                >
                  <Home className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSaveCountry(country.cca2)}
                  title={isCountrySaved ? 'Remove bookmark' : 'Bookmark country'}
                  className={`p-2 rounded-xl border transition-all ${
                    isCountrySaved
                      ? 'bg-[#63e4ee]/20 border-[#63e4ee] text-[#63e4ee]'
                      : 'bg-white/[0.05] border-white/10 text-[#a3aecb] hover:text-white hover:border-[#63e4ee]/50'
                  }`}
                >
                  <Bookmark className={`w-4 h-4 ${isCountrySaved ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  title="Close panel"
                  className="p-2 rounded-xl bg-white/[0.05] border border-white/10 text-[#a3aecb] hover:text-white hover:border-white/25 transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Live Clock & Solar Telemetry */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-[#151e38] via-[#11182d] to-[#1a183b] border border-[rgba(178,197,255,0.16)] shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-[#63e4ee] uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {activeState ? `${activeState.name} Local Time` : 'Local Time'}
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-[#c0c9e1]">
                  {snapshot.relativeDay}
                </span>
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-3">
                <div className="font-mono font-bold text-3xl text-white tracking-tight tabular-nums leading-none">
                  {use24h ? snapshot.time24 : snapshot.time12}
                </div>
                <div className="text-right">
                  <div className="text-xs font-mono font-semibold text-[#a58bff]">
                    {snapshot.offsetLabel} ({snapshot.tzAbbrev})
                  </div>
                  <div className="text-[11px] text-[#a3aecb] mt-0.5">
                    {snapshot.dateFormatted}
                  </div>
                </div>
              </div>

              {comparisonTelemetry && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c7d4f5]">
                  <span>{comparisonTelemetry.timeDeltaText}</span>
                  {comparisonTelemetry.distanceText && (
                    <span className="inline-flex items-center gap-1 font-mono text-[#75e2b0]">
                      <Plane className="w-3 h-3" />
                      <span>
                        {comparisonTelemetry.distanceText} ({comparisonTelemetry.flightText})
                      </span>
                    </span>
                  )}
                </div>
              )}

              <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-3 gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 text-[#c0c9e1]">
                  {snapshot.solarPhase === 'Daytime' ? (
                    <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  ) : snapshot.solarPhase === 'Twilight' ? (
                    <Sunrise className="w-3.5 h-3.5 text-[#ff8cc8] shrink-0" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-[#a58bff] shrink-0" />
                  )}
                  <span className="truncate">{snapshot.solarPhase}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[#c0c9e1] font-mono tabular-nums">
                  <Sunrise className="w-3.5 h-3.5 text-[#63e4ee] shrink-0" />
                  <span>
                    {solar.sunrise
                      ? formatClockInZone(solar.sunrise, activeTimezone, use24h)
                      : solar.polarState === 'midnight-sun'
                        ? '24h Sun'
                        : 'Polar'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[#c0c9e1] font-mono tabular-nums justify-end">
                  <Sunset className="w-3.5 h-3.5 text-[#ff8cc8] shrink-0" />
                  <span>
                    {solar.sunset
                      ? formatClockInZone(solar.sunset, activeTimezone, use24h)
                      : formatDaylight(solar.daylightMinutes)}
                  </span>
                </div>
              </div>

              {snapshot.isDST && (
                <div className="mt-2.5 text-[10px] font-mono text-[#75e2b0] flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3" />
                  <span>Daylight Saving Time active</span>
                </div>
              )}
            </div>

            {/* State Information ONLY shown when a state region is clicked */}
            <AnimatePresence mode="wait">
              {activeState ? (
                <motion.div
                  key={activeState.id}
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 340, damping: 28 }}
                  className="space-y-4"
                >
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-[#17284b] via-[#121c38] to-[#211a47] border border-[#75e2b0]/55 shadow-[0_14px_40px_rgba(117,226,176,0.14)] space-y-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectState(null)}
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-[#63e4ee] hover:underline mb-1.5"
                        >
                          <ArrowLeft className="w-3 h-3" />
                          <span>Back to {country.name}</span>
                        </button>
                        <div className="flex items-center gap-2 flex-wrap">
                          <MapPin className="w-4 h-4 text-[#75e2b0] shrink-0" />
                          <h3 className="font-display font-bold text-xl text-white leading-tight">
                            {activeState.name}
                          </h3>
                        </div>
                        <p className="text-xs text-[#a3aecb] mt-1">
                          {activeState.type || 'Administrative Region'}
                          {activeState.code ? ` • ${activeState.code}` : ''}
                          {activeState.region ? ` • ${activeState.region}` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onFlyToLocation(activeState.lat, activeState.lng, 1.65)}
                        className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#67dfe9] to-[#9a86ff] text-[#091023] text-[11px] font-bold hover:brightness-110 transition-all shrink-0"
                      >
                        Zoom
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-xl bg-[#080c1b]/70 border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-[#a3aecb]">
                          Principal City
                        </div>
                        <div className="text-xs font-semibold text-white truncate mt-0.5">
                          {activeState.largestCity}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#080c1b]/70 border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-[#a3aecb]">
                          Total Population
                        </div>
                        <div className="text-xs font-semibold text-white tabular-nums mt-0.5">
                          {formatPopulation(activeState.population)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#080c1b]/70 border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-[#a3aecb]">
                          Time Zone
                        </div>
                        <div className="text-[11px] font-mono text-[#63e4ee] truncate mt-0.5">
                          {activeState.timezone.replace(/_/g, ' ')}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#080c1b]/70 border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-[#a3aecb]">
                          Coordinates
                        </div>
                        <div className="text-[11px] font-mono text-white tabular-nums mt-0.5">
                          {activeState.lat.toFixed(2)}°, {activeState.lng.toFixed(2)}°
                        </div>
                      </div>
                    </div>

                    {activeState.cities.length > 0 && (
                      <div>
                        <div className="text-[10px] font-mono uppercase text-[#a3aecb] mb-1.5">
                          Cities in {activeState.name}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {activeState.cities.slice(0, 12).map((city) => (
                            <button
                              key={city.id}
                              type="button"
                              onClick={() => onFlyToLocation(city.lat, city.lng, 1.56)}
                              className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-[#75e2b0]/20 border border-white/10 hover:border-[#75e2b0]/60 text-[11px] text-white transition-all flex items-center gap-1.5"
                            >
                              <span>{city.name}</span>
                              {city.population > 0 && (
                                <span className="text-[10px] font-mono text-[#a3aecb]">
                                  {formatPopulation(city.population)}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="country-overview"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  {/* Quiet boundary interaction hint without revealing any state names */}
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#11182d]/80 border border-[rgba(99,228,238,0.28)] flex items-center gap-2.5 text-xs text-[#c7d4f5]">
                    <MapPin className="w-4 h-4 text-[#63e4ee] shrink-0" />
                    <span>Click any region inside the borders on the globe to inspect that state.</span>
                  </div>

                  {/* Basic Country Information Grid */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3.5 rounded-2xl bg-[#11182d]/85 border border-[rgba(178,197,255,0.12)]">
                      <div className="text-[10px] font-mono uppercase text-[#a3aecb] flex items-center gap-1.5">
                        <Building2 className="w-3 h-3 text-[#63e4ee]" />
                        <span>Capital</span>
                      </div>
                      <div className="mt-1 font-display font-semibold text-sm text-white truncate">
                        {country.capital || 'N/A'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#11182d]/85 border border-[rgba(178,197,255,0.12)]">
                      <div className="text-[10px] font-mono uppercase text-[#a3aecb] flex items-center gap-1.5">
                        <Users className="w-3 h-3 text-[#a58bff]" />
                        <span>Total Population</span>
                      </div>
                      <div className="mt-1 font-display font-semibold text-sm text-white tabular-nums">
                        {formatPopulation(country.population)}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#11182d]/85 border border-[rgba(178,197,255,0.12)]">
                      <div className="text-[10px] font-mono uppercase text-[#a3aecb] flex items-center gap-1.5">
                        <Compass className="w-3 h-3 text-[#75e2b0]" />
                        <span>Total Area</span>
                      </div>
                      <div className="mt-1 font-display font-semibold text-sm text-white tabular-nums">
                        {formatArea(country.area)}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#11182d]/85 border border-[rgba(178,197,255,0.12)]">
                      <div className="text-[10px] font-mono uppercase text-[#a3aecb] flex items-center gap-1.5">
                        <Navigation className="w-3 h-3 text-[#ff8cc8]" />
                        <span>Coordinates</span>
                      </div>
                      <div className="mt-1 font-mono text-xs text-white tabular-nums">
                        {country.lat.toFixed(2)}°, {country.lng.toFixed(2)}°
                      </div>
                    </div>
                  </div>

                  {/* Currencies & Languages */}
                  <div className="space-y-2.5">
                    <div className="p-3.5 rounded-2xl bg-[#11182d]/85 border border-[rgba(178,197,255,0.12)]">
                      <div className="text-[10px] font-mono uppercase text-[#a3aecb] flex items-center gap-1.5">
                        <Wallet className="w-3 h-3 text-[#63e4ee]" />
                        <span>Currencies</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {country.currencies.length > 0 ? (
                          country.currencies.map((cur) => (
                            <span
                              key={cur.code}
                              className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-xs text-white"
                            >
                              <span className="font-mono text-[#63e4ee] mr-1">{cur.symbol}</span>
                              {cur.name} ({cur.code})
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-[#a3aecb]">No official currency listed</span>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#11182d]/85 border border-[rgba(178,197,255,0.12)]">
                      <div className="text-[10px] font-mono uppercase text-[#a3aecb] flex items-center gap-1.5">
                        <Languages className="w-3 h-3 text-[#a58bff]" />
                        <span>Languages</span>
                      </div>
                      <div className="mt-1 text-xs text-[#e2e8ff] leading-relaxed">
                        {country.languages.length > 0 ? country.languages.join(' · ') : 'N/A'}
                      </div>
                    </div>
                  </div>

                  {/* National Time Zones */}
                  <div className="p-3.5 rounded-2xl bg-[#11182d]/85 border border-[rgba(178,197,255,0.12)]">
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-[10px] font-mono uppercase text-[#a3aecb]">
                        Time Zones ({country.timezones.length})
                      </div>
                      <span className="text-[10px] font-mono text-[#63e4ee]">
                        ISO: {country.cca2} / {country.cca3}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                      {country.timezones.map((tz) => {
                        const isActive = activeTimezone === tz;
                        return (
                          <button
                            key={tz}
                            type="button"
                            onClick={() => setPreviewTz(tz)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all border ${
                              isActive
                                ? 'bg-[#63e4ee]/20 border-[#63e4ee] text-white'
                                : 'bg-white/[0.04] border-white/10 text-[#a3aecb] hover:text-white hover:border-white/25'
                            }`}
                          >
                            {tz.replace(/_/g, ' ')} • {formatClockInZone(referenceDate, tz, use24h)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
