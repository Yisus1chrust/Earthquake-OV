import React, { useState } from 'react';

const LOGO_PATH = '/assets/aistudio/MODULAR_SOUND_TECHNOLOGIES_V3.3_FONT_TBG_a208dbed.png';

/**
 * Dedicated silk-screened hardware branding plate for Modular Sound Technologies.
 * Renders the provided transparent PNG logo cleanly on the charcoal chassis with
 * a resilient SVG fallback.
 */
export const BrandPlate: React.FC = () => {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="flex items-center gap-3.5 select-none">
      {/* Recessed logo medallion slot */}
      <div className="flex h-[74px] w-[74px] shrink-0 items-center justify-center rounded-xl border border-zinc-800/80 bg-[#0b0c0f]/90 p-1.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.05)]">
        {!imgError ? (
          <img
            src={LOGO_PATH}
            alt="Modular Sound Technologies logo"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-contain invert brightness-95 opacity-95"
          />
        ) : (
          <svg
            viewBox="0 0 64 64"
            className="h-12 w-12 text-zinc-200"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            aria-label="Modular Sound Technologies emblem"
          >
            <circle cx="32" cy="32" r="27" />
            <path d="M18 44V20l14 17 14-17v24" strokeLinecap="square" strokeLinejoin="miter" />
          </svg>
        )}
      </div>

      {/* Silk-screened company nameplate */}
      <div className="flex flex-col justify-center leading-tight">
        <span className="font-display text-[15px] font-bold tracking-[0.14em] uppercase text-zinc-100">
          Modular Sound
        </span>
        <span className="font-display text-[12px] font-semibold tracking-[0.22em] uppercase text-red-500/90">
          Technologies
        </span>
      </div>
    </div>
  );
};
