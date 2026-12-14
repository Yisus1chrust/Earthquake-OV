# Earthquake OV — Modular Sound Technologies

Overdrive + seismic-alert modulation audio plug-in (VST3 / AU / Standalone) built with
JUCE 8 and a React/Vite WebView UI that is embedded into the binary.

![UI](docs/ui-screenshot.jpg)

## Repository Structure

```
CMakeLists.txt                 JUCE 8 plug-in target, web UI embedded via juce_add_binary_data
Source/
  PluginParameters.h           Full APVTS layout (12 parameters)
  SeismicOverdriveDSP.h        DSP engine (oversampled saturation, seismic modulation, limiter)
  PluginProcessor.{h,cpp}      Audio processing, XML session state, WebView bridge back-end
  PluginEditor.{h,cpp}         WebBrowserComponent host, native functions, 100 ms event timer
  PresetManager.h              User preset library (JSON, shared across instances)
Tests/DSPTests.cpp             DSP unit tests (-DEARTHQUAKE_BUILD_TESTS=ON)
src/                           React UI (ViewportScaler 900x600, preset manager, JUCE bridge)
scripts/verify-single-file.mjs Asserts dist/ contains one self-contained index.html
.github/workflows/             CI: web UI, macOS (VST3/AU/Standalone), Windows + Linux (VST3/Standalone)
```

## DSP Signal Chain

1. Sub-sonic high-pass (28 Hz) on the wet path only.
2. 4x oversampled waveshaper (Tube / Fault / Magma). Drive is ramped per oversampled sample;
   below 10 % drive the stage blends to a perfectly linear path (0 % = clean).
3. DC blocker (18 Hz, sample-rate aware), rumble low-band weight, tone stack.
4. Seismic-alert modulation (Amp / Filter / Dual) driven by an LFO, placed **after** saturation.
5. Output trim and soft ceiling bounded to ±1.0.
6. Latency-compensated dry/wet blend → stereo-linked zero-latency peak limiter (ceiling 1.0).
7. Click-free bypass crossfade against the untouched dry signal (bit-exact when bypassed).

All continuous parameters use `juce::SmoothedValue<float, juce::ValueSmoothingTypes::Linear>`
with a 30 ms ramp evaluated per sample. Clipping-stage switches crossfade over 30 ms.

## State and Presets

- `getStateInformation` writes one `XmlElement`: all APVTS parameters, the preset name /
  user / modified flags, and the user preset list as a JSON text child (`<UserPresets>`).
  `setStateInformation` parses and validates everything before committing it in one step.
- User presets are also written to a shared library file:
  - macOS: `~/Library/Audio/Presets/Modular Sound Technologies/Earthquake OV/UserPresets.json`
  - Windows: `%APPDATA%\Modular Sound Technologies\Earthquake OV\Presets\UserPresets.json`
  - Linux: `~/.config/Modular Sound Technologies/Earthquake OV/Presets/UserPresets.json`

## WebView Bridge

Native functions: `getState`, `setState`, `syncState`, `savePresets`, `loadPresets`,
`getPluginInfo`, `beginGesture`, `endGesture`.
Events (every 100 ms while visible): `meterData`, `masterState` (host-side parameter changes),
`stateRestored` (session restored by the host).

## Local Build

Requirements: Node.js 24, CMake ≥ 3.22, a C++20 compiler; Linux also needs
`libwebkit2gtk-4.1-dev libgtk-3-dev libasound2-dev` (see the workflow for the full list).

```bash
# 1. Web UI (single self-contained dist/index.html)
npm ci
npm run build          # vite build + single-file verification
npx tsc --noEmit       # typecheck

# 2. Plug-ins (CMake rebuilds the UI automatically when src/ changes; disable with -DEARTHQUAKE_BUILD_WEBUI=OFF)
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --parallel

# 3. Optional DSP unit tests
cmake -B build -DEARTHQUAKE_BUILD_TESTS=ON && cmake --build build --target EarthquakeOV_Tests
ctest --test-dir build --output-on-failure
```

Windows needs the WebView2 SDK NuGet package; pass its parent folder with
`-DJUCE_WEBVIEW2_PACKAGE_LOCATION=<folder containing Microsoft.Web.WebView2.*>`.
Artefacts are written to `build/EarthquakeOV_artefacts/Release/`.
