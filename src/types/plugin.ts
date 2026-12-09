export type ClipMode = 0 | 1 | 2; // 0: Tube, 1: Fault, 2: Magma
export type AlertTarget = 0 | 1 | 2; // 0: Amp, 1: Filter, 2: Dual

export interface PluginParamValues {
  drive: number;       // 0 .. 100 (%)
  tone: number;        // 0 .. 100 (%)
  rumble: number;      // 0 .. 100 (%)
  level: number;       // -24 .. +12 (dB)
  rate: number;        // 0.15 .. 14.0 (Hz)
  depth: number;       // 0 .. 100 (%)
  contour: number;     // 0 .. 100 (%)
  mix: number;         // 0 .. 100 (%)
  clipMode: ClipMode;
  alertTarget: AlertTarget;
  seismicOn: boolean;
  bypass: boolean;
}

export interface EarthquakeState extends PluginParamValues {
  activePresetName: string;
  activePresetIsUser: boolean;
  activePresetModified: boolean;
}

export interface PresetEntry {
  name: string;
  isUser: boolean;
  values: PluginParamValues;
}

export type NumericParamKey =
  | 'drive'
  | 'tone'
  | 'rumble'
  | 'level'
  | 'rate'
  | 'depth'
  | 'contour'
  | 'mix';

export type ParamKey = keyof PluginParamValues;

export interface MeterData {
  inputLevel: number;   // 0 .. 1 linear peak/RMS
  outputLevel: number;  // 0 .. 1 linear peak/RMS
  saturation: number;   // 0 .. 1 overdrive saturation activity
  lfoValue: number;     // -1 .. 1 instantaneous seismic-alert modulator
  hasAudio: boolean;    // true when driven by live JUCE processBlock telemetry
}

export interface ParamSpec {
  id: NumericParamKey;
  label: string;
  min: number;
  max: number;
  defaultValue: number;
  step: number;
  skew?: number; // < 1 gives finer resolution at lower values (like JUCE NormalisableRange skew)
  unit: string;
  format: (val: number) => string;
}

export const PARAM_SPECS: Record<NumericParamKey, ParamSpec> = {
  drive: {
    id: 'drive',
    label: 'Drive',
    min: 0,
    max: 100,
    defaultValue: 58,
    step: 0.5,
    unit: '%',
    format: (v) => `${Math.round(v)}%`,
  },
  tone: {
    id: 'tone',
    label: 'Tone',
    min: 0,
    max: 100,
    defaultValue: 54,
    step: 0.5,
    unit: '%',
    format: (v) => `${Math.round(v)}%`,
  },
  rumble: {
    id: 'rumble',
    label: 'Rumble',
    min: 0,
    max: 100,
    defaultValue: 42,
    step: 0.5,
    unit: '%',
    format: (v) => `${Math.round(v)}%`,
  },
  level: {
    id: 'level',
    label: 'Level',
    min: -24,
    max: 12,
    defaultValue: 0,
    step: 0.1,
    unit: 'dB',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`,
  },
  rate: {
    id: 'rate',
    label: 'Rate',
    min: 0.15,
    max: 14.0,
    defaultValue: 3.2,
    step: 0.05,
    skew: 0.42,
    unit: 'Hz',
    format: (v) => (v < 10 ? `${v.toFixed(2)} Hz` : `${v.toFixed(1)} Hz`),
  },
  depth: {
    id: 'depth',
    label: 'Depth',
    min: 0,
    max: 100,
    defaultValue: 48,
    step: 0.5,
    unit: '%',
    format: (v) => `${Math.round(v)}%`,
  },
  contour: {
    id: 'contour',
    label: 'Contour',
    min: 0,
    max: 100,
    defaultValue: 35,
    step: 0.5,
    unit: '%',
    format: (v) => {
      if (v < 33) return `Swell ${Math.round(v)}%`;
      if (v < 67) return `Tremor ${Math.round(v)}%`;
      return `Alert ${Math.round(v)}%`;
    },
  },
  mix: {
    id: 'mix',
    label: 'Blend',
    min: 0,
    max: 100,
    defaultValue: 85,
    step: 0.5,
    unit: '%',
    format: (v) => `${Math.round(v)}%`,
  },
};

export const CLIP_MODES: { value: ClipMode; label: string }[] = [
  { value: 0, label: 'Tube' },
  { value: 1, label: 'Fault' },
  { value: 2, label: 'Magma' },
];

export const ALERT_TARGETS: { value: AlertTarget; label: string }[] = [
  { value: 0, label: 'Amp' },
  { value: 1, label: 'Filter' },
  { value: 2, label: 'Dual' },
];

export const FACTORY_PRESETS: PresetEntry[] = [
  {
    name: 'Fault Line Crunch',
    isUser: false,
    values: {
      drive: 58,
      tone: 54,
      rumble: 42,
      level: 0,
      rate: 3.2,
      depth: 48,
      contour: 35,
      mix: 85,
      clipMode: 1,
      alertTarget: 2,
      seismicOn: true,
      bypass: false,
    },
  },
  {
    name: 'Tectonic Tube Swell',
    isUser: false,
    values: {
      drive: 40,
      tone: 62,
      rumble: 55,
      level: 1.5,
      rate: 0.85,
      depth: 60,
      contour: 14,
      mix: 78,
      clipMode: 0,
      alertTarget: 1,
      seismicOn: true,
      bypass: false,
    },
  },
  {
    name: 'Seismic Alert Pulse',
    isUser: false,
    values: {
      drive: 74,
      tone: 68,
      rumble: 48,
      level: -1.0,
      rate: 6.4,
      depth: 76,
      contour: 88,
      mix: 92,
      clipMode: 1,
      alertTarget: 0,
      seismicOn: true,
      bypass: false,
    },
  },
  {
    name: 'Magma Sub-Rumble',
    isUser: false,
    values: {
      drive: 88,
      tone: 38,
      rumble: 82,
      level: -2.0,
      rate: 1.9,
      depth: 54,
      contour: 52,
      mix: 90,
      clipMode: 2,
      alertTarget: 2,
      seismicOn: true,
      bypass: false,
    },
  },
  {
    name: 'Richter 7.8 Tremor',
    isUser: false,
    values: {
      drive: 94,
      tone: 58,
      rumble: 70,
      level: -2.5,
      rate: 9.8,
      depth: 84,
      contour: 74,
      mix: 100,
      clipMode: 2,
      alertTarget: 2,
      seismicOn: true,
      bypass: false,
    },
  },
  {
    name: 'Pure Volcanic Drive',
    isUser: false,
    values: {
      drive: 66,
      tone: 60,
      rumble: 50,
      level: 0.5,
      rate: 2.0,
      depth: 0,
      contour: 20,
      mix: 100,
      clipMode: 0,
      alertTarget: 1,
      seismicOn: false,
      bypass: false,
    },
  },
];

export const DEFAULT_STATE: EarthquakeState = {
  ...FACTORY_PRESETS[0].values,
  activePresetName: FACTORY_PRESETS[0].name,
  activePresetIsUser: false,
  activePresetModified: false,
};

export function valueToNormalized(spec: ParamSpec, value: number): number {
  const clamped = Math.min(spec.max, Math.max(spec.min, value));
  const linear = (clamped - spec.min) / (spec.max - spec.min);
  if (spec.skew && spec.skew !== 1) {
    return Math.pow(linear, spec.skew);
  }
  return linear;
}

export function normalizedToValue(spec: ParamSpec, norm: number): number {
  const clamped = Math.min(1, Math.max(0, norm));
  const unskewed = spec.skew && spec.skew !== 1 ? Math.pow(clamped, 1 / spec.skew) : clamped;
  const raw = spec.min + unskewed * (spec.max - spec.min);
  const stepped = Math.round(raw / spec.step) * spec.step;
  return Number(Math.min(spec.max, Math.max(spec.min, stepped)).toFixed(4));
}

export function clampParamValues(
  partial: Partial<PluginParamValues>,
  base: PluginParamValues = FACTORY_PRESETS[0].values
): PluginParamValues {
  const clipRaw = typeof partial.clipMode === 'number' ? Math.round(partial.clipMode) : base.clipMode;
  const targetRaw = typeof partial.alertTarget === 'number' ? Math.round(partial.alertTarget) : base.alertTarget;
  return {
    drive: clampNum(partial.drive, 0, 100, base.drive),
    tone: clampNum(partial.tone, 0, 100, base.tone),
    rumble: clampNum(partial.rumble, 0, 100, base.rumble),
    level: clampNum(partial.level, -24, 12, base.level),
    rate: clampNum(partial.rate, 0.15, 14.0, base.rate),
    depth: clampNum(partial.depth, 0, 100, base.depth),
    contour: clampNum(partial.contour, 0, 100, base.contour),
    mix: clampNum(partial.mix, 0, 100, base.mix),
    clipMode: Math.min(2, Math.max(0, clipRaw)) as ClipMode,
    alertTarget: Math.min(2, Math.max(0, targetRaw)) as AlertTarget,
    seismicOn: typeof partial.seismicOn === 'boolean' ? partial.seismicOn : base.seismicOn,
    bypass: typeof partial.bypass === 'boolean' ? partial.bypass : base.bypass,
  };
}

export function clampState(
  partial: Partial<EarthquakeState> & { presetIndex?: number },
  base: EarthquakeState = DEFAULT_STATE
): EarthquakeState {
  const params = clampParamValues(partial, base);

  let activePresetName = base.activePresetName;
  let activePresetIsUser = base.activePresetIsUser;
  let activePresetModified = base.activePresetModified;

  if (typeof partial.activePresetName === 'string' && partial.activePresetName.trim().length > 0) {
    activePresetName = partial.activePresetName.trim();
    activePresetIsUser = Boolean(partial.activePresetIsUser);
    activePresetModified = Boolean(partial.activePresetModified);
  } else if (typeof partial.presetIndex === 'number') {
    const legacy = FACTORY_PRESETS[partial.presetIndex];
    if (legacy) {
      activePresetName = legacy.name;
      activePresetIsUser = false;
      activePresetModified = false;
    } else {
      activePresetName = FACTORY_PRESETS[0].name;
      activePresetIsUser = false;
      activePresetModified = true;
    }
  }

  return {
    ...params,
    activePresetName,
    activePresetIsUser,
    activePresetModified,
  };
}

export function extractParamValues(state: EarthquakeState): PluginParamValues {
  return {
    drive: state.drive,
    tone: state.tone,
    rumble: state.rumble,
    level: state.level,
    rate: state.rate,
    depth: state.depth,
    contour: state.contour,
    mix: state.mix,
    clipMode: state.clipMode,
    alertTarget: state.alertTarget,
    seismicOn: state.seismicOn,
    bypass: state.bypass,
  };
}

export function sanitizeUserPresets(raw: unknown): PresetEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: PresetEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { name?: unknown; values?: Partial<PluginParamValues> };
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    valid.push({
      name: obj.name.trim(),
      isUser: true,
      values: clampParamValues(obj.values ?? {}),
    });
  }
  valid.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return valid;
}

export function isFactoryPresetName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return FACTORY_PRESETS.some((fp) => fp.name.toLowerCase() === lower);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}
