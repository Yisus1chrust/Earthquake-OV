import React, { useEffect, useRef } from 'react';
import { AlertTarget, MeterData } from '../types/plugin';

interface SeismographDisplayProps {
  rate: number;
  depth: number;
  contour: number;
  drive: number;
  rumble: number;
  alertTarget: AlertTarget;
  seismicOn: boolean;
  bypass: boolean;
  meterRef: React.MutableRefObject<MeterData>;
}

/**
 * Computes the exact same morphable seismic-alert LFO waveform used in
 * Source/SeismicOverdriveDSP.h so the visual tremor readout matches C++ DSP motion.
 * phase in [0, 1), contourNorm in [0, 1].
 */
function evalSeismicWave(phase: number, contourNorm: number): number {
  const twoPi = Math.PI * 2;
  // 1. Tectonic smooth swell (sine)
  const swell = Math.sin(phase * twoPi);

  // 2. Seismic shudder (coupled fundamental + 3rd & 5th tremor harmonics)
  const tremor =
    0.64 * Math.sin(phase * twoPi) +
    0.26 * Math.sin(phase * twoPi * 3.0 + 0.6) +
    0.16 * Math.sin(phase * twoPi * 5.0 + 1.3);

  // 3. Alert pulse (asymmetric soft-slewed warning burst)
  const pulseRaw = Math.sin(phase * twoPi) + 0.52 * Math.sin(phase * twoPi * 2.0 - 0.8);
  const alert = Math.tanh(pulseRaw * 2.35);

  if (contourNorm < 0.5) {
    const t = contourNorm * 2.0;
    return swell * (1 - t) + tremor * t;
  }
  const t = (contourNorm - 0.5) * 2.0;
  return tremor * (1 - t) + alert * t;
}

export const SeismographDisplay: React.FC<SeismographDisplayProps> = ({
  rate,
  depth,
  contour,
  drive,
  rumble,
  alertTarget,
  seismicOn,
  bypass,
  meterRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    rate,
    depth,
    contour,
    drive,
    rumble,
    alertTarget,
    seismicOn,
    bypass,
  });

  stateRef.current = {
    rate,
    depth,
    contour,
    drive,
    rumble,
    alertTarget,
    seismicOn,
    bypass,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const historyLen = 140;
    const trace = new Float32Array(historyLen);
    let phase = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = stateRef.current;
      const m = meterRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Advance local phase for smooth display (synced to real C++ LFO when DAW audio telemetry is active)
      if (!prefersReduced) {
        phase = (phase + dt * s.rate) % 1;
      }

      const depthNorm = s.seismicOn && !s.bypass ? s.depth / 100 : 0;
      const contourNorm = s.contour / 100;
      const driveNorm = s.drive / 100;

      let sample = 0;
      if (!s.bypass) {
        if (m.hasAudio) {
          // Real DAW processBlock audio & LFO modulation sample
          const lfoPart = s.seismicOn ? m.lfoValue * depthNorm * 0.58 : 0;
          const audioEnv = Math.min(1, m.outputLevel * 1.35 + m.saturation * 0.45);
          const harmonicJitter =
            audioEnv * Math.sin(now * 0.045) * (0.25 + driveNorm * 0.45);
          sample = Math.max(-0.96, Math.min(0.96, lfoPart + harmonicJitter));
        } else {
          // Pure mathematical LFO contour trace (no simulated audio source)
          const lfo = evalSeismicWave(phase, contourNorm);
          const driveWeight = 0.22 + driveNorm * 0.35 + (s.rumble / 100) * 0.14;
          sample = s.seismicOn
            ? Math.max(-0.92, Math.min(0.92, lfo * (0.14 + depthNorm * 0.78)))
            : Math.sin(now * 0.004) * driveWeight * 0.08;
        }
      }

      // Shift seismograph drum buffer left
      for (let i = 0; i < historyLen - 1; i++) {
        trace[i] = trace[i + 1];
      }
      trace[historyLen - 1] = sample;

      // Dark obsidian glass background
      ctx.fillStyle = '#070709';
      ctx.fillRect(0, 0, width, height);

      // Calibrated seismograph graticule
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      const cols = 8;
      for (let c = 1; c < cols; c++) {
        const x = Math.round((width / cols) * c) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      const rows = 4;
      for (let r = 1; r < rows; r++) {
        const y = Math.round((height / rows) * r) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Zero centerline
      const midY = height / 2;
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.22)';
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      // Subtle filled energy ribbon beneath seismic needle
      const ampScale = height * 0.41;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      for (let i = 0; i < historyLen; i++) {
        const x = (i / (historyLen - 1)) * width;
        const y = midY - trace[i] * ampScale;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, midY);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      if (s.bypass) {
        grad.addColorStop(0, 'rgba(113, 113, 122, 0.08)');
        grad.addColorStop(0.5, 'rgba(113, 113, 122, 0.02)');
        grad.addColorStop(1, 'rgba(113, 113, 122, 0.08)');
      } else {
        grad.addColorStop(0, 'rgba(239, 68, 68, 0.26)');
        grad.addColorStop(0.5, 'rgba(185, 28, 28, 0.05)');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0.26)');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // Crisp crimson seismograph stylus trace
      ctx.beginPath();
      for (let i = 0; i < historyLen; i++) {
        const x = (i / (historyLen - 1)) * width;
        const y = midY - trace[i] * ampScale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = s.bypass ? '#52525b' : '#ef4444';
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.shadowColor = s.bypass ? 'transparent' : 'rgba(239, 68, 68, 0.65)';
      ctx.shadowBlur = s.bypass ? 0 : 8;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Active stylus head dot on right edge
      const headY = midY - trace[historyLen - 1] * ampScale;
      ctx.beginPath();
      ctx.arc(width - 2.5, headY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = s.bypass ? '#71717a' : '#fecaca';
      ctx.fill();

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [meterRef]);

  const targetName = alertTarget === 0 ? 'Amp' : alertTarget === 1 ? 'Filter' : 'Dual';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between px-0.5 text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-400">
        <span>Seismic Trace</span>
        <span className="tabular-nums text-zinc-500">
          {bypass ? 'Bypassed' : seismicOn ? `${rate.toFixed(1)} Hz · ${targetName}` : 'Mod Off'}
        </span>
      </div>

      {/* Recessed smoked glass viewport */}
      <div className="chassis-recess relative h-[112px] w-full overflow-hidden rounded-lg border border-zinc-800/90 bg-[#070709]">
        <canvas ref={canvasRef} className="block h-full w-full" />
        {/* Subtle glass top specular sheen */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-5"
          style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.05) 0%, transparent 100%)',
          }}
        />
      </div>
    </div>
  );
};
