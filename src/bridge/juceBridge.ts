import {
  clampState,
  DEFAULT_STATE,
  EarthquakeState,
  extractParamValues,
  FACTORY_PRESETS,
  isFactoryPresetName,
  MeterData,
  ParamKey,
  PresetEntry,
  sanitizeUserPresets,
} from '../types/plugin';

const STATE_STORAGE_KEY = 'earthquake_ov_plugin_state_v2';
const PRESETS_STORAGE_KEY = 'earthquake_ov_user_presets_v1';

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

export interface InitialHydrationPayload {
  state: EarthquakeState;
  userPresets: PresetEntry[];
}

export interface PresetOperationResult {
  ok: boolean;
  error?: string;
  state: EarthquakeState;
  userPresets: PresetEntry[];
}

type StateListener = (state: EarthquakeState) => void;
type MeterListener = (meter: MeterData) => void;

class EarthquakeBridge {
  private pendingCalls = new Map<number, { resolve: (val: unknown) => void; reject: (err: unknown) => void }>();
  private nextCallId = 1;
  private stateListeners = new Set<StateListener>();
  private meterListeners = new Set<MeterListener>();
  private initialized = false;

  public isJuceHost(): boolean {
    return typeof window !== 'undefined' && Boolean(window.__JUCE__?.backend);
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const backend = window.__JUCE__?.backend;
    if (!backend) return;

    // JUCE 8 native function completion channel
    backend.addEventListener('__juce__complete', (raw: unknown) => {
      const payload = raw as { promiseId?: number; result?: unknown } | null;
      if (!payload || typeof payload.promiseId !== 'number') return;
      const pending = this.pendingCalls.get(payload.promiseId);
      if (pending) {
        this.pendingCalls.delete(payload.promiseId);
        pending.resolve(payload.result);
      }
    });

    // Bidirectional C++ -> React full state sync (on DAW automation, preset load, or window reopen)
    backend.addEventListener('stateSync', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const parsed = clampState(raw as Partial<EarthquakeState>, DEFAULT_STATE);
      this.saveLocalState(parsed);
      this.stateListeners.forEach((cb) => cb(parsed));
    });

    // Real-time lock-free metering stream from processBlock (~30 Hz)
    backend.addEventListener('meterData', (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const d = raw as Partial<MeterData>;
      const meter: MeterData = {
        inputLevel: typeof d.inputLevel === 'number' ? d.inputLevel : 0,
        outputLevel: typeof d.outputLevel === 'number' ? d.outputLevel : 0,
        saturation: typeof d.saturation === 'number' ? d.saturation : 0,
        lfoValue: typeof d.lfoValue === 'number' ? d.lfoValue : 0,
        hasAudio: true,
      };
      this.meterListeners.forEach((cb) => cb(meter));
    });
  }

  private invokeNative<T = unknown>(name: string, ...params: unknown[]): Promise<T | null> {
    const backend = window.__JUCE__?.backend;
    if (!backend) return Promise.resolve(null);

    const resultId = this.nextCallId++;
    return new Promise<T | null>((resolve, reject) => {
      this.pendingCalls.set(resultId, {
        resolve: (val) => resolve(val as T),
        reject,
      });

      try {
        backend.emitEvent('__juce__invoke', {
          name,
          params,
          resultId,
        });
      } catch (err) {
        this.pendingCalls.delete(resultId);
        reject(err);
      }

      window.setTimeout(() => {
        if (this.pendingCalls.has(resultId)) {
          this.pendingCalls.delete(resultId);
          resolve(null);
        }
      }, 2500);
    });
  }

  public async requestInitialState(): Promise<InitialHydrationPayload> {
    this.init();

    if (this.isJuceHost()) {
      const payload = await this.invokeNative<{
        state?: Partial<EarthquakeState>;
        userPresets?: unknown;
      }>('requestState');

      if (payload && typeof payload === 'object') {
        const syncedState = clampState(payload.state ?? (payload as Partial<EarthquakeState>), DEFAULT_STATE);
        const userPresets = sanitizeUserPresets(payload.userPresets);
        this.saveLocalState(syncedState);
        return { state: syncedState, userPresets };
      }
    }

    return {
      state: this.loadLocalState(),
      userPresets: this.loadLocalUserPresets(),
    };
  }

  public async refreshUserPresets(): Promise<PresetEntry[]> {
    if (this.isJuceHost()) {
      const raw = await this.invokeNative<unknown>('refreshPresets');
      if (Array.isArray(raw)) {
        return sanitizeUserPresets(raw);
      }
    }
    return this.loadLocalUserPresets();
  }

  public beginGesture(paramId: ParamKey): void {
    if (this.isJuceHost()) {
      void this.invokeNative('beginGesture', paramId);
    }
  }

  public endGesture(paramId: ParamKey): void {
    if (this.isJuceHost()) {
      void this.invokeNative('endGesture', paramId);
    }
  }

  public setParameter(paramId: ParamKey, value: number | boolean, fullState: EarthquakeState): void {
    this.saveLocalState(fullState);
    if (this.isJuceHost()) {
      const numericValue = typeof value === 'boolean' ? (value ? 1 : 0) : value;
      void this.invokeNative('setParameter', paramId, numericValue);
    }
  }

  public async loadPreset(
    name: string,
    isUser: boolean,
    currentState: EarthquakeState
  ): Promise<PresetOperationResult> {
    if (this.isJuceHost()) {
      const res = await this.invokeNative<{
        ok?: boolean;
        error?: string;
        state?: Partial<EarthquakeState>;
        userPresets?: unknown;
      }>('loadPreset', name, isUser);

      if (res && typeof res === 'object') {
        const nextState = clampState(res.state ?? currentState, currentState);
        const userPresets = sanitizeUserPresets(res.userPresets);
        this.saveLocalState(nextState);
        return {
          ok: Boolean(res.ok),
          error: typeof res.error === 'string' ? res.error : undefined,
          state: nextState,
          userPresets,
        };
      }
    }

    const userPresets = this.loadLocalUserPresets();
    const target = isUser
      ? userPresets.find((p) => p.name.toLowerCase() === name.trim().toLowerCase())
      : FACTORY_PRESETS.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());

    if (!target) {
      return {
        ok: false,
        error: 'Preset not found.',
        state: currentState,
        userPresets,
      };
    }

    const nextState: EarthquakeState = {
      ...target.values,
      activePresetName: target.name,
      activePresetIsUser: target.isUser,
      activePresetModified: false,
    };
    this.saveLocalState(nextState);
    return { ok: true, state: nextState, userPresets };
  }

  public async saveUserPreset(
    rawName: string,
    currentState: EarthquakeState
  ): Promise<PresetOperationResult> {
    const cleanName = rawName.trim().replace(/\s+/g, ' ').slice(0, 64);

    if (!cleanName) {
      return {
        ok: false,
        error: 'Please enter a preset name.',
        state: currentState,
        userPresets: await this.refreshUserPresets(),
      };
    }

    if (isFactoryPresetName(cleanName)) {
      return {
        ok: false,
        error: 'Factory presets are protected. Choose a custom preset name.',
        state: currentState,
        userPresets: await this.refreshUserPresets(),
      };
    }

    if (this.isJuceHost()) {
      const res = await this.invokeNative<{
        ok?: boolean;
        error?: string;
        state?: Partial<EarthquakeState>;
        userPresets?: unknown;
      }>('saveUserPreset', cleanName);

      if (res && typeof res === 'object') {
        const nextState = clampState(res.state ?? currentState, currentState);
        const userPresets = sanitizeUserPresets(res.userPresets);
        this.saveLocalState(nextState);
        return {
          ok: Boolean(res.ok),
          error: typeof res.error === 'string' ? res.error : undefined,
          state: nextState,
          userPresets,
        };
      }
    }

    const existing = this.loadLocalUserPresets().filter(
      (p) => p.name.toLowerCase() !== cleanName.toLowerCase()
    );
    const updated: PresetEntry[] = [
      ...existing,
      {
        name: cleanName,
        isUser: true,
        values: extractParamValues(currentState),
      },
    ].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    this.saveLocalUserPresets(updated);
    const nextState: EarthquakeState = {
      ...currentState,
      activePresetName: cleanName,
      activePresetIsUser: true,
      activePresetModified: false,
    };
    this.saveLocalState(nextState);
    return { ok: true, state: nextState, userPresets: updated };
  }

  public async deleteUserPreset(
    name: string,
    currentState: EarthquakeState
  ): Promise<PresetOperationResult> {
    const cleanName = name.trim();
    if (!cleanName || isFactoryPresetName(cleanName)) {
      return {
        ok: false,
        error: 'Factory presets cannot be deleted.',
        state: currentState,
        userPresets: await this.refreshUserPresets(),
      };
    }

    if (this.isJuceHost()) {
      const res = await this.invokeNative<{
        ok?: boolean;
        error?: string;
        state?: Partial<EarthquakeState>;
        userPresets?: unknown;
      }>('deleteUserPreset', cleanName);

      if (res && typeof res === 'object') {
        const nextState = clampState(res.state ?? currentState, currentState);
        const userPresets = sanitizeUserPresets(res.userPresets);
        this.saveLocalState(nextState);
        return {
          ok: Boolean(res.ok),
          error: typeof res.error === 'string' ? res.error : undefined,
          state: nextState,
          userPresets,
        };
      }
    }

    const existing = this.loadLocalUserPresets();
    const filtered = existing.filter((p) => p.name.toLowerCase() !== cleanName.toLowerCase());
    if (filtered.length === existing.length) {
      return {
        ok: false,
        error: 'User preset not found.',
        state: currentState,
        userPresets: existing,
      };
    }

    this.saveLocalUserPresets(filtered);
    const wasActive =
      currentState.activePresetIsUser &&
      currentState.activePresetName.toLowerCase() === cleanName.toLowerCase();

    const nextState: EarthquakeState = wasActive
      ? {
          ...currentState,
          activePresetIsUser: false,
          activePresetModified: true,
        }
      : currentState;

    this.saveLocalState(nextState);
    return { ok: true, state: nextState, userPresets: filtered };
  }

  public onStateSync(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  public onMeterData(listener: MeterListener): () => void {
    this.meterListeners.add(listener);
    return () => this.meterListeners.delete(listener);
  }

  private loadLocalState(): EarthquakeState {
    try {
      const raw = window.localStorage.getItem(STATE_STORAGE_KEY);
      if (!raw) return DEFAULT_STATE;
      const parsed = JSON.parse(raw) as Partial<EarthquakeState>;
      return clampState(parsed, DEFAULT_STATE);
    } catch {
      return DEFAULT_STATE;
    }
  }

  private saveLocalState(state: EarthquakeState): void {
    try {
      window.localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore sandbox storage restrictions
    }
  }

  private loadLocalUserPresets(): PresetEntry[] {
    try {
      const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
      if (!raw) return [];
      return sanitizeUserPresets(JSON.parse(raw));
    } catch {
      return [];
    }
  }

  private saveLocalUserPresets(presets: PresetEntry[]): void {
    try {
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
    } catch {
      // Ignore sandbox storage restrictions
    }
  }
}

export const juceBridge = new EarthquakeBridge();
