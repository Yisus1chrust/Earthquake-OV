#pragma once

#include <juce_dsp/juce_dsp.h>
#include <array>
#include <atomic>
#include <cmath>
#include <memory>

/**
 * Earthquake OV — High-Headroom Overdrive & Seismic-Alert Modulation Engine
 *
 * Signal Flow:
 *   Input -> Pre-HPF (28 Hz)
 *         -> 4x Polyphase Oversampled Nonlinear Overdrive Stage (Tube / Fault / Magma)
 *         -> DC Blocker (18 Hz)
 *         -> Tectonic Rumble Enhancer (74 Hz resonant sub-weight)
 *         -> Active Post-Drive Tone Stack
 *         -> Seismic-Alert Modulation Stage (Amp / Filter / Dual Pitch+Filter+Amp)
 *         -> Latency-Compensated Parallel Dry/Wet Blend
 *         -> Output Trim + Soft Safety Ceiling + Click-Free True Bypass Crossfade
 */
class SeismicOverdriveDSP
{
public:
    struct Parameters
    {
        float drive       = 58.0f;  // 0..100
        float tone        = 54.0f;  // 0..100
        float rumble      = 42.0f;  // 0..100
        float levelDb     = 0.0f;   // -24..+12 dB
        float rateHz      = 3.2f;   // 0.15..14 Hz
        float depth       = 48.0f;  // 0..100
        float contour     = 35.0f;  // 0..100
        float mix         = 85.0f;  // 0..100
        int   clipMode    = 1;      // 0: Tube, 1: Fault, 2: Magma
        int   alertTarget = 2;      // 0: Amp, 1: Filter, 2: Dual
        bool  seismicOn   = true;
        bool  bypass      = false;
    };

    struct MeterSnapshot
    {
        float inputLevel  = 0.0f;
        float outputLevel = 0.0f;
        float saturation  = 0.0f;
        float lfoValue    = 0.0f;
    };

    SeismicOverdriveDSP() = default;

    void prepare (const juce::dsp::ProcessSpec& spec)
    {
        sampleRate = spec.sampleRate > 0.0 ? spec.sampleRate : 44100.0;
        numChannels = static_cast<int> (juce::jlimit<juce::uint32> (1u, 2u, spec.numChannels));

        // 4x oversampling (factor 2 => 2^2 = 4x) with polyphase IIR half-band anti-aliasing filters
        oversampling = std::make_unique<juce::dsp::Oversampling<float>> (
            static_cast<size_t> (numChannels),
            2,
            juce::dsp::Oversampling<float>::filterHalfBandPolyphaseIIR,
            true);
        oversampling->initProcessing (spec.maximumBlockSize);
        oversampling->reset();

        latencySamples = static_cast<int> (std::lround (oversampling->getLatencyInSamples()));

        // Latency compensation line for parallel dry blend
        const int maxDelayComp = juce::jmax (64, latencySamples + 32);
        dryDelay.setMaximumDelayInSamples (maxDelayComp);
        dryDelay.prepare (spec);
        dryDelay.setDelay (static_cast<float> (latencySamples));

        // Fractional delay line for Dual-mode seismic micro-pitch warble (up to 15 ms)
        const int maxPitchDelay = static_cast<int> (std::ceil (sampleRate * 0.020)) + 16;
        pitchModDelay.setMaximumDelayInSamples (maxPitchDelay);
        pitchModDelay.prepare (spec);

        // Pre-saturation sub-sonic HPF
        preHighPass.prepare (spec);
        preHighPass.setType (juce::dsp::StateVariableTPTFilterType::highpass);
        preHighPass.setCutoffFrequency (28.0f);
        preHighPass.setResonance (0.707f);

        // Tectonic rumble low-band extractor (74 Hz resonant weight)
        rumbleFilter.prepare (spec);
        rumbleFilter.setType (juce::dsp::StateVariableTPTFilterType::lowpass);
        rumbleFilter.setCutoffFrequency (74.0f);
        rumbleFilter.setResonance (1.35f);

        // Post-drive active tone filter
        toneFilter.prepare (spec);
        toneFilter.setType (juce::dsp::StateVariableTPTFilterType::lowpass);
        toneFilter.setCutoffFrequency (4200.0f);
        toneFilter.setResonance (0.78f);

        // Seismic-alert modulated resonant filter
        seismicFilter.prepare (spec);
        seismicFilter.setType (juce::dsp::StateVariableTPTFilterType::lowpass);
        seismicFilter.setCutoffFrequency (1800.0f);
        seismicFilter.setResonance (1.2f);

        // Smoothers to eliminate zipper noise during automation or rapid knob twists
        const double smoothSec = 0.015;
        driveSmooth.reset (sampleRate, smoothSec);
        toneSmooth.reset (sampleRate, smoothSec);
        rumbleSmooth.reset (sampleRate, smoothSec);
        levelSmooth.reset (sampleRate, smoothSec);
        rateSmooth.reset (sampleRate, 0.025);
        depthSmooth.reset (sampleRate, smoothSec);
        contourSmooth.reset (sampleRate, smoothSec);
        mixSmooth.reset (sampleRate, smoothSec);
        bypassMixSmooth.reset (sampleRate, 0.010);
        seismicEnableSmooth.reset (sampleRate, 0.015);

        driveSmooth.setCurrentAndTargetValue (0.58f);
        toneSmooth.setCurrentAndTargetValue (0.54f);
        rumbleSmooth.setCurrentAndTargetValue (0.42f);
        levelSmooth.setCurrentAndTargetValue (1.0f);
        rateSmooth.setCurrentAndTargetValue (3.2f);
        depthSmooth.setCurrentAndTargetValue (0.48f);
        contourSmooth.setCurrentAndTargetValue (0.35f);
        mixSmooth.setCurrentAndTargetValue (0.85f);
        bypassMixSmooth.setCurrentAndTargetValue (1.0f);
        seismicEnableSmooth.setCurrentAndTargetValue (1.0f);

        dcPrevX.fill (0.0f);
        dcPrevY.fill (0.0f);
        lfoPhase = 0.0;
        lfoSlewed = 0.0f;

        // One-pole 35 Hz slew limiter on LFO output prevents clicks on steep Alert pulses
        lfoSlewCoeff = 1.0f - std::exp (-juce::MathConstants<float>::twoPi * 35.0f / static_cast<float> (sampleRate));

        dryBuffer.setSize (numChannels, static_cast<int> (spec.maximumBlockSize));
        wetBuffer.setSize (numChannels, static_cast<int> (spec.maximumBlockSize));

        reset();
    }

    void reset()
    {
        if (oversampling != nullptr)
            oversampling->reset();

        dryDelay.reset();
        pitchModDelay.reset();
        preHighPass.reset();
        rumbleFilter.reset();
        toneFilter.reset();
        seismicFilter.reset();
        dcPrevX.fill (0.0f);
        dcPrevY.fill (0.0f);
        lfoSlewed = 0.0f;
    }

    int getLatencySamples() const noexcept
    {
        return latencySamples;
    }

    MeterSnapshot getMeterSnapshot() const noexcept
    {
        return {
            meterInput.load (std::memory_order_relaxed),
            meterOutput.load (std::memory_order_relaxed),
            meterSat.load (std::memory_order_relaxed),
            meterLfo.load (std::memory_order_relaxed)
        };
    }

    void process (juce::AudioBuffer<float>& buffer, const Parameters& params)
    {
        juce::ScopedNoDenormals noDenormals;

        const int totalChannels = juce::jmin (numChannels, buffer.getNumChannels());
        const int numSamples    = buffer.getNumSamples();
        if (totalChannels <= 0 || numSamples <= 0 || oversampling == nullptr)
            return;

        if (dryBuffer.getNumSamples() < numSamples || dryBuffer.getNumChannels() < totalChannels)
        {
            dryBuffer.setSize (totalChannels, numSamples, false, false, true);
            wetBuffer.setSize (totalChannels, numSamples, false, false, true);
        }

        // Set smoother targets
        driveSmooth.setTargetValue (juce::jlimit (0.0f, 1.0f, params.drive * 0.01f));
        toneSmooth.setTargetValue (juce::jlimit (0.0f, 1.0f, params.tone * 0.01f));
        rumbleSmooth.setTargetValue (juce::jlimit (0.0f, 1.0f, params.rumble * 0.01f));
        levelSmooth.setTargetValue (juce::Decibels::decibelsToGain (juce::jlimit (-24.0f, 12.0f, params.levelDb)));
        rateSmooth.setTargetValue (juce::jlimit (0.15f, 14.0f, params.rateHz));
        depthSmooth.setTargetValue (juce::jlimit (0.0f, 1.0f, params.depth * 0.01f));
        contourSmooth.setTargetValue (juce::jlimit (0.0f, 1.0f, params.contour * 0.01f));
        mixSmooth.setTargetValue (juce::jlimit (0.0f, 1.0f, params.mix * 0.01f));
        bypassMixSmooth.setTargetValue (params.bypass ? 0.0f : 1.0f);
        seismicEnableSmooth.setTargetValue (params.seismicOn ? 1.0f : 0.0f);

        // Measure input peak & prepare latency-compensated dry copy + wet copy
        float blockInPeak = 0.0f;
        for (int ch = 0; ch < totalChannels; ++ch)
        {
            const float* src = buffer.getReadPointer (ch);
            float* dryDst    = dryBuffer.getWritePointer (ch);
            float* wetDst    = wetBuffer.getWritePointer (ch);

            for (int i = 0; i < numSamples; ++i)
            {
                const float x = src[i];
                blockInPeak = juce::jmax (blockInPeak, std::abs (x));
                dryDelay.pushSample (ch, x);
                dryDst[i] = dryDelay.popSample (ch);
                wetDst[i] = preHighPass.processSample (ch, x);
            }
        }

        // ------------------------------------------------------------------
        // 1. 4x Oversampled Overdrive Waveshaper Core (Alias-Free Saturation)
        // ------------------------------------------------------------------
        juce::dsp::AudioBlock<float> wetBlock (wetBuffer.getArrayOfWritePointers(),
                                               static_cast<size_t> (totalChannels),
                                               static_cast<size_t> (numSamples));
        auto osBlock = oversampling->processSamplesUp (wetBlock);

        const size_t osNumSamples = osBlock.getNumSamples();
        const float blockDrive = driveSmooth.getTargetValue();
        const int clipMode = juce::jlimit (0, 2, params.clipMode);

        // Pre-gain scales musically across the 3 clipping topologies
        const float preGain = (clipMode == 0)
                                  ? (1.35f + blockDrive * 11.5f)
                                  : (clipMode == 1 ? (1.85f + blockDrive * 17.0f)
                                                   : (2.60f + blockDrive * 28.0f));
        const float compGain = (clipMode == 0)
                                   ? (1.0f / (1.0f + blockDrive * 0.65f))
                                   : (clipMode == 1 ? (1.0f / (1.0f + blockDrive * 0.85f))
                                                    : (1.0f / (1.0f + blockDrive * 1.15f)));

        float blockSatAccum = 0.0f;

        for (size_t ch = 0; ch < osBlock.getNumChannels(); ++ch)
        {
            float* data = osBlock.getChannelPointer (ch);
            for (size_t i = 0; i < osNumSamples; ++i)
            {
                const float x = data[i];
                const float driven = x * preGain;
                const float shaped = shapeSample (driven, clipMode);
                data[i] = shaped * compGain;

                const float satDelta = std::abs (driven) > 0.001f
                                           ? juce::jlimit (0.0f, 1.0f, 1.0f - std::abs (shaped) / (std::abs (driven) + 1e-4f))
                                           : 0.0f;
                blockSatAccum = juce::jmax (blockSatAccum, satDelta);
            }
        }

        oversampling->processSamplesDown (wetBlock);

        // ------------------------------------------------------------------
        // 2. DC Block + Tectonic Rumble + Tone Stack + Seismic-Alert Mod + Mix
        // ------------------------------------------------------------------
        const float dcR = 0.9974f; // ~18 Hz at 44.1kHz
        const int alertTarget = juce::jlimit (0, 2, params.alertTarget);
        float blockOutPeak = 0.0f;
        float lastLfo = lfoSlewed;

        for (int i = 0; i < numSamples; ++i)
        {
            const float toneNorm    = toneSmooth.getNextValue();
            const float rumbleNorm  = rumbleSmooth.getNextValue();
            const float outGain     = levelSmooth.getNextValue();
            const float rateHz      = rateSmooth.getNextValue();
            const float depthNorm   = depthSmooth.getNextValue();
            const float contourNorm = contourSmooth.getNextValue();
            const float wetMix      = mixSmooth.getNextValue();
            const float activeMix   = bypassMixSmooth.getNextValue();
            const float modEngage   = seismicEnableSmooth.getNextValue();

            // Advance Seismic-Alert LFO phase & evaluate slewed contour
            lfoPhase += static_cast<double> (rateHz) / sampleRate;
            if (lfoPhase >= 1.0)
                lfoPhase -= std::floor (lfoPhase);

            const float rawLfo = evalSeismicWave (static_cast<float> (lfoPhase), contourNorm);
            lfoSlewed += lfoSlewCoeff * (rawLfo - lfoSlewed);
            lastLfo = lfoSlewed;

            const float effDepth = depthNorm * modEngage;

            // Update post-drive tone filter cutoff exponentially (750 Hz .. 9200 Hz)
            const float toneCutoff = 750.0f * std::pow (12.26f, toneNorm);
            toneFilter.setCutoffFrequency (juce::jlimit (200.0f, static_cast<float> (sampleRate * 0.42), toneCutoff));

            // Compute Seismic-Alert modulation targets
            float ampMod = 1.0f;
            float pitchDelayMs = 2.6f;

            if (alertTarget == 0) // AMP: optical seismic tremolo surge
            {
                const float unipolar = 0.5f - 0.5f * lfoSlewed; // 0..1 dip
                ampMod = 1.0f - effDepth * 0.78f * unipolar;
            }
            else if (alertTarget == 1) // FILTER: dynamic seismic-alert resonant sweep
            {
                const float sweepNorm = juce::jlimit (0.0f, 1.0f, 0.5f + 0.5f * lfoSlewed * effDepth);
                const float modCutoff = 260.0f * std::pow (17.5f, sweepNorm);
                seismicFilter.setCutoffFrequency (juce::jlimit (120.0f, static_cast<float> (sampleRate * 0.42), modCutoff));
                seismicFilter.setResonance (0.85f + effDepth * 2.25f);
            }
            else // DUAL: coupled pitch tremor + resonant filter + subtle amplitude pulse
            {
                const float sweepNorm = juce::jlimit (0.0f, 1.0f, 0.52f + 0.48f * lfoSlewed * effDepth);
                const float modCutoff = 320.0f * std::pow (15.0f, sweepNorm);
                seismicFilter.setCutoffFrequency (juce::jlimit (140.0f, static_cast<float> (sampleRate * 0.42), modCutoff));
                seismicFilter.setResonance (0.82f + effDepth * 1.65f);

                // Fractional delay pitch warble (0.4 ms .. 5.2 ms)
                pitchDelayMs = 2.8f + lfoSlewed * effDepth * 2.2f;

                const float unipolar = 0.5f - 0.5f * lfoSlewed;
                ampMod = 1.0f - effDepth * 0.36f * unipolar;
            }

            const float pitchDelaySamples = juce::jlimit (1.0f,
                                                          static_cast<float> (sampleRate * 0.015),
                                                          pitchDelayMs * 0.001f * static_cast<float> (sampleRate));

            for (int ch = 0; ch < totalChannels; ++ch)
            {
                float w = wetBuffer.getSample (ch, i);
                const float d = dryBuffer.getSample (ch, i);

                // DC blocker
                const float dcOut = w - dcPrevX[static_cast<size_t> (ch)] + dcR * dcPrevY[static_cast<size_t> (ch)];
                dcPrevX[static_cast<size_t> (ch)] = w;
                dcPrevY[static_cast<size_t> (ch)] = dcOut;
                w = dcOut;

                // Tectonic rumble sub-harmonic weight (warmly saturated low band)
                const float lowBand = rumbleFilter.processSample (ch, w);
                const float rumbleAdd = std::tanh (lowBand * 1.8f) * (rumbleNorm * 0.95f);
                w += rumbleAdd;

                // Active tone stack
                const float toneLP = toneFilter.processSample (ch, w);
                const float presenceBoost = (w - toneLP) * (toneNorm * 0.45f);
                w = toneLP + presenceBoost;

                // Apply Seismic-Alert modulation stage
                if (effDepth > 0.0005f)
                {
                    if (alertTarget == 0)
                    {
                        w *= ampMod;
                    }
                    else if (alertTarget == 1)
                    {
                        const float filtered = seismicFilter.processSample (ch, w);
                        w = w * (1.0f - effDepth) + filtered * effDepth;
                    }
                    else
                    {
                        pitchModDelay.pushSample (ch, w);
                        const float pitched = pitchModDelay.popSample (ch, pitchDelaySamples);
                        const float filtered = seismicFilter.processSample (ch, pitched);
                        w = (w * (1.0f - effDepth * 0.85f) + filtered * (effDepth * 0.85f)) * ampMod;
                    }
                }
                else
                {
                    // Keep delay/filter states warm to avoid transients on engage
                    pitchModDelay.pushSample (ch, w);
                    (void) pitchModDelay.popSample (ch, pitchDelaySamples);
                    (void) seismicFilter.processSample (ch, w);
                }

                // Output trim + musical soft safety ceiling
                w = softCeiling (w * outGain);

                // Parallel dry/wet blend + click-free true-bypass crossfade
                const float processed = d * (1.0f - wetMix) + w * wetMix;
                const float outSample = d * (1.0f - activeMix) + processed * activeMix;

                buffer.setSample (ch, i, outSample);
                blockOutPeak = juce::jmax (blockOutPeak, std::abs (outSample));
            }
        }

        // Update lock-free UI metering atomics with smooth release ballistics
        updateAtomicMeter (meterInput, juce::jlimit (0.0f, 1.0f, blockInPeak));
        updateAtomicMeter (meterOutput, juce::jlimit (0.0f, 1.0f, blockOutPeak));
        updateAtomicMeter (meterSat, params.bypass ? 0.0f : juce::jlimit (0.0f, 1.0f, blockSatAccum * (blockInPeak > 0.002f ? 1.0f : 0.0f)));
        meterLfo.store (lastLfo, std::memory_order_relaxed);
    }

private:
    static inline float shapeSample (float x, int clipMode) noexcept
    {
        if (clipMode == 0)
        {
            // Tube: warm asymmetric triode saturation with even-order richness
            const float biased = x + 0.14f;
            return std::tanh (biased) - std::tanh (0.14f);
        }
        if (clipMode == 1)
        {
            // Fault: punchy hard-knee germanium / op-amp overdrive
            constexpr float invHalfPi = 0.63661977236f;
            const float pos = x >= 0.0f ? std::atan (x * 1.45f) * invHalfPi
                                        : std::tanh (x * 1.15f);
            return pos * 1.08f;
        }
        // Magma: cascaded dual-stage volcanic overdrive-fuzz
        const float stage1 = std::tanh (x * 1.15f);
        const float stage2 = std::tanh ((stage1 + 0.28f * stage1 * stage1 * stage1) * 1.85f);
        return stage2 * 0.96f;
    }

    static inline float softCeiling (float x) noexcept
    {
        // Transparent up to ~0.85, gently compresses hot peaks below 1.25
        if (std::abs (x) <= 0.85f)
            return x;
        return 0.85f * (x > 0.0f ? 1.0f : -1.0f)
               + 0.35f * std::tanh ((x - 0.85f * (x > 0.0f ? 1.0f : -1.0f)) / 0.35f);
    }

    static inline float evalSeismicWave (float phase, float contourNorm) noexcept
    {
        constexpr float twoPi = juce::MathConstants<float>::twoPi;

        // 1. Tectonic smooth swell
        const float swell = std::sin (phase * twoPi);

        // 2. Seismic shudder (coupled fundamental + 3rd + 5th harmonics)
        const float tremor = 0.64f * std::sin (phase * twoPi)
                           + 0.26f * std::sin (phase * twoPi * 3.0f + 0.6f)
                           + 0.16f * std::sin (phase * twoPi * 5.0f + 1.3f);

        // 3. Alert pulse (asymmetric soft-saturated emergency sweep)
        const float pulseRaw = std::sin (phase * twoPi) + 0.52f * std::sin (phase * twoPi * 2.0f - 0.8f);
        const float alert = std::tanh (pulseRaw * 2.35f);

        if (contourNorm < 0.5f)
        {
            const float t = contourNorm * 2.0f;
            return swell * (1.0f - t) + tremor * t;
        }

        const float t = (contourNorm - 0.5f) * 2.0f;
        return tremor * (1.0f - t) + alert * t;
    }

    static inline void updateAtomicMeter (std::atomic<float>& target, float newPeak) noexcept
    {
        const float prev = target.load (std::memory_order_relaxed);
        const float smoothed = newPeak > prev ? newPeak : (prev * 0.84f + newPeak * 0.16f);
        target.store (smoothed, std::memory_order_relaxed);
    }

    double sampleRate = 44100.0;
    int numChannels = 2;
    int latencySamples = 0;

    std::unique_ptr<juce::dsp::Oversampling<float>> oversampling;
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear> dryDelay;
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Lagrange3rd> pitchModDelay;

    juce::dsp::StateVariableTPTFilter<float> preHighPass;
    juce::dsp::StateVariableTPTFilter<float> rumbleFilter;
    juce::dsp::StateVariableTPTFilter<float> toneFilter;
    juce::dsp::StateVariableTPTFilter<float> seismicFilter;

    juce::SmoothedValue<float> driveSmooth;
    juce::SmoothedValue<float> toneSmooth;
    juce::SmoothedValue<float> rumbleSmooth;
    juce::SmoothedValue<float> levelSmooth;
    juce::SmoothedValue<float> rateSmooth;
    juce::SmoothedValue<float> depthSmooth;
    juce::SmoothedValue<float> contourSmooth;
    juce::SmoothedValue<float> mixSmooth;
    juce::SmoothedValue<float> bypassMixSmooth;
    juce::SmoothedValue<float> seismicEnableSmooth;

    std::array<float, 2> dcPrevX { 0.0f, 0.0f };
    std::array<float, 2> dcPrevY { 0.0f, 0.0f };

    double lfoPhase = 0.0;
    float lfoSlewed = 0.0f;
    float lfoSlewCoeff = 0.01f;

    juce::AudioBuffer<float> dryBuffer;
    juce::AudioBuffer<float> wetBuffer;

    std::atomic<float> meterInput  { 0.0f };
    std::atomic<float> meterOutput { 0.0f };
    std::atomic<float> meterSat    { 0.0f };
    std::atomic<float> meterLfo    { 0.0f };
};
