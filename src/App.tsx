import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  beginGesture,
  endGesture,
  getJuceInitialState,
  loadPresets,
  parseMeterPayload,
  parseStatePayload,
  savePresets,
  setStateToJuce,
  subscribe,
  syncStateToJuce,
} from './bridge/juceBridge';
import { BrandPlate } from './components/BrandPlate';
import { Footswitch } from './components/Footswitch';
import { HardwareMeter } from './components/HardwareMeter';
import { PresetBar } from './components/PresetBar';
import { DeletePresetModal } from './components/PresetModals';
import { PresetManagerModal } from './components/PresetManagerModal';
import { RotaryKnob } from './components/RotaryKnob';
import { SeismicBackdrop } from './components/SeismicBackdrop';
import { SeismographDisplay } from './components/SeismographDisplay';
import { ToggleSwitch } from './components/ToggleSwitch';
import { ViewportScaler } from './components/ViewportScaler';
import {
  ALERT_TARGETS,
  AlertTarget,
  CLIP_MODES,
  ClipMode,
  DEFAULT_STATE,
  EarthquakeState,
  extractParamValues,
  FACTORY_PRESETS,
  MeterData,
  NumericParamKey,
  PARAM_SPECS,
  ParamKey,
  PresetEntry,
} from './types/plugin';

const CornerScrew: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none absolute h-3.5 w-3.5 rounded-full border border-zinc-700/80 bg-[#0d0e11] p-[1.5px] shadow-[inset_0_1px_3px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)] ${className}`}
  >
    <div className="brushed-metal relative flex h-full w-full items-center justify-center rounded-full opacity-75">
      <div className="h-[1.5px] w-2 rotate-45 rounded-full bg-zinc-950/90" />
    </div>
  </div>
);

export default function App() {
  const [state, setState] = useState<EarthquakeState>(DEFAULT_STATE);
  const [userPresets, setUserPresets] = useState<PresetEntry[]>([]);
  const [managerOpen, setManagerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  // Latest state/presets for callbacks without stale closures
  const stateRef = useRef(state);
  const presetsRef = useRef(userPresets);
  stateRef.current = state;
  presetsRef.current = userPresets;

  const meterRef = useRef<MeterData>({
    inputLevel: 0,
    outputLevel: 0,
    saturation: 0,
    lfoValue: 0,
    hasAudio: false,
  });

  const commitState = useCallback((next: EarthquakeState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  // Restore all parameter values + selected preset on load and follow host-side changes
  useEffect(() => {
    let mounted = true;

    getJuceInitialState().then(({ state: initial, userPresets: presets }) => {
      if (!mounted) return;
      commitState(initial);
      setUserPresets(presets);
    });

    const unsubRestored = subscribe('stateRestored', (raw) => {
      const next = parseStatePayload(raw, stateRef.current);
      if (mounted && next) commitState(next);
      const presetsRaw = (raw as { userPresets?: unknown } | null)?.userPresets;
      if (mounted && Array.isArray(presetsRaw)) {
        void loadPresets().then((p) => mounted && setUserPresets(p));
      }
    });

    const unsubMaster = subscribe('masterState', (raw) => {
      const next = parseStatePayload(raw, stateRef.current);
      if (mounted && next) commitState(next);
    });

    const unsubMeter = subscribe('meterData', (raw) => {
      const meter = parseMeterPayload(raw);
      if (meter) meterRef.current = meter;
    });

    return () => {
      mounted = false;
      unsubRestored();
      unsubMaster();
      unsubMeter();
    };
  }, [commitState]);

  const updateParam = useCallback(
    <K extends ParamKey>(key: K, value: EarthquakeState[K]) => {
      const prev = stateRef.current;
      const next: EarthquakeState = {
        ...prev,
        [key]: value,
        activePresetModified: key === 'bypass' ? prev.activePresetModified : true,
      };
      commitState(next);
      syncStateToJuce(next);
    },
    [commitState]
  );

  const handleNumericChange = useCallback(
    (key: NumericParamKey) => (val: number) => {
      updateParam(key, val);
    },
    [updateParam]
  );

  const handleGestureStart = useCallback((key: ParamKey) => () => beginGesture(key), []);
  const handleGestureEnd = useCallback((key: ParamKey) => () => endGesture(key), []);

  const setDiscrete = useCallback(
    <K extends ParamKey>(key: K, value: EarthquakeState[K]) => {
      beginGesture(key);
      updateParam(key, value);
      endGesture(key);
    },
    [updateParam]
  );

  const handleRefreshPresets = useCallback(() => {
    void loadPresets().then(setUserPresets);
  }, []);

  const recallPreset = useCallback(
    (name: string, isUser: boolean) => {
      const source = isUser ? presetsRef.current : FACTORY_PRESETS;
      const preset = source.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
      if (!preset) return;
      const next: EarthquakeState = {
        ...preset.values,
        bypass: stateRef.current.bypass, // recalling a preset never toggles bypass
        activePresetName: preset.name,
        activePresetIsUser: isUser,
        activePresetModified: false,
      };
      commitState(next);
      setStateToJuce(next);
    },
    [commitState]
  );

  const handleSavePreset = useCallback(
    async (name: string) => {
      const current = stateRef.current;
      const entry: PresetEntry = { name, isUser: true, values: extractParamValues(current) };
      const list = [
        ...presetsRef.current.filter((p) => p.name.toLowerCase() !== name.toLowerCase()),
        entry,
      ];
      try {
        const stored = await savePresets(list);
        setUserPresets(stored);
        const next: EarthquakeState = {
          ...current,
          activePresetName: name,
          activePresetIsUser: true,
          activePresetModified: false,
        };
        commitState(next);
        syncStateToJuce(next);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Could not save preset.' };
      }
    },
    [commitState]
  );

  const handleConfirmDelete = useCallback(async () => {
    const name = deleteTarget;
    if (!name) return { ok: false, error: 'No preset selected.' };
    const list = presetsRef.current.filter((p) => p.name.toLowerCase() !== name.toLowerCase());
    try {
      const stored = await savePresets(list);
      setUserPresets(stored);
      const current = stateRef.current;
      if (current.activePresetIsUser && current.activePresetName.toLowerCase() === name.toLowerCase()) {
        const next = { ...current, activePresetIsUser: false, activePresetModified: true };
        commitState(next);
        syncStateToJuce(next);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Could not delete preset.' };
    }
  }, [deleteTarget, commitState]);

  const toggleBypass = useCallback(() => {
    setDiscrete('bypass', !stateRef.current.bypass);
  }, [setDiscrete]);

  const active = !state.bypass;
  const seismicIntensity = active
    ? (state.drive / 100) * 0.6 + (state.seismicOn ? (state.depth / 100) * 0.4 : 0)
    : 0;

  return (
    <ViewportScaler>
    <main className="flex min-h-[600px] w-[900px] items-start justify-center bg-[#060608] p-2">
      {/* Rugged Cast-Metal Pedal Enclosure */}
      <section
        aria-label="Earthquake OV Audio Effect Pedal"
        className="relative w-full rounded-[24px] border border-zinc-800/90 bg-[#101115] px-5 py-4 shadow-[0_28px_70px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.04)_inset]"
      >
        {/* Charcoal & subtle red seismic swirl chassis artwork */}
        <SeismicBackdrop intensity={seismicIntensity} active={active} />

        {/* Recessed Corner Enclosure Screws */}
        <CornerScrew className="left-3 top-3" />
        <CornerScrew className="right-3 top-3" />
        <CornerScrew className="bottom-3 left-3" />
        <CornerScrew className="bottom-3 right-3" />

        {/* Pedal Faceplate Content */}
        <div className="relative z-10 flex flex-col gap-3">
          {/* Top Nameplate & Compact User Preset Manager Bar */}
          <header className="flex items-center justify-between gap-4 border-b border-white/[0.07] pb-2.5 px-2">
            <div className="flex flex-col gap-1">
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.32em] text-red-500/90">
                Modular Sound Technologies
              </span>
              <div className="flex items-baseline gap-3">
                <h1 className="whitespace-nowrap font-display text-[30px] font-extrabold tracking-[0.06em] uppercase leading-none text-zinc-100">
                  Earthquake <span className="text-red-500">OV</span>
                </h1>
                <span className="whitespace-nowrap text-xs font-medium tracking-[0.08em] text-zinc-400">
                  Overdrive · Seismic-Alert Modulator
                </span>
              </div>
            </div>

            <PresetBar
              activePresetName={state.activePresetName}
              activePresetIsUser={state.activePresetIsUser}
              activePresetModified={state.activePresetModified}
              userPresets={userPresets}
              onSelectPreset={recallPreset}
              onRefreshPresets={handleRefreshPresets}
              onOpenSaveModal={() => {
                handleRefreshPresets();
                setManagerOpen(true);
              }}
              onOpenDeleteModal={() => setDeleteTarget(state.activePresetName)}
            />
          </header>

          {/* Main 3-Column Control Deck */}
          <div className="grid grid-cols-[1fr_216px_1fr] items-stretch gap-4">
            {/* LEFT SECTION: OVERDRIVE ENGINE */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.06] bg-black/25 px-4 py-3">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <h2 className="font-display text-[14px] font-bold tracking-[0.18em] uppercase text-zinc-200">
                  Overdrive Stage
                </h2>
                <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-zinc-500">
                  4× Oversampled
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-4 place-items-center py-1">
                <RotaryKnob
                  spec={PARAM_SPECS.drive}
                  value={state.drive}
                  disabled={!active}
                  size="lg"
                  accent="ember"
                  onChange={handleNumericChange('drive')}
                  onGestureStart={handleGestureStart('drive')}
                  onGestureEnd={handleGestureEnd('drive')}
                />
                <RotaryKnob
                  spec={PARAM_SPECS.tone}
                  value={state.tone}
                  disabled={!active}
                  size="lg"
                  onChange={handleNumericChange('tone')}
                  onGestureStart={handleGestureStart('tone')}
                  onGestureEnd={handleGestureEnd('tone')}
                />
                <RotaryKnob
                  spec={PARAM_SPECS.rumble}
                  value={state.rumble}
                  disabled={!active}
                  onChange={handleNumericChange('rumble')}
                  onGestureStart={handleGestureStart('rumble')}
                  onGestureEnd={handleGestureEnd('rumble')}
                />
                <RotaryKnob
                  spec={PARAM_SPECS.level}
                  value={state.level}
                  disabled={!active}
                  onChange={handleNumericChange('level')}
                  onGestureStart={handleGestureStart('level')}
                  onGestureEnd={handleGestureEnd('level')}
                />
              </div>

              <div className="flex justify-center border-t border-white/[0.06] pt-3">
                <ToggleSwitch<ClipMode>
                  label="Clipping Stage"
                  options={CLIP_MODES}
                  value={state.clipMode}
                  disabled={!active}
                  onChange={(val) => setDiscrete('clipMode', val)}
                />
              </div>
            </div>

            {/* CENTER BRIDGE: SEISMOGRAPH & SEISMIC ENGAGE */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.06] bg-black/30 px-3.5 py-4">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                  <h2 className="font-display text-[14px] font-bold tracking-[0.16em] uppercase text-zinc-200">
                    Epicenter
                  </h2>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-red-400/90">
                    {active ? (state.seismicOn ? 'Mod Active' : 'Drive Only') : 'True Bypass'}
                  </span>
                </div>

                <SeismographDisplay
                  rate={state.rate}
                  depth={state.depth}
                  contour={state.contour}
                  drive={state.drive}
                  rumble={state.rumble}
                  alertTarget={state.alertTarget}
                  seismicOn={state.seismicOn}
                  bypass={state.bypass}
                  meterRef={meterRef}
                />
              </div>

              {/* Independent Seismic-Alert Stage Switch */}
              <div className="flex flex-col items-center gap-3 border-t border-white/[0.06] pt-3">
                <ToggleSwitch<boolean>
                  label="Seismic Mod"
                  options={[
                    { value: false, label: 'Off' },
                    { value: true, label: 'On' },
                  ]}
                  value={state.seismicOn}
                  disabled={!active}
                  onChange={(val) => setDiscrete('seismicOn', val)}
                />
              </div>
            </div>

            {/* RIGHT SECTION: SEISMIC-ALERT MODULATION ENGINE */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.06] bg-black/25 px-4 py-3">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <h2 className="font-display text-[14px] font-bold tracking-[0.18em] uppercase text-zinc-200">
                  Seismic-Alert Mod
                </h2>
                <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-zinc-500">
                  Tremor LFO
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-4 place-items-center py-1">
                <RotaryKnob
                  spec={PARAM_SPECS.rate}
                  value={state.rate}
                  disabled={!active || !state.seismicOn}
                  size="lg"
                  onChange={handleNumericChange('rate')}
                  onGestureStart={handleGestureStart('rate')}
                  onGestureEnd={handleGestureEnd('rate')}
                />
                <RotaryKnob
                  spec={PARAM_SPECS.depth}
                  value={state.depth}
                  disabled={!active || !state.seismicOn}
                  size="lg"
                  accent="ember"
                  onChange={handleNumericChange('depth')}
                  onGestureStart={handleGestureStart('depth')}
                  onGestureEnd={handleGestureEnd('depth')}
                />
                <RotaryKnob
                  spec={PARAM_SPECS.contour}
                  value={state.contour}
                  disabled={!active || !state.seismicOn}
                  onChange={handleNumericChange('contour')}
                  onGestureStart={handleGestureStart('contour')}
                  onGestureEnd={handleGestureEnd('contour')}
                />
                <RotaryKnob
                  spec={PARAM_SPECS.mix}
                  value={state.mix}
                  disabled={!active}
                  onChange={handleNumericChange('mix')}
                  onGestureStart={handleGestureStart('mix')}
                  onGestureEnd={handleGestureEnd('mix')}
                />
              </div>

              <div className="flex justify-center border-t border-white/[0.06] pt-3">
                <ToggleSwitch<AlertTarget>
                  label="Alert Target"
                  options={ALERT_TARGETS}
                  value={state.alertTarget}
                  disabled={!active || !state.seismicOn}
                  onChange={(val) => setDiscrete('alertTarget', val)}
                />
              </div>
            </div>
          </div>

          {/* Bottom Stomp Deck: Branding | Footswitch | Signal Meters */}
          <footer className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 border-t border-white/[0.07] pt-3 px-2">
            <div className="flex justify-start">
              <BrandPlate />
            </div>

            <div className="flex justify-center">
              <Footswitch active={active} onToggle={toggleBypass} />
            </div>

            <div className="flex justify-end">
              <HardwareMeter meterRef={meterRef} bypass={state.bypass} />
            </div>
          </footer>
        </div>
      </section>

      {/* User preset manager: save / list / recall / delete */}
      <PresetManagerModal
        open={managerOpen}
        initialName={state.activePresetIsUser ? state.activePresetName : ''}
        userPresets={userPresets}
        activePresetName={state.activePresetName}
        activePresetIsUser={state.activePresetIsUser}
        onClose={() => setManagerOpen(false)}
        onSave={handleSavePreset}
        onRecall={(name) => recallPreset(name, true)}
        onRequestDelete={(name) => setDeleteTarget(name)}
      />

      {/* Delete confirmation pop-up (Confirm / Cancel) */}
      <DeletePresetModal
        open={deleteTarget !== null}
        presetName={deleteTarget ?? ''}
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={handleConfirmDelete}
      />
    </main>
    </ViewportScaler>
  );
}
