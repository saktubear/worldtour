import React from 'react';
import { Globe2 } from 'lucide-react';

interface LoadingOverlayProps {
  visible: boolean;
}

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({ visible }) => {
  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080c1b] text-[#f4f6ff] transition-opacity duration-500">
      <div className="visual-glow" />
      <div className="relative w-24 h-24 flex items-center justify-center">
        <svg className="w-24 h-24 animate-spin" style={{ animationDuration: '9s' }} viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="rgba(99, 228, 238, 0.28)"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <circle cx="50" cy="6" r="3.5" fill="#63e4ee" />
        </svg>

        <div className="absolute w-12 h-12 rounded-2xl bg-gradient-to-br from-[#56dff1] to-[#8874ff] flex items-center justify-center text-[#091022] shadow-[0_0_32px_rgba(99,228,238,0.45)]">
          <Globe2 className="w-6 h-6" />
        </div>
      </div>

      <h1 className="mt-6 text-2xl font-display font-bold tracking-tight text-white">
        WorldTour
      </h1>
      <p className="mt-1.5 text-xs font-mono tracking-wider text-[#63e4ee]">
        INITIALIZING 3D EARTH &amp; GLOBAL TIME ENGINE
      </p>
    </div>
  );
};
