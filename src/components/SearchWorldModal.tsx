import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Globe2, MapPin, Search, X } from 'lucide-react';
import type { CountryRecord, StateRecord } from '../types/world';
import { ALL_COUNTRIES, ALL_STATES, getCountryByCode } from '../data/worldData';
import { formatClockInZone } from '../utils/timeEngine';

interface SearchWorldModalProps {
  open: boolean;
  referenceDate: Date;
  use24h: boolean;
  onClose: () => void;
  onSelectCountry: (country: CountryRecord) => void;
  onSelectState: (country: CountryRecord, state: StateRecord) => void;
}

export const SearchWorldModal: React.FC<SearchWorldModalProps> = ({
  open,
  referenceDate,
  use24h,
  onClose,
  onSelectCountry,
  onSelectState,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  const { matchedCountries, matchedStates } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        matchedCountries: ALL_COUNTRIES.slice().sort((a, b) => b.population - a.population).slice(0, 8),
        matchedStates: [],
      };
    }

    const countries = ALL_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.capital.toLowerCase().includes(q) ||
        c.cca2.toLowerCase() === q ||
        c.cca3.toLowerCase() === q
    ).slice(0, 10);

    const states = ALL_STATES.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.largestCity.toLowerCase().includes(q) ||
        s.countryName.toLowerCase().includes(q)
    ).slice(0, 14);

    return { matchedCountries: countries, matchedStates: states };
  }, [query]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-[#050814]/75 backdrop-blur-md flex items-start justify-center pt-16 sm:pt-24 px-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl bg-[#0c1227] border border-[rgba(178,197,255,0.2)] shadow-[0_30px_90px_rgba(0,0,0,0.85)] overflow-hidden"
          >
            <div className="p-4 border-b border-white/10 flex items-center gap-3">
              <Search className="w-5 h-5 text-[#63e4ee] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any country, state, province, or capital..."
                className="flex-1 bg-transparent outline-none text-sm text-white placeholder-[#a3aecb]"
              />
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl bg-white/[0.06] text-[#a3aecb] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
              {matchedCountries.length > 0 && (
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#63e4ee] mb-2 px-1 flex items-center gap-1.5">
                    <Globe2 className="w-3 h-3" />
                    <span>Countries</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {matchedCountries.map((c) => (
                      <button
                        key={c.cca2}
                        type="button"
                        onClick={() => {
                          onSelectCountry(c);
                          onClose();
                        }}
                        className="p-2.5 rounded-xl bg-[#11182d]/85 hover:bg-[#151e38] border border-white/10 hover:border-[#63e4ee] text-left flex items-center justify-between gap-2 transition-all"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-xl shrink-0">{c.flagEmoji}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">{c.name}</div>
                            <div className="text-[10px] text-[#a3aecb] truncate">{c.capital}</div>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-[#63e4ee] tabular-nums shrink-0">
                          {formatClockInZone(referenceDate, c.primaryTimezone, use24h)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedStates.length > 0 && (
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#75e2b0] mb-2 px-1 flex items-center gap-1.5">
                    <MapPin className="w-3 h-3" />
                    <span>States &amp; Provinces</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {matchedStates.map((st) => {
                      const parent = getCountryByCode(st.cca2);
                      if (!parent) return null;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            onSelectState(parent, st);
                            onClose();
                          }}
                          className="p-2.5 rounded-xl bg-[#11182d]/85 hover:bg-[#151e38] border border-white/10 hover:border-[#75e2b0] text-left flex items-center justify-between gap-2 transition-all"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {st.name}
                            </div>
                            <div className="text-[10px] text-[#a3aecb] truncate">
                              {parent.flagEmoji} {st.countryName} • {st.largestCity}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-[#75e2b0] tabular-nums shrink-0">
                            {formatClockInZone(referenceDate, st.timezone, use24h)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedCountries.length === 0 && matchedStates.length === 0 && (
                <div className="py-10 text-center text-xs text-[#a3aecb]">
                  No countries or states found for "{query}".
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
