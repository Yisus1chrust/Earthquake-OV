import React, { useEffect, useState } from 'react';
import { MeterData } from '../types/plugin';

interface HardwareMeterProps {
  meterRef: React.MutableRefObject<MeterData>;
  bypass: boolean;
}

const SEGMENTS = 10;

/**
 * Hardware segmented LED meter strip (IN / OUT / SAT) reading lock-free
 * C++ processBlock peak/saturation values at 30 Hz.
 */
export const HardwareMeter: React.FC<HardwareMeterProps> = ({ meterRef, bypass }) => {
  const [levels, setLevels] = useState({ inLvl: 0, outLvl: 0, sat: 0 });

  useEffect(() => {
    const id = window.setInterval(() => {
      const m = meterRef.current;
      setLevels((prev) => {
        const nextIn = m.hasAudio ? m.inputLevel : 0;
        const nextOut = m.hasAudio ? m.outputLevel : 0;
        const nextSat = m.hasAudio && !bypass ? m.saturation : 0;
        if (
          Math.abs(prev.inLvl - nextIn) < 0.005 &&
          Math.abs(prev.outLvl - nextOut) < 0.005 &&
          Math.abs(prev.sat - nextSat) < 0.005
        ) {
          return prev;
        }
        return { inLvl: nextIn, outLvl: nextOut, sat: nextSat };
      });
    }, 33);
    return () => window.clearInterval(id);
  }, [meterRef, bypass]);

  const columns = [
    { label: 'IN', value: levels.inLvl },
    { label: 'OUT', value: levels.outLvl },
    { label: 'SAT', value: levels.sat },
  ];

  return (
    <div className="flex items-end gap-3 rounded-lg border border-zinc-800/80 bg-[#0a0b0e]/90 px-3.5 py-2.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)]">
      {/* dB scale labels */}
      <div className="flex h-[74px] flex-col justify-between pb-[15px] font-mono text-[9px] tabular-nums text-zinc-500 leading-none">
        <span>0</span>
        <span>-6</span>
        <span>-18</span>
      </div>

      {columns.map((col) => {
        const litCount = Math.round(Math.min(1, Math.max(0, col.value)) * SEGMENTS);
        return (
          <div key={col.label} className="flex flex-col items-center gap-1.5">
            <div className="flex flex-col-reverse gap-[3px]">
              {Array.from({ length: SEGMENTS }).map((_, idx) => {
                const isLit = idx < litCount;
                const isHot = idx >= 8;
                const isMid = idx >= 5 && idx < 8;
                let colorClass = 'bg-zinc-800/80';
                if (isLit) {
                  colorClass = isHot
                    ? 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.85)]'
                    : isMid
                      ? 'bg-red-600/90 shadow-[0_0_4px_rgba(220,38,38,0.55)]'
                      : 'bg-zinc-200/90';
                }
                return (
                  <div
                    key={idx}
                    className={`h-[3px] w-3.5 rounded-[1px] transition-colors duration-75 ${colorClass}`}
                  />
                );
              })}
            </div>
            <span className="font-mono text-[9px] font-medium tracking-[0.12em] text-zinc-400 leading-none">
              {col.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};
