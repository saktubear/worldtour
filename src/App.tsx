import React, { useEffect, useState } from 'react';
import { Globe2, Search, Shuffle, Volume2, VolumeX } from 'lucide-react';
import type { CountryRecord, StateRecord } from './types/world';
import { ALL_COUNTRIES, getCountryByCode } from './data/worldData';
import { soundEngine } from './utils/sound';
import { LoadingOverlay } from './components/LoadingOverlay';
import { ExploreGlobeView } from './components/ExploreGlobeView';
import { SearchWorldModal } from './components/SearchWorldModal';

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [selectedCountry, setSelectedCountry] = useState<CountryRecord | null>(null);
  const [selectedState, setSelectedState] = useState<StateRecord | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const [referenceDate, setReferenceDate] = useState<Date>(() => new Date());
  const [use24h, setUse24h] = useState<boolean>(() =>
    readStoredJson<boolean>('worldtour_use24h', true)
  );
  const [soundMuted, setSoundMuted] = useState<boolean>(() =>
    readStoredJson<boolean>('worldtour_muted', true)
  );
  const [savedCountryCodes, setSavedCountryCodes] = useState<string[]>(() =>
    readStoredJson<string[]>('worldtour_saved_countries', [])
  );
  const [homeBaseCode, setHomeBaseCode] = useState<string | null>(() =>
    readStoredJson<string | null>('worldtour_home_base', null)
  );

  const homeBaseCountry = homeBaseCode ? getCountryByCode(homeBaseCode) ?? null : null;

  // Live 1-second clock tick
  useEffect(() => {
    const interval = window.setInterval(() => {
      setReferenceDate(new Date());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    localStorage.setItem('worldtour_use24h', JSON.stringify(use24h));
  }, [use24h]);

  useEffect(() => {
    soundEngine.setMuted(soundMuted);
    localStorage.setItem('worldtour_muted', JSON.stringify(soundMuted));
  }, [soundMuted]);

  useEffect(() => {
    localStorage.setItem('worldtour_saved_countries', JSON.stringify(savedCountryCodes));
  }, [savedCountryCodes]);

  useEffect(() => {
    localStorage.setItem('worldtour_home_base', JSON.stringify(homeBaseCode));
  }, [homeBaseCode]);

  // Global keyboard shortcuts (Cmd/Ctrl + K for Search, Escape to close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((s) => !s);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectCountry = (country: CountryRecord | null) => {
    if (country) soundEngine.playSelect();
    setSelectedCountry(country);
    setSelectedState(null);
  };

  const handleSelectState = (state: StateRecord | null) => {
    if (state) soundEngine.playSelect();
    setSelectedState(state);
  };

  const handleSelectStateFromSearch = (country: CountryRecord, state: StateRecord) => {
    soundEngine.playSelect();
    setSelectedCountry(country);
    setSelectedState(state);
  };

  const handleRandomCountry = () => {
    const pick = ALL_COUNTRIES[Math.floor(Math.random() * ALL_COUNTRIES.length)];
    if (pick) {
      handleSelectCountry(pick);
    }
  };

  const toggleSaveCountry = (cca2: string) => {
    soundEngine.playSelect();
    setSavedCountryCodes((prev) =>
      prev.includes(cca2) ? prev.filter((id) => id !== cca2) : [cca2, ...prev]
    );
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#080c1b] text-[#f4f6ff] font-sans">
      <LoadingOverlay visible={loading} />

      {/* Clean Minimal Header */}
      <header className="h-[66px] shrink-0 bg-[#080c1b]/85 backdrop-blur-xl border-b border-[rgba(178,197,255,0.13)] px-4 sm:px-8 flex items-center justify-between gap-4 z-40">
        <button
          type="button"
          onClick={() => {
            setSelectedState(null);
            setSelectedCountry(null);
          }}
          className="flex items-center gap-3 text-left shrink-0 group"
        >
          <div className="w-[34px] h-[34px] rounded-[11px] bg-gradient-to-br from-[#56dff1] to-[#8874ff] flex items-center justify-center text-[#091022] font-bold shadow-[0_0_24px_rgba(107,122,255,0.38)] group-hover:scale-105 transition-transform">
            <Globe2 className="w-5 h-5" />
          </div>
          <span className="font-display font-bold text-xl tracking-tight text-white">
            WorldTour
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.05] border border-[rgba(178,197,255,0.14)] hover:border-[#63e4ee] text-xs text-[#a3aecb] hover:text-white transition-all whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5 text-[#63e4ee]" />
            <span className="hidden sm:inline">Search country or state...</span>
            <span className="hidden md:inline text-[10px] font-mono text-[#a3aecb]">⌘K</span>
          </button>

          <button
            type="button"
            onClick={() => setUse24h((v) => !v)}
            title="Toggle 12h / 24h format"
            className="px-2.5 py-2 rounded-xl bg-white/[0.05] border border-[rgba(178,197,255,0.14)] hover:border-[#63e4ee] text-[11px] font-mono text-[#c0c9e1] hover:text-white transition-all"
          >
            {use24h ? '24H' : '12H'}
          </button>

          <button
            type="button"
            onClick={handleRandomCountry}
            title="Fly to a random country"
            className="w-9 h-9 rounded-xl bg-white/[0.05] border border-[rgba(178,197,255,0.14)] hover:border-[#63e4ee] hover:bg-[#63e4ee]/15 text-[#63e4ee] hover:text-white flex items-center justify-center transition-all"
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSoundMuted((m) => !m)}
            title={soundMuted ? 'Enable subtle UI sounds' : 'Mute UI sounds'}
            className="p-2 rounded-xl bg-white/[0.05] border border-[rgba(178,197,255,0.14)] hover:border-[#63e4ee] text-[#a3aecb] hover:text-white transition-all"
          >
            {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#63e4ee]" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden relative">
        <ExploreGlobeView
          referenceDate={referenceDate}
          use24h={use24h}
          selectedCountry={selectedCountry}
          selectedState={selectedState}
          homeBaseCountry={homeBaseCountry}
          onSetHomeBaseCountry={(c) => {
            soundEngine.playSelect();
            setHomeBaseCode(c ? c.cca2 : null);
          }}
          onSelectCountry={handleSelectCountry}
          onSelectState={handleSelectState}
          savedCountryCodes={savedCountryCodes}
          onToggleSaveCountry={toggleSaveCountry}
        />
      </main>

      <SearchWorldModal
        open={searchOpen}
        referenceDate={referenceDate}
        use24h={use24h}
        onClose={() => setSearchOpen(false)}
        onSelectCountry={handleSelectCountry}
        onSelectState={handleSelectStateFromSearch}
      />
    </div>
  );
}
