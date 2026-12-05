import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Compass,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sun,
  SunDim,
} from 'lucide-react';
import type { ContinentName, CountryRecord, StateRecord } from '../types/world';
import { ALL_COUNTRIES, CONTINENTS } from '../data/worldData';
import { formatClockInZone } from '../utils/timeEngine';
import { WorldGlobe3D } from './WorldGlobe3D';
import { CountryDetailDrawer } from './CountryDetailDrawer';

interface ExploreGlobeViewProps {
  referenceDate: Date;
  use24h: boolean;
  selectedCountry: CountryRecord | null;
  selectedState: StateRecord | null;
  homeBaseCountry: CountryRecord | null;
  onSetHomeBaseCountry: (country: CountryRecord | null) => void;
  onSelectCountry: (country: CountryRecord | null) => void;
  onSelectState: (state: StateRecord | null) => void;
  savedCountryCodes: string[];
  onToggleSaveCountry: (cca2: string) => void;
}

export const ExploreGlobeView: React.FC<ExploreGlobeViewProps> = ({
  referenceDate,
  use24h,
  selectedCountry,
  selectedState,
  homeBaseCountry,
  onSetHomeBaseCountry,
  onSelectCountry,
  onSelectState,
  savedCountryCodes,
  onToggleSaveCountry,
}) => {
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [continentFilter, setContinentFilter] = useState<ContinentName | 'All' | 'Saved'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showClouds, setShowClouds] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [daylightShading, setDaylightShading] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const [zoomStepSignal, setZoomStepSignal] = useState<{ delta: number; nonce: number } | null>(null);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat: number;
    lng: number;
    distance?: number;
    nonce: number;
  } | null>(null);

  const directoryCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_COUNTRIES.filter((c) => {
      if (continentFilter === 'Saved') {
        if (!savedCountryCodes.includes(c.cca2)) return false;
      } else if (continentFilter !== 'All' && c.continent !== continentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.capital.toLowerCase().includes(q) ||
        c.cca2.toLowerCase() === q
      );
    });
  }, [continentFilter, searchQuery, savedCountryCodes]);

  const handleFlyToLocation = (lat: number, lng: number, distance = 1.72) => {
    setFlyToTarget({ lat, lng, distance, nonce: Date.now() });
  };

  return (
    <div className="relative flex-1 flex overflow-hidden">
      {/* Main 3D Globe Stage */}
      <div className="relative flex-1 h-full overflow-hidden bg-[radial-gradient(circle_at_50%_48%,rgba(22,42,92,0.34),transparent_58%),#080c1b]">
        <WorldGlobe3D
          mapStyle="realistic"
          referenceDate={referenceDate}
          use24h={use24h}
          selectedCountry={selectedCountry}
          selectedState={selectedState}
          showClouds={showClouds}
          autoRotate={autoRotate}
          daylightShading={daylightShading}
          resetSignal={resetSignal}
          zoomStepSignal={zoomStepSignal}
          flyToTarget={flyToTarget}
          onSelectCountry={(c) => onSelectCountry(c)}
          onSelectState={(st) => onSelectState(st)}
        />

        {/* Minimal Top-Left Countries Directory Toggle & Home Base Pill */}
        <div className="absolute top-4 left-4 z-20 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDirectoryOpen((o) => !o)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0c1227]/85 backdrop-blur-xl border border-[rgba(178,197,255,0.18)] hover:border-[#63e4ee] text-xs font-medium text-white shadow-[0_12px_32px_rgba(0,0,0,0.5)] transition-all"
          >
            <Compass className="w-4 h-4 text-[#63e4ee]" />
            <span>Countries</span>
            {directoryOpen ? (
              <ChevronLeft className="w-3.5 h-3.5 text-[#a3aecb]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#a3aecb]" />
            )}
          </button>

          {homeBaseCountry && (
            <button
              type="button"
              onClick={() => onSelectCountry(homeBaseCountry)}
              title="Click to return to Home Base"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0c1227]/85 backdrop-blur-xl border border-[#75e2b0]/35 hover:border-[#75e2b0] text-xs text-[#e8fff4] transition-all"
            >
              <span>{homeBaseCountry.flagEmoji}</span>
              <span className="font-mono text-[11px] text-[#75e2b0]">Home:</span>
              <span className="font-medium">{homeBaseCountry.name}</span>
            </button>
          )}

          {selectedCountry && (
            <button
              type="button"
              onClick={() => {
                onSelectState(null);
                onSelectCountry(null);
              }}
              className="px-3 py-2 rounded-xl bg-[#0c1227]/85 backdrop-blur-xl border border-white/15 hover:border-[#ff8cc8] text-xs text-[#c0c9e1] hover:text-white transition-all"
            >
              Clear
            </button>
          )}
        </div>

        {/* Collapsible Country Directory Drawer */}
        <AnimatePresence>
          {directoryOpen && (
            <motion.div
              initial={{ opacity: 0, x: -28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -28 }}
              transition={{ type: 'spring', stiffness: 330, damping: 30 }}
              className="absolute top-16 left-4 bottom-20 w-[290px] sm:w-[315px] z-20 rounded-2xl bg-[#0c1227]/92 backdrop-blur-2xl border border-[rgba(178,197,255,0.18)] shadow-[0_24px_70px_rgba(0,0,0,0.7)] flex flex-col overflow-hidden"
            >
              <div className="p-3.5 border-b border-white/10 space-y-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#63e4ee] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter country or capital..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#080c1b]/90 border border-white/10 focus:border-[#63e4ee] outline-none text-xs text-white placeholder-[#a3aecb]"
                  />
                </div>
                <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setContinentFilter('All')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${
                      continentFilter === 'All'
                        ? 'bg-gradient-to-r from-[#67dfe9] to-[#9a86ff] text-[#091023] font-bold'
                        : 'bg-white/[0.05] text-[#a3aecb] hover:text-white'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setContinentFilter('Saved')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${
                      continentFilter === 'Saved'
                        ? 'bg-gradient-to-r from-[#67dfe9] to-[#9a86ff] text-[#091023] font-bold'
                        : 'bg-white/[0.05] text-[#a3aecb] hover:text-white'
                    }`}
                  >
                    <Bookmark className="w-2.5 h-2.5" />
                    <span>Saved ({savedCountryCodes.length})</span>
                  </button>
                  {CONTINENTS.map((cont) => (
                    <button
                      key={cont}
                      type="button"
                      onClick={() => setContinentFilter(cont)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all ${
                        continentFilter === cont
                          ? 'bg-gradient-to-r from-[#67dfe9] to-[#9a86ff] text-[#091023] font-bold'
                          : 'bg-white/[0.05] text-[#a3aecb] hover:text-white'
                      }`}
                    >
                      {cont}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {directoryCountries.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#a3aecb]">
                    {continentFilter === 'Saved'
                      ? 'Bookmark any country from its details panel to keep it here.'
                      : 'No matching countries found.'}
                  </div>
                ) : (
                  directoryCountries.map((c) => {
                    const isActive = selectedCountry?.cca2 === c.cca2;
                    return (
                      <button
                        key={c.cca2}
                        type="button"
                        onClick={() => onSelectCountry(c)}
                        className={`w-full px-3 py-2 rounded-xl text-left transition-all flex items-center justify-between gap-2 border ${
                          isActive
                            ? 'bg-[#63e4ee]/15 border-[#63e4ee] text-white'
                            : 'bg-transparent border-transparent hover:bg-white/[0.06] text-[#d6def8]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-lg leading-none shrink-0">{c.flagEmoji}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{c.name}</div>
                            <div className="text-[10px] text-[#a3aecb] truncate">{c.capital}</div>
                          </div>
                        </div>
                        <div className="text-[11px] font-mono text-[#63e4ee] tabular-nums shrink-0">
                          {formatClockInZone(referenceDate, c.primaryTimezone, use24h)}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Minimal Corner Utility Pill (Zoom, Lighting, Spin, Clouds, Reset) */}
        <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 p-1.5 rounded-2xl bg-[#0c1227]/88 backdrop-blur-2xl border border-[rgba(178,197,255,0.16)] shadow-[0_14px_40px_rgba(0,0,0,0.55)]">
          <button
            type="button"
            onClick={() => setZoomStepSignal({ delta: -0.35, nonce: Date.now() })}
            title="Zoom in"
            className="p-2 rounded-xl text-[#c0c9e1] hover:text-white hover:bg-white/[0.08] transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoomStepSignal({ delta: 0.35, nonce: Date.now() })}
            title="Zoom out"
            className="p-2 rounded-xl text-[#c0c9e1] hover:text-white hover:bg-white/[0.08] transition-all"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-white/10 mx-0.5" />

          <button
            type="button"
            onClick={() => setDaylightShading((v) => !v)}
            title={daylightShading ? 'Switch to full uniform lighting' : 'Switch to live solar day/night'}
            className={`p-2 rounded-xl transition-all ${
              daylightShading
                ? 'text-[#63e4ee] bg-[#63e4ee]/15'
                : 'text-amber-300 bg-amber-300/15'
            }`}
          >
            {daylightShading ? <SunDim className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setAutoRotate((r) => !r)}
            title={autoRotate ? 'Pause rotation' : 'Auto-rotate Earth'}
            className={`p-2 rounded-xl transition-all ${
              autoRotate
                ? 'text-[#a58bff] bg-[#a58bff]/18'
                : 'text-[#a3aecb] hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowClouds((c) => !c)}
            title={showClouds ? 'Hide cloud layer' : 'Show cloud layer'}
            className={`p-2 rounded-xl transition-all ${
              showClouds
                ? 'text-[#63e4ee] bg-[#63e4ee]/15'
                : 'text-[#a3aecb] hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectState(null);
              onSelectCountry(null);
              setResetSignal((n) => n + 1);
            }}
            title="Reset globe view"
            className="p-2 rounded-xl text-[#a3aecb] hover:text-white hover:bg-white/[0.08] transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right Slide-in Country & Clicked-State Detail Drawer */}
      <CountryDetailDrawer
        country={selectedCountry}
        selectedState={selectedState}
        homeBaseCountry={homeBaseCountry}
        onSetHomeBaseCountry={onSetHomeBaseCountry}
        referenceDate={referenceDate}
        use24h={use24h}
        onSelectState={(st) => onSelectState(st)}
        onFlyToLocation={handleFlyToLocation}
        onClose={() => {
          onSelectState(null);
          onSelectCountry(null);
        }}
        savedCountryCodes={savedCountryCodes}
        onToggleSaveCountry={onToggleSaveCountry}
      />
    </div>
  );
};
