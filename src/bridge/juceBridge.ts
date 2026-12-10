/**
 * JUCE 8 WebBrowserComponent bridge for Earthquake OV.
 *
 * Native functions registered in PluginEditor.cpp:
 *   getState, setState, syncState, savePresets, loadPresets, getPluginInfo,
 *   beginGesture, endGesture
 *
 * Native events emitted by PluginEditor.cpp:
 *   stateRestored  – full state after the host restored a session / preset recall
 *   masterState    – parameter values changed outside the UI (host automation)
 *   meterData      – live metering every 100 ms
 *
 * When the page runs outside a JUCE host (plain browser during UI development)
 * state and user presets fall back to localStorage so the UI stays functional.
 * There are no mock audio sources or preview transports.
 */
import {
  clampState,
  DEFAULT_STATE,
  EarthquakeState,
  MeterData,
  ParamKey,
  PresetEntry,
  sanitizeUserPresets,
} from '../types/plugin';

const STATE_STORAGE_KEY = 'earthquake_ov_plugin_state_v3';
const PRESETS_STORAGE_KEY = 'earthquake_ov_user_presets_v2';
const NATIVE_CALL_TIMEOUT_MS = 3000;

interface JuceBackend {
  emitEvent: (eventId: string, payload: unknown) => void;
  addEventListener: (eventId: string, callback: (payload: unknown) => void) => unknown;
  removeEventListener?: (token: unknown) => void;
}

declare global {
  interface Window {
    __JUCE__?: {
      backend?: JuceBackend;
      initialisationData?: Record<string, unknown>;
    };
  }
}

export interface PluginInfo {
  name: string;
  company: string;
  version: string;
  wrapperType: string;
  sampleRate: number;
  latencySamples: number;
}

export interface JuceInitialState {
  state: EarthquakeState;
  userPresets: PresetEntry[];
}

export type NativeEventId = 'stateRestored' | 'masterState' | 'meterData';

type Listener = (payload: unknown) => void;

const pendingCalls = new Map<number, (value: unknown) => void>();
const listeners = new Map<string, Set<Listener>>();
const subscribedNativeEvents = new Set<string>();
let nextCallId = 1;
let completionHooked = false;

function getBackend(): JuceBackend | undefined {
  return typeof window !== 'undefined' ? window.__JUCE__?.backend : undefined;
}

export function isJuceHost(): boolean {
  return Boolean(getBackend());
}

function hookCompletionChannel(backend: JuceBackend): void {
  if (completionHooked) return;
  completionHooked = true;
  backend.addEventListener('__juce__complete', (raw: unknown) => {
    const payload = raw as { promiseId?: number; result?: unknown } | null;
    if (!payload || typeof payload.promiseId !== 'number') return;
    const resolve = pendingCalls.get(payload.promiseId);
    if (resolve) {
      pendingCalls.delete(payload.promiseId);
      resolve(payload.result);
    }
  });
}

/** Invokes a native function registered with WebBrowserComponent::Options::withNativeFunction. */
export function callNative<T = unknown>(name: string, ...params: unknown[]): Promise<T | null> {
  const backend = getBackend();
  if (!backend) return Promise.resolve(null);
  hookCompletionChannel(backend);

  const resultId = nextCallId++;
  return new Promise<T | null>((resolve) => {
    const timer = window.setTimeout(() => {
      if (pendingCalls.delete(resultId)) resolve(null);
    }, NATIVE_CALL_TIMEOUT_MS);

    pendingCalls.set(resultId, (value) => {
      window.clearTimeout(timer);
      resolve(value as T);
    });

    try {
      backend.emitEvent('__juce__invoke', { name, params, resultId });
    } catch {
      window.clearTimeout(timer);
      pendingCalls.delete(resultId);
      resolve(null);
    }
  });
}

/** Subscribes to a native event (stateRestored, masterState, meterData). Returns an unsubscribe fn. */
export function subscribe(eventId: NativeEventId, cb: Listener): () => void {
  let set = listeners.get(eventId);
  if (!set) {
    set = new Set();
    listeners.set(eventId, set);
  }
  set.add(cb);

  const backend = getBackend();
  if (backend && !subscribedNativeEvents.has(eventId)) {
    subscribedNativeEvents.add(eventId);
    backend.addEventListener(eventId, (payload: unknown) => {
      listeners.get(eventId)?.forEach((fn) => fn(payload));
    });
  }

  return () => {
    listeners.get(eventId)?.delete(cb);
  };
}

/** Parses a stateRestored / masterState payload into a validated EarthquakeState. */
export function parseStatePayload(raw: unknown, base: EarthquakeState): EarthquakeState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { state?: Partial<EarthquakeState> } & Partial<EarthquakeState>;
  const next = clampState(obj.state ?? obj, base);
  saveLocalState(next);
  return next;
}

export function parseMeterPayload(raw: unknown): MeterData | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<MeterData>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    inputLevel: num(d.inputLevel),
    outputLevel: num(d.outputLevel),
    saturation: num(d.saturation),
    lfoValue: num(d.lfoValue),
    hasAudio: true,
  };
}

/** Restores all parameter values, the selected preset and the user preset list on page load. */
export async function getJuceInitialState(): Promise<JuceInitialState> {
  if (isJuceHost()) {
    const payload = await callNative<{ state?: Partial<EarthquakeState>; userPresets?: unknown }>('getState');
    if (payload && typeof payload === 'object') {
      const state = clampState(payload.state ?? (payload as Partial<EarthquakeState>), DEFAULT_STATE);
      saveLocalState(state);
      return { state, userPresets: sanitizeUserPresets(payload.userPresets) };
    }
  }
  return { state: loadLocalState(), userPresets: loadLocalPresets() };
}

/** Pushes the current UI state (continuous edits) to the processor. */
export function syncStateToJuce(state: EarthquakeState): void {
  saveLocalState(state);
  if (isJuceHost()) void callNative('syncState', state);
}

/** Applies a complete state atomically (preset recall); the host sees one gesture per parameter. */
export function setStateToJuce(state: EarthquakeState): void {
  saveLocalState(state);
  if (isJuceHost()) void callNative('setState', state);
}

/** Persists the full user preset list through the JUCE bridge. Returns the list the plugin stored. */
export async function savePresets(presets: PresetEntry[]): Promise<PresetEntry[]> {
  const clean = sanitizeUserPresets(presets);
  if (isJuceHost()) {
    const res = await callNative<{ ok?: boolean; userPresets?: unknown; error?: string }>('savePresets', clean);
    if (res && typeof res === 'object') {
      if (res.ok === false) throw new Error(res.error || 'The plugin could not store the preset list.');
      return sanitizeUserPresets(res.userPresets ?? clean);
    }
    throw new Error('No response from the plugin while saving presets.');
  }
  saveLocalPresets(clean);
  return clean;
}

/** Loads the user preset list from the plugin (session state + shared preset library on disk). */
export async function loadPresets(): Promise<PresetEntry[]> {
  if (isJuceHost()) {
    const res = await callNative<unknown>('loadPresets');
    if (Array.isArray(res)) return sanitizeUserPresets(res);
    if (res && typeof res === 'object' && 'userPresets' in (res as object)) {
      return sanitizeUserPresets((res as { userPresets?: unknown }).userPresets);
    }
  }
  return loadLocalPresets();
}

export async function getPluginInfo(): Promise<PluginInfo | null> {
  return callNative<PluginInfo>('getPluginInfo');
}

export function beginGesture(paramId: ParamKey): void {
  if (isJuceHost()) void callNative('beginGesture', paramId);
}

export function endGesture(paramId: ParamKey): void {
  if (isJuceHost()) void callNative('endGesture', paramId);
}

function loadLocalState(): EarthquakeState {
  try {
    const raw = window.localStorage.getItem(STATE_STORAGE_KEY);
    return raw ? clampState(JSON.parse(raw) as Partial<EarthquakeState>, DEFAULT_STATE) : DEFAULT_STATE;
  } catch {
    return DEFAULT_STATE;
  }
}

function saveLocalState(state: EarthquakeState): void {
  try {
    window.localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage may be unavailable inside sandboxed WebViews
  }
}

function loadLocalPresets(): PresetEntry[] {
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    return raw ? sanitizeUserPresets(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function saveLocalPresets(presets: PresetEntry[]): void {
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // storage may be unavailable inside sandboxed WebViews
  }
}
