# Earthquake OV — Modular Sound Technologies

Hybrid **JUCE 8 C++20** DSP + **React/Vite WebView** overdrive and seismic-alert modulation audio plugin. Builds into **Standalone**, **VST3**, and **AU (macOS)** targets across macOS, Windows (WebView2), and Linux (WebKit2GTK).

## Repository Structure

```text
├── .github/workflows/build-plugins.yml   # CI/CD matrix for macOS, Windows, Linux
├── CMakeLists.txt                        # JUCE 8 + WebView2 + dual embedded/bundle asset setup
├── scripts/embed-web-assets.mjs          # Embeds Vite dist/ into C++ EmbeddedWebAssets
├── Source/
│   ├── PluginParameters.h                # Shared APVTS parameter IDs, ranges, and layout
│   ├── PresetManager.h                   # Cross-platform JSON user preset disk storage
│   ├── SeismicOverdriveDSP.h             # 4x oversampled overdrive + seismic-alert LFO DSP
│   ├── PluginProcessor.h / .cpp          # JUCE AudioProcessor + XML state & preset sync
│   └── PluginEditor.h / .cpp             # JUCE 8 WebBrowserComponent + native bridge
├── public/assets/aistudio/               # Modular Sound Technologies logo asset
└── src/
    ├── types/plugin.ts                   # Parameter specs, skew curves, and factory presets
    ├── bridge/juceBridge.ts              # JUCE 8 native function + event bridge
    ├── components/                       # RotaryKnob, ToggleSwitch, Footswitch, SeismographDisplay, HardwareMeter, BrandPlate, SeismicBackdrop
    └── App.tsx                           # Earthquake OV pedal faceplate
```

## DSP Signal Chain

1. **Pre-Conditioning HPF (28 Hz):** Cleans sub-sonic DC rumble before clipping.
2. **4× Polyphase Oversampled Overdrive Core:** Three analog-modeled topologies (`Tube`, `Fault`, `Magma`) with anti-aliasing half-band filtering and DC blocking.
3. **Tectonic Rumble Stage:** Warmly saturated 74 Hz resonant low-band weight.
4. **Active Tone Stack:** Smooth post-drive low-pass and presence tilt.
5. **Seismic-Alert Modulation Engine:** Morphable slew-limited LFO (`Swell` → `Tremor` → `Alert`) targeting `Amp`, `Filter`, or `Dual` (coupled fractional-delay micro-pitch warble + resonant sweep + amplitude pulse), with independent `Seismic Mod` engage switch.
6. **Latency-Compensated Parallel Blend & True Bypass:** Sample-accurate dry delay matching the oversampler group delay, soft output ceiling, and click-free 10 ms bypass crossfade.

## Local Build Instructions

```bash
# 1. Build React/Vite frontend into dist/
npm ci
npm run build

# 2. Configure & build native plugins with CMake + JUCE 8
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --parallel
```

On Windows, install the `Microsoft.Web.WebView2` NuGet package and pass `-DJUCE_WEBVIEW2_PACKAGE_LOCATION=<path-to-Microsoft.Web.WebView2>` to CMake (handled automatically in `.github/workflows/build-plugins.yml`).
