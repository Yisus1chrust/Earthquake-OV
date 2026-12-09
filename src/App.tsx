import React, { useCallback, useEffect, useRef, useState } from 'react';
import { juceBridge } from './bridge/juceBridge';
import { BrandPlate } from './components/BrandPlate';
import { Footswitch } from './components/Footswitch';
import { HardwareMeter } from './components/HardwareMeter';
import { PresetBar } from './components/PresetBar';
import { DeletePresetModal, SavePresetModal } from './components/PresetModals';
import { RotaryKnob } from './components/RotaryKnob';
import { SeismicBackdrop } from './components/SeismicBackdrop';
import { SeismographDisplay } from './components/SeismographDisplay';
import { ToggleSwitch } from './components/ToggleSwitch';
import {
  ALERT_TARGETS,
  AlertTarget,
  CLIP_MODES,
  ClipMode,
  DEFAULT_STATE,
  EarthquakeState,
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
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const meterRef = useRef<MeterData>({
    inputLevel: 0,
    outputLevel: 0,
    saturation: 0,
    lfoValue: 0,
    hasAudio: false,
  });

  // Hydrate full parameter state & scan disk user presets on mount / window reopen
  useEffect(() => {
    let mounted = true;
    juceBridge.init();

    juceBridge.requestInitialState().then(({ state: initial, userPresets: presets }) => {
      if (mounted) {
        setState(initial);
        setUserPresets(presets);
      }
    });

    const unsubState = juceBridge.onStateSync((synced) => {
      if (mounted) {
        setState(synced);
      }
    });

    const unsubMeter = juceBridge.onMeterData((meter) => {
      meterRef.current = meter;
    });

    return () => {
      mounted = false;
      unsubState();
      unsubMeter();
    };
  }, []);

  const updateParam = useCallback(
    <K extends ParamKey>(key: K, value: EarthquakeState[K]) => {
      setState((prev) => {
        const next: EarthquakeState = {
          ...prev,
          [key]: value,
          activePresetModified: key === 'bypass' ? prev.activePresetModified : true,
        };
        juceBridge.setParameter(key, value as number | boolean, next);
        return next;
      });
    },
    []
  );

  const handleNumericChange = useCallback(
    (key: NumericParamKey) => (val: number) => {
      updateParam(key, val);
    },
    [updateParam]
  );

  const handleGestureStart = useCallback((key: ParamKey) => () => {
    juceBridge.beginGesture(key);
  }, []);

  const handleGestureEnd = useCallback((key: ParamKey) => () => {
    juceBridge.endGesture(key);
  }, []);

  const handleRefreshPresets = useCallback(() => {
    void juceBridge.refreshUserPresets().then((presets) => {
      setUserPresets(presets);
    });
  }, []);

  const handleSelectPreset = useCallback(
    (name: string, isUser: boolean) => {
      void juceBridge.loadPreset(name, isUser, state).then((res) => {
        setState(res.state);
        setUserPresets(res.userPresets);
      });
    },
    [state]
  );

  const handleConfirmSavePreset = useCallback(
    async (name: string) => {
      const res = await juceBridge.saveUserPreset(name, state);
      setState(res.state);
      setUserPresets(res.userPresets);
      return { ok: res.ok, error: res.error };
    },
    [state]
  );

  const handleConfirmDeletePreset = useCallback(async () => {
    const res = await juceBridge.deleteUserPreset(state.activePresetName, state);
    setState(res.state);
    setUserPresets(res.userPresets);
    return { ok: res.ok, error: res.error };
  }, [state]);

  const toggleBypass = useCallback(() => {
    juceBridge.beginGesture('bypass');
    updateParam('bypass', !state.bypass);
    juceBridge.endGesture('bypass');
  }, [state.bypass, updateParam]);

  const active = !state.bypass;
  const seismicIntensity = active
    ? (state.drive / 100) * 0.6 + (state.seismicOn ? (state.depth / 100) * 0.4 : 0)
    : 0;

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[#060608] p-2 sm:p-4">
      {/* Rugged Cast-Metal Pedal Enclosure */}
      <section
        aria-label="Earthquake OV Audio Effect Pedal"
        className="relative w-full max-w-[920px] rounded-[24px] border border-zinc-800/90 bg-[#101115] p-5 sm:p-6 shadow-[0_28px_70px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.04)_inset]"
      >
        {/* Charcoal & subtle red seismic swirl chassis artwork */}
        <SeismicBackdrop intensity={seismicIntensity} active={active} />

        {/* Recessed Corner Enclosure Screws */}
        <CornerScrew className="left-3 top-3" />
        <CornerScrew className="right-3 top-3" />
        <CornerScrew className="bottom-3 left-3" />
        <CornerScrew className="bottom-3 right-3" />

        {/* Pedal Faceplate Content */}
        <div className="relative z-10 flex flex-col gap-5">
          {/* Top Nameplate & Compact User Preset Manager Bar */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-3.5 px-2">
            <div className="flex items-baseline gap-3">
              <h1 className="font-display text-[32px] font-extrabold tracking-[0.06em] uppercase leading-none text-zinc-100">
                Earthquake <span className="text-red-500">OV</span>
              </h1>
              <span className="hidden lg:inline text-xs font-medium tracking-[0.08em] text-zinc-400">
                Overdrive · Seismic-Alert Modulator
              </span>
            </div>

            <PresetBar
              activePresetName={state.activePresetName}
              activePresetIsUser={state.activePresetIsUser}
              activePresetModified={state.activePresetModified}
              userPresets={userPresets}
              onSelectPreset={handleSelectPreset}
              onRefreshPresets={handleRefreshPresets}
              onOpenSaveModal={() => setSaveModalOpen(true)}
              onOpenDeleteModal={() => setDeleteModalOpen(true)}
            />
          </header>

          {/* Main 3-Column Control Deck */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_216px_1fr] md:items-stretch">
            {/* LEFT SECTION: OVERDRIVE ENGINE */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.06] bg-black/25 px-4 py-4">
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
                  onChange={(val) => {
                    juceBridge.beginGesture('clipMode');
                    updateParam('clipMode', val);
                    juceBridge.endGesture('clipMode');
                  }}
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
                  onChange={(val) => {
                    juceBridge.beginGesture('seismicOn');
                    updateParam('seismicOn', val);
                    juceBridge.endGesture('seismicOn');
                  }}
                />
              </div>
            </div>

            {/* RIGHT SECTION: SEISMIC-ALERT MODULATION ENGINE */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.06] bg-black/25 px-4 py-4">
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
                  onChange={(val) => {
                    juceBridge.beginGesture('alertTarget');
                    updateParam('alertTarget', val);
                    juceBridge.endGesture('alertTarget');
                  }}
                />
              </div>
            </div>
          </div>

          {/* Bottom Stomp Deck: Branding | Footswitch | Signal Meters */}
          <footer className="grid grid-cols-1 items-center gap-4 border-t border-white/[0.07] pt-4 px-2 sm:grid-cols-[1fr_auto_1fr]">
            <div className="flex justify-center sm:justify-start">
              <BrandPlate />
            </div>

            <div className="flex justify-center">
              <Footswitch active={active} onToggle={toggleBypass} />
            </div>

            <div className="flex justify-center sm:justify-end">
              <HardwareMeter meterRef={meterRef} bypass={state.bypass} />
            </div>
          </footer>
        </div>
      </section>

      {/* Save User Preset & Overwrite Confirmation Modal */}
      <SavePresetModal
        open={saveModalOpen}
        initialName={state.activePresetIsUser ? state.activePresetName : ''}
        userPresets={userPresets}
        onClose={() => setSaveModalOpen(false)}
        onConfirmSave={handleConfirmSavePreset}
      />

      {/* Delete User Preset Safety Confirmation Modal */}
      <DeletePresetModal
        open={deleteModalOpen}
        presetName={state.activePresetName}
        onClose={() => setDeleteModalOpen(false)}
        onConfirmDelete={handleConfirmDeletePreset}
      />
    </main>
  );
}
