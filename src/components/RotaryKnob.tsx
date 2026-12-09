import React, { useCallback, useRef, useState } from 'react';
import {
  normalizedToValue,
  ParamSpec,
  valueToNormalized,
} from '../types/plugin';

interface RotaryKnobProps {
  spec: ParamSpec;
  value: number;
  disabled?: boolean;
  accent?: 'crimson' | 'ember';
  size?: 'md' | 'lg';
  onChange: (value: number) => void;
  onGestureStart: () => void;
  onGestureEnd: () => void;
}

const START_ANGLE = -135;
const END_ANGLE = 135;
const TOTAL_SWEEP = END_ANGLE - START_ANGLE;
const TICK_COUNT = 13;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  if (Math.abs(endAngle - startAngle) < 0.01) return '';
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  spec,
  value,
  disabled = false,
  accent = 'crimson',
  size = 'md',
  onChange,
  onGestureStart,
  onGestureEnd,
}) => {
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ y: number; norm: number } | null>(null);

  const norm = valueToNormalized(spec, value);
  const angle = START_ANGLE + norm * TOTAL_SWEEP;

  const isLarge = size === 'lg';
  const svgSize = isLarge ? 96 : 84;
  const center = svgSize / 2;
  const arcRadius = isLarge ? 41 : 36;
  const capSize = isLarge ? 64 : 56;

  const commitNorm = useCallback(
    (nextNorm: number) => {
      const clamped = Math.min(1, Math.max(0, nextNorm));
      const nextVal = normalizedToValue(spec, clamped);
      if (nextVal !== value) {
        onChange(nextVal);
      }
    },
    [onChange, spec, value]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { y: e.clientY, norm };
    setDragging(true);
    onGestureStart();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const sensitivity = e.shiftKey ? 440 : 150;
    const deltaNorm = (dragStartRef.current.y - e.clientY) / sensitivity;
    commitNorm(dragStartRef.current.norm + deltaNorm);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartRef.current = null;
    setDragging(false);
    onGestureEnd();
  };

  const handleDoubleClick = () => {
    onGestureStart();
    onChange(spec.defaultValue);
    onGestureEnd();
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const stepNorm = e.shiftKey ? 0.008 : 0.03;
    const dir = e.deltaY < 0 ? 1 : -1;
    onGestureStart();
    commitNorm(norm + dir * stepNorm);
    onGestureEnd();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let delta = 0;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') delta = e.shiftKey ? 0.01 : 0.04;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') delta = e.shiftKey ? -0.01 : -0.04;
    else if (e.key === 'Home') {
      e.preventDefault();
      onGestureStart();
      commitNorm(0);
      onGestureEnd();
      return;
    } else if (e.key === 'End') {
      e.preventDefault();
      onGestureStart();
      commitNorm(1);
      onGestureEnd();
      return;
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      handleDoubleClick();
      return;
    }
    if (delta !== 0) {
      e.preventDefault();
      onGestureStart();
      commitNorm(norm + delta);
      onGestureEnd();
    }
  };

  const activeStroke = disabled
    ? '#52525b'
    : accent === 'ember'
      ? '#ef4444'
      : '#dc2626';

  const bgArcPath = describeArc(center, center, arcRadius, START_ANGLE, END_ANGLE);
  const valArcPath = describeArc(center, center, arcRadius, START_ANGLE, angle);

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      {/* Silk-screened hardware label */}
      <span className="font-display text-[13px] font-bold tracking-[0.14em] uppercase text-zinc-200 leading-none">
        {spec.label}
      </span>

      {/* Interactive rotary assembly */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={spec.label}
        aria-valuemin={spec.min}
        aria-valuemax={spec.max}
        aria-valuenow={value}
        aria-valuetext={spec.format(value)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        title={`${spec.label}: ${spec.format(value)} (Drag vertically, Shift for fine, Double-click to reset)`}
        className={`relative flex items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-red-500/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#121317] ${
          dragging ? 'cursor-grabbing' : 'cursor-ns-resize'
        }`}
        style={{ width: svgSize, height: svgSize }}
      >
        {/* Precision SVG tick ring & value arc */}
        <svg
          width={svgSize}
          height={svgSize}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          className="pointer-events-none absolute inset-0"
        >
          {/* Radial calibration ticks */}
          {Array.from({ length: TICK_COUNT }).map((_, i) => {
            const tNorm = i / (TICK_COUNT - 1);
            const tAngle = START_ANGLE + tNorm * TOTAL_SWEEP;
            const isMajor = i === 0 || i === 6 || i === TICK_COUNT - 1;
            const innerR = arcRadius - (isMajor ? 4.5 : 3);
            const outerR = arcRadius + (isMajor ? 2.5 : 1.5);
            const p1 = polarToCartesian(center, center, innerR, tAngle);
            const p2 = polarToCartesian(center, center, outerR, tAngle);
            const lit = !disabled && tNorm <= norm + 0.01;
            return (
              <line
                key={i}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={lit ? '#ef4444' : '#3f3f46'}
                strokeWidth={isMajor ? 1.5 : 1}
                strokeLinecap="round"
                opacity={lit ? 0.9 : 0.65}
              />
            );
          })}

          {/* Track groove */}
          <path
            d={bgArcPath}
            fill="none"
            stroke="#27272a"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Active illuminated arc */}
          {valArcPath && (
            <path
              d={valArcPath}
              fill="none"
              stroke={activeStroke}
              strokeWidth="2.75"
              strokeLinecap="round"
              style={{
                filter: disabled ? 'none' : 'drop-shadow(0 0 4px rgba(239, 68, 68, 0.55))',
              }}
            />
          )}
        </svg>

        {/* Cast metal skirt shadow & beveled ring */}
        <div
          className="relative flex items-center justify-center rounded-full border border-zinc-700/70 transition-transform duration-75"
          style={{
            width: capSize,
            height: capSize,
            boxShadow: dragging
              ? '0 6px 16px rgba(0,0,0,0.85), 0 0 0 1px rgba(239,68,68,0.45), inset 0 1px 1px rgba(255,255,255,0.18)'
              : '0 8px 18px rgba(0,0,0,0.82), 0 2px 4px rgba(0,0,0,0.9), inset 0 1px 1px rgba(255,255,255,0.14)',
          }}
        >
          {/* Rotating anodized knurled cap */}
          <div
            className="knob-cap relative h-full w-full rounded-full"
            style={{
              transform: `rotate(${angle}deg)`,
            }}
          >
            {/* Machined inner ring */}
            <div className="absolute inset-[5px] rounded-full border border-white/[0.06] bg-gradient-to-b from-zinc-800/40 to-black/50" />

            {/* High-contrast red/white pointer line */}
            <div
              className="absolute left-1/2 top-[6px] -translate-x-1/2 rounded-full"
              style={{
                width: 3,
                height: isLarge ? 16 : 13,
                background: disabled
                  ? '#71717a'
                  : 'linear-gradient(180deg, #fecaca 0%, #ef4444 45%, #b91c1c 100%)',
                boxShadow: disabled ? 'none' : '0 0 6px rgba(239, 68, 68, 0.85)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Tabular precision readout */}
      <span
        className={`font-mono text-[11px] tabular-nums tracking-tight leading-none transition-colors ${
          dragging ? 'text-red-400 font-semibold' : 'text-zinc-400'
        }`}
      >
        {spec.format(value)}
      </span>
    </div>
  );
};
