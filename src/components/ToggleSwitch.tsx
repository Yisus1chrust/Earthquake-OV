import React from 'react';

export interface SwitchOption<T extends number | boolean> {
  value: T;
  label: string;
}

interface ToggleSwitchProps<T extends number | boolean> {
  label: string;
  options: SwitchOption<T>[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/**
 * Hardware brushed-steel bat toggle switch with tactile detent positions
 * and crisp silk-screened position indicators.
 */
export function ToggleSwitch<T extends number | boolean>({
  label,
  options,
  value,
  disabled = false,
  onChange,
}: ToggleSwitchProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  // Horizontal bat tilt angle across 2 or 3 positions
  const tiltDeg =
    options.length === 2
      ? activeIndex === 0
        ? -24
        : 24
      : activeIndex === 0
        ? -28
        : activeIndex === 1
          ? 0
          : 28;

  const cycleNext = () => {
    const nextIdx = (activeIndex + 1) % options.length;
    onChange(options[nextIdx].value);
  };

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <span className="font-display text-[11px] font-bold tracking-[0.16em] uppercase text-zinc-400 leading-none">
        {label}
      </span>

      {/* Interactive segmented hardware detent rail */}
      <div className="flex items-center gap-2.5">
        {/* Metallic toggle bat button (cycles position on click) */}
        <button
          type="button"
          onClick={cycleNext}
          aria-label={`${label}: ${options[activeIndex]?.label ?? ''}. Click to switch`}
          className="group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-zinc-700/80 bg-[#0b0c0f] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)] outline-none focus-visible:ring-2 focus-visible:ring-red-500/80"
        >
          {/* Hex mounting bushing */}
          <div className="brushed-metal flex h-6 w-6 items-center justify-center rounded-full border border-zinc-500/50 shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
            <div className="h-3.5 w-3.5 rounded-full bg-[#09090b] shadow-[inset_0_2px_4px_rgba(0,0,0,0.95)]" />
          </div>

          {/* Articulated chrome bat lever */}
          <div
            className="pointer-events-none absolute bottom-1/2 left-1/2 origin-bottom transition-transform duration-150 ease-out"
            style={{
              transform: `translateX(-50%) rotate(${tiltDeg}deg)`,
            }}
          >
            <div
              className="h-4 w-[7px] rounded-t-full border border-zinc-300/40"
              style={{
                background:
                  'linear-gradient(90deg, #52525b 0%, #e4e4e7 38%, #a1a1aa 68%, #3f3f46 100%)',
                boxShadow: '0 2px 5px rgba(0,0,0,0.85)',
              }}
            />
          </div>
        </button>

        {/* Direct position selector buttons */}
        <div
          role="radiogroup"
          aria-label={label}
          className="flex items-center rounded-md border border-zinc-800/90 bg-[#0a0b0e] p-0.5 shadow-[inset_0_1px_4px_rgba(0,0,0,0.8)]"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onChange(opt.value)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold tracking-[0.06em] uppercase whitespace-nowrap shrink-0 rounded-[4px] transition-colors duration-150 outline-none focus-visible:ring-1 focus-visible:ring-red-500 ${
                  isSelected
                    ? disabled
                      ? 'bg-zinc-800 text-zinc-300'
                      : 'bg-red-700/90 text-white shadow-[0_0_10px_rgba(220,38,38,0.35)]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
