import React, { useState } from 'react';

interface FootswitchProps {
  active: boolean;
  onToggle: () => void;
}

/**
 * Heavy-duty cast-metal true-bypass stomp switch with faceted crimson jewel LED
 * and explicit non-hue-only silk-screened Active / Bypass readout.
 */
export const Footswitch: React.FC<FootswitchProps> = ({ active, onToggle }) => {
  const [pressed, setPressed] = useState(false);

  return (
    <div className="flex flex-col items-center gap-2.5 select-none">
      {/* Faceted crimson jewel LED + explicit status legend */}
      <div className="flex items-center gap-2">
        <div className="flex h-5 w-5 items-center justify-center rounded-full border border-zinc-600/70 bg-[#09090b] p-[2px] shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
          <div
            className={`h-full w-full rounded-full transition-all duration-150 ${
              active ? 'jewel-led-on' : 'jewel-led-off'
            }`}
          />
        </div>
        <span
          className={`font-display text-[12px] font-bold tracking-[0.18em] uppercase ${
            active ? 'text-red-400' : 'text-zinc-500'
          }`}
        >
          {active ? 'Engaged' : 'Bypass'}
        </span>
      </div>

      {/* Mechanical stomp actuator assembly */}
      <button
        type="button"
        aria-pressed={active}
        aria-label={active ? 'Bypass Earthquake OV pedal' : 'Engage Earthquake OV pedal'}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        onClick={onToggle}
        className="group relative flex h-[76px] w-[76px] items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-red-500/80 focus-visible:ring-offset-4 focus-visible:ring-offset-[#101114]"
      >
        {/* Outer recessed washer ring */}
        <div
          className="absolute inset-0 rounded-full border border-zinc-700/80 bg-[#0a0b0d]"
          style={{
            boxShadow:
              '0 10px 22px rgba(0,0,0,0.88), inset 0 2px 5px rgba(0,0,0,0.92), 0 1px 0 rgba(255,255,255,0.08)',
          }}
        />

        {/* Threaded hex nut ring */}
        <div
          className="brushed-metal absolute inset-[6px] rounded-full border border-zinc-400/35"
          style={{
            boxShadow: '0 4px 10px rgba(0,0,0,0.8), inset 0 1px 2px rgba(255,255,255,0.45)',
          }}
        />

        {/* Inner dark collar */}
        <div className="absolute inset-[14px] rounded-full bg-[#111216] shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)]" />

        {/* Brushed stainless plunger cap */}
        <div
          className="relative flex h-[40px] w-[40px] items-center justify-center rounded-full border border-zinc-300/45 transition-transform duration-100"
          style={{
            transform: pressed ? 'scale(0.92)' : 'scale(1)',
            background:
              'radial-gradient(circle at 32% 28%, #f4f4f5 0%, #a1a1aa 36%, #52525b 74%, #27272a 100%)',
            boxShadow: pressed
              ? '0 1px 3px rgba(0,0,0,0.9), inset 0 2px 4px rgba(0,0,0,0.5)'
              : '0 6px 12px rgba(0,0,0,0.9), inset 0 1px 2px rgba(255,255,255,0.75)',
          }}
        >
          {/* Subtle concentric lathe lines */}
          <div className="h-[26px] w-[26px] rounded-full border border-white/25" />
        </div>
      </button>
    </div>
  );
};
