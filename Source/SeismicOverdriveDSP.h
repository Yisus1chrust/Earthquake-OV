#pragma once

#include <juce_dsp/juce_dsp.h>
#include <array>
#include <atomic>
#include <cmath>
#include <memory>
#include <vector>

/**
 * Earthquake OV — overdrive and seismic-alert modulation engine.
 *
 * Signal flow (wet path):
 *   Input -> sub-sonic HPF (28 Hz)
 *         -> 4x oversampled waveshaper (Tube / Fault / Magma), drive ramped per
 *            oversampled sample, clean below drive 10 % (blends to linear at 0 %)
 *         -> DC blocker (18 Hz, sample-rate aware)
 *         -> tectonic rumble low-band weight
 *         -> post-drive tone stack
 *         -> seismic-alert modulation (Amp / Filter / Dual), LFO driven, AFTER saturation
 *         -> output trim -> soft ceiling (bounded to +/-1.0)
 * Mix:
 *   latency-compensated dry  + wet  ->  stereo-linked peak limiter (ceiling 1.0)
 *   -> click-free bypass crossfade against the untouched, latency-aligned dry signal.
 *
 * The dry signal is never shaped, filtered or clipped: in bypass (and at 0 % blend
 * with a signal below 0 dBFS) the output is the input delayed by the reported latency.
 *
 * Every continuous parameter uses a linear SmoothedValue ramp of 30 ms evaluated
 * per sample (drive per oversampled sample) so automation never produces zipper noise.
 */
class SeismicOverdriveDSP
{
public:
    using LinearSmoother = juce::SmoothedValue<float, juce::ValueSmoothingTypes::Linear>;

    static constexpr double kSmoothingSeconds = 0.030; // 30 ms, inside the 20–50 ms window
    static constexpr int    kOversamplingOrder = 2;    // 2^2 = 4x
    static constexpr float  kOutputCeiling = 1.0f;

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
        float limiterGainReduction = 0.0f; // 0 = no reduction, 1 = full
    };

    SeismicOverdriveDSP() = default;

    void prepare (const juce::dsp::ProcessSpec& spec)
    {
        sampleRate   = spec.sampleRate > 0.0 ? spec.sampleRate : 44100.0;
        numChannels  = static_cast<int> (juce::jlimit<juce::uint32> (1u, 2u, spec.numChannels));
        maxBlockSize = static_cast<int> (juce::jmax<juce::uint32> (1u, spec.maximumBlockSize));

        juce::dsp::ProcessSpec monoSafeSpec { sampleRate, static_cast<juce::uint32> (maxBlockSize),
                                              static_cast<juce::uint32> (numChannels) };

        oversampling = std::make_unique<juce::dsp::Oversampling<float>> (
            static_cast<size_t> (numChannels), kOversamplingOrder,
            juce::dsp::Oversampling<float>::filterHalfBandPolyphaseIIR, true, true);
        oversampling->initProcessing (static_cast<size_t> (maxBlockSize));

        const auto osFactor = static_cast<int> (oversampling->getOversamplingFactor());
        latencySamples = static_cast<int> (std::lround (oversampling->getLatencyInSamples()));

        dryDelay.setMaximumDelayInSamples (juce::jmax (64, latencySamples + 32));
        dryDelay.prepare (monoSafeSpec);
        dryDelay.setDelay (static_cast<float> (latencySamples));

        pitchModDelay.setMaximumDelayInSamples (static_cast<int> (std::ceil (sampleRate * 0.020)) + 16);
        pitchModDelay.prepare (monoSafeSpec);

        auto setupFilter = [&monoSafeSpec] (auto& f, auto type, float cutoff, float q)
        {
            f.prepare (monoSafeSpec);
            f.setType (type);
            f.setCutoffFrequency (cutoff);
            f.setResonance (q);
        };
        using FT = juce::dsp::StateVariableTPTFilterType;
        setupFilter (preHighPass,   FT::highpass, 28.0f,   0.707f);
        setupFilter (rumbleFilter,  FT::lowpass,  74.0f,   1.35f);
        setupFilter (toneFilter,    FT::lowpass,  4200.0f, 0.78f);
        setupFilter (seismicFilter, FT::lowpass,  1800.0f, 1.2f);

        // Drive is ramped at the oversampled rate, everything else at the base rate.
        driveSmooth.reset (sampleRate * osFactor, kSmoothingSeconds);
        clipXfade.reset (sampleRate * osFactor, kSmoothingSeconds);
        for (auto* s : { &toneSmooth, &rumbleSmooth, &levelSmooth, &rateSmooth, &depthSmooth,
                         &contourSmooth, &mixSmooth, &bypassMixSmooth, &seismicEnableSmooth })
            s->reset (sampleRate, kSmoothingSeconds);

        driveCurve.assign (static_cast<size_t> (maxBlockSize * osFactor), 0.0f);
        dryBuffer.setSize (numChannels, maxBlockSize);
        wetBuffer.setSize (numChannels, maxBlockSize);

        dcR = std::exp (-juce::MathConstants<float>::twoPi * 18.0f / static_cast<float> (sampleRate));
        lfoSlewCoeff = 1.0f - std::exp (-juce::MathConstants<float>::twoPi * 35.0f / static_cast<float> (sampleRate));
        limiterRelease = std::exp (-1.0f / (0.080f * static_cast<float> (sampleRate)));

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
        lfoPhase = 0.0;
        lfoSlewed = 0.0f;
        limiterGain = 1.0f;
        lastToneNorm = -1.0f;
    }

    /** Jumps all smoothers to the given values (used after prepare so playback never starts with a ramp). */
    void snapToParameters (const Parameters& p) noexcept
    {
        const auto t = computeTargets (p);
        driveSmooth.setCurrentAndTargetValue (t.drive);
        toneSmooth.setCurrentAndTargetValue (t.tone);
        rumbleSmooth.setCurrentAndTargetValue (t.rumble);
        levelSmooth.setCurrentAndTargetValue (t.levelGain);
        rateSmooth.setCurrentAndTargetValue (t.rate);
        depthSmooth.setCurrentAndTargetValue (t.depth);
        contourSmooth.setCurrentAndTargetValue (t.contour);
        mixSmooth.setCurrentAndTargetValue (t.mix);
        bypassMixSmooth.setCurrentAndTargetValue (t.active);
        seismicEnableSmooth.setCurrentAndTargetValue (t.seismic);
        clipModeCurrent = clipModePrevious = juce::jlimit (0, 2, p.clipMode);
        clipXfade.setCurrentAndTargetValue (1.0f);
    }

    int getLatencySamples() const noexcept { return latencySamples; }

    MeterSnapshot getMeterSnapshot() const noexcept
    {
        return { meterInput.load (std::memory_order_relaxed),  meterOutput.load (std::memory_order_relaxed),
                 meterSat.load (std::memory_order_relaxed),    meterLfo.load (std::memory_order_relaxed),
                 meterGainReduction.load (std::memory_order_relaxed) };
    }

    void process (juce::AudioBuffer<float>& buffer, const Parameters& params)
    {
        juce::ScopedNoDenormals noDenormals;

        const int channels   = juce::jmin (numChannels, buffer.getNumChannels());
        const int numSamples = buffer.getNumSamples();
        if (channels <= 0 || numSamples <= 0 || oversampling == nullptr)
            return;

        setTargets (params);

        blockInPeak = blockOutPeak = blockSatPeak = 0.0f;
        blockMinLimiterGain = 1.0f;

        // Hosts may exceed the announced block size: process in chunks so no
        // allocation happens on the audio thread and the oversampler stays valid.
        for (int start = 0; start < numSamples; start += maxBlockSize)
            processChunk (buffer, channels, start, juce::jmin (maxBlockSize, numSamples - start), params);

        updateAtomicMeter (meterInput,  juce::jlimit (0.0f, 1.0f, blockInPeak));
        updateAtomicMeter (meterOutput, juce::jlimit (0.0f, 1.0f, blockOutPeak));
        updateAtomicMeter (meterSat, params.bypass || blockInPeak <= 0.002f ? 0.0f : juce::jlimit (0.0f, 1.0f, blockSatPeak));
        updateAtomicMeter (meterGainReduction, juce::jlimit (0.0f, 1.0f, 1.0f - blockMinLimiterGain));
        meterLfo.store (lfoSlewed, std::memory_order_relaxed);
    }

private:
    struct Targets
    {
        float drive, tone, rumble, levelGain, rate, depth, contour, mix, active, seismic;
    };

    static Targets computeTargets (const Parameters& p) noexcept
    {
        return { juce::jlimit (0.0f, 1.0f, p.drive * 0.01f),
                 juce::jlimit (0.0f, 1.0f, p.tone * 0.01f),
                 juce::jlimit (0.0f, 1.0f, p.rumble * 0.01f),
                 juce::Decibels::decibelsToGain (juce::jlimit (-24.0f, 12.0f, p.levelDb)),
                 juce::jlimit (0.15f, 14.0f, p.rateHz),
                 juce::jlimit (0.0f, 1.0f, p.depth * 0.01f),
                 juce::jlimit (0.0f, 1.0f, p.contour * 0.01f),
                 juce::jlimit (0.0f, 1.0f, p.mix * 0.01f),
                 p.bypass ? 0.0f : 1.0f,
                 p.seismicOn ? 1.0f : 0.0f };
    }

    void setTargets (const Parameters& p) noexcept
    {
        const auto t = computeTargets (p);
        driveSmooth.setTargetValue (t.drive);
        toneSmooth.setTargetValue (t.tone);
        rumbleSmooth.setTargetValue (t.rumble);
        levelSmooth.setTargetValue (t.levelGain);
        rateSmooth.setTargetValue (t.rate);
        depthSmooth.setTargetValue (t.depth);
        contourSmooth.setTargetValue (t.contour);
        mixSmooth.setTargetValue (t.mix);
        bypassMixSmooth.setTargetValue (t.active);
        seismicEnableSmooth.setTargetValue (t.seismic);

        // Clipping-stage switches crossfade between the two shapers over 30 ms.
        const int requested = juce::jlimit (0, 2, p.clipMode);
        if (requested != clipModeCurrent && ! clipXfade.isSmoothing())
        {
            clipModePrevious = clipModeCurrent;
            clipModeCurrent = requested;
            clipXfade.setCurrentAndTargetValue (0.0f);
            clipXfade.setTargetValue (1.0f);
        }
    }

    void processChunk (juce::AudioBuffer<float>& buffer, int channels, int start, int n, const Parameters& params)
    {
        // ---- 1. latency-aligned dry copy + pre-HPF wet copy -------------------------
        for (int ch = 0; ch < channels; ++ch)
        {
            const float* src = buffer.getReadPointer (ch, start);
            float* dryDst = dryBuffer.getWritePointer (ch);
            float* wetDst = wetBuffer.getWritePointer (ch);

            for (int i = 0; i < n; ++i)
            {
                const float x = src[i];
                blockInPeak = juce::jmax (blockInPeak, std::abs (x));
                dryDelay.pushSample (ch, x);
                dryDst[i] = dryDelay.popSample (ch);
                wetDst[i] = preHighPass.processSample (ch, x);
            }
        }

        // ---- 2. 4x oversampled saturation with per-sample drive ramp ----------------
        juce::dsp::AudioBlock<float> wetBlock (wetBuffer.getArrayOfWritePointers(),
                                               static_cast<size_t> (channels), static_cast<size_t> (n));
        auto osBlock = oversampling->processSamplesUp (wetBlock);
        const auto osN = osBlock.getNumSamples();

        // Smoothers are shared across channels, so render the ramps once.
        const bool xfading = clipXfade.isSmoothing();
        for (size_t i = 0; i < osN; ++i)
            driveCurve[i] = driveSmooth.getNextValue();

        for (size_t ch = 0; ch < osBlock.getNumChannels(); ++ch)
        {
            float* data = osBlock.getChannelPointer (ch);
            auto localXfade = clipXfade; // identical ramp for every channel

            for (size_t i = 0; i < osN; ++i)
            {
                const float drive = driveCurve[i];
                const float x = data[i];

                float y = saturate (x, drive, clipModeCurrent);
                if (xfading)
                {
                    const float k = localXfade.getNextValue();
                    y = saturate (x, drive, clipModePrevious) * (1.0f - k) + y * k;
                }
                data[i] = y;

                const float ax = std::abs (x);
                if (ax > 0.001f)
                    blockSatPeak = juce::jmax (blockSatPeak, juce::jlimit (0.0f, 1.0f, 1.0f - std::abs (y) / (ax * gainForDrive (drive, clipModeCurrent) + 1.0e-4f)));
            }
        }

        if (xfading)
            clipXfade.skip (static_cast<int> (osN));

        oversampling->processSamplesDown (wetBlock);

        // ---- 3. post-drive chain, seismic modulation, mix, limiter, bypass ---------
        const int alertTarget = juce::jlimit (0, 2, params.alertTarget);
        const float nyquistGuard = static_cast<float> (sampleRate * 0.42);

        for (int i = 0; i < n; ++i)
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

            lfoPhase += static_cast<double> (rateHz) / sampleRate;
            if (lfoPhase >= 1.0)
                lfoPhase -= std::floor (lfoPhase);

            const float rawLfo = evalSeismicWave (static_cast<float> (lfoPhase), contourNorm);
            lfoSlewed += lfoSlewCoeff * (rawLfo - lfoSlewed);

            const float effDepth = depthNorm * modEngage;

            if (std::abs (toneNorm - lastToneNorm) > 1.0e-5f)
            {
                lastToneNorm = toneNorm;
                toneFilter.setCutoffFrequency (juce::jlimit (200.0f, nyquistGuard, 750.0f * std::pow (12.26f, toneNorm)));
            }

            float ampMod = 1.0f;
            float pitchDelayMs = 2.6f;

            if (alertTarget == 0) // Amp: seismic tremolo
            {
                ampMod = 1.0f - effDepth * 0.78f * (0.5f - 0.5f * lfoSlewed);
            }
            else if (alertTarget == 1) // Filter: resonant alert sweep
            {
                const float sweep = juce::jlimit (0.0f, 1.0f, 0.5f + 0.5f * lfoSlewed * effDepth);
                seismicFilter.setCutoffFrequency (juce::jlimit (120.0f, nyquistGuard, 260.0f * std::pow (17.5f, sweep)));
                seismicFilter.setResonance (0.85f + effDepth * 2.25f);
            }
            else // Dual: pitch tremor + filter + subtle amplitude pulse
            {
                const float sweep = juce::jlimit (0.0f, 1.0f, 0.52f + 0.48f * lfoSlewed * effDepth);
                seismicFilter.setCutoffFrequency (juce::jlimit (140.0f, nyquistGuard, 320.0f * std::pow (15.0f, sweep)));
                seismicFilter.setResonance (0.82f + effDepth * 1.65f);
                pitchDelayMs = 2.8f + lfoSlewed * effDepth * 2.2f;
                ampMod = 1.0f - effDepth * 0.36f * (0.5f - 0.5f * lfoSlewed);
            }

            const float pitchDelaySamples = juce::jlimit (1.0f, static_cast<float> (sampleRate * 0.015),
                                                          pitchDelayMs * 0.001f * static_cast<float> (sampleRate));

            std::array<float, 2> dry {}, processed {};
            float framePeak = 0.0f;

            for (int ch = 0; ch < channels; ++ch)
            {
                const auto c = static_cast<size_t> (ch);
                float w = wetBuffer.getSample (ch, i);
                dry[c] = dryBuffer.getSample (ch, i);

                // DC blocker (asymmetric shapers create offset)
                const float dcOut = w - dcPrevX[c] + dcR * dcPrevY[c];
                dcPrevX[c] = w;
                dcPrevY[c] = dcOut;
                w = dcOut;

                // Tectonic rumble low-band weight
                w += std::tanh (rumbleFilter.processSample (ch, w) * 1.8f) * (rumbleNorm * 0.95f);

                // Tone stack
                const float toneLP = toneFilter.processSample (ch, w);
                w = toneLP + (w - toneLP) * (toneNorm * 0.45f);

                // Seismic-alert modulation — always after the saturation stage.
                // Filter/delay states are kept running so engaging never clicks.
                pitchModDelay.pushSample (ch, w);
                const float pitched = pitchModDelay.popSample (ch, pitchDelaySamples);
                const float filtered = seismicFilter.processSample (ch, alertTarget == 2 ? pitched : w);

                if (alertTarget == 0)
                    w *= ampMod;
                else if (alertTarget == 1)
                    w = w * (1.0f - effDepth) + filtered * effDepth;
                else
                    w = (w * (1.0f - effDepth * 0.85f) + filtered * (effDepth * 0.85f)) * ampMod;

                // Output trim, then a soft ceiling bounded to +/-1.0
                w = softCeiling (w * outGain);

                processed[c] = dry[c] * (1.0f - wetMix) + w * wetMix;
                framePeak = juce::jmax (framePeak, std::abs (processed[c]));
            }

            // Stereo-linked zero-latency peak limiter: instant attack, 80 ms release.
            // Transparent (gain == 1) whenever the processed signal stays below 0 dBFS.
            const float targetGain = framePeak > kOutputCeiling ? kOutputCeiling / framePeak : 1.0f;
            limiterGain = targetGain < limiterGain ? targetGain
                                                   : targetGain + (limiterGain - targetGain) * limiterRelease;
            blockMinLimiterGain = juce::jmin (blockMinLimiterGain, limiterGain);

            for (int ch = 0; ch < channels; ++ch)
            {
                const auto c = static_cast<size_t> (ch);
                const float limited = juce::jlimit (-kOutputCeiling, kOutputCeiling, processed[c] * limiterGain);

                // Bypass crossfade against the untouched dry signal (bit-exact when fully bypassed)
                const float out = activeMix >= 1.0f ? limited
                                : activeMix <= 0.0f ? dry[c]
                                                    : dry[c] + (limited - dry[c]) * activeMix;

                buffer.setSample (ch, start + i, out);
                blockOutPeak = juce::jmax (blockOutPeak, std::abs (out));
            }
        }
    }

    /** Pre-gain per clipping topology. */
    static inline float gainForDrive (float drive, int clipMode) noexcept
    {
        return clipMode == 0 ? 1.35f + drive * 11.5f
             : clipMode == 1 ? 1.85f + drive * 17.0f
                             : 2.60f + drive * 28.0f;
    }

    /** Saturation stage: blends to a perfectly linear path as drive approaches 0 %. */
    static inline float saturate (float x, float drive, int clipMode) noexcept
    {
        const float preGain = gainForDrive (drive, clipMode);
        const float compGain = clipMode == 0 ? 1.0f / (1.0f + drive * 0.65f)
                             : clipMode == 1 ? 1.0f / (1.0f + drive * 0.85f)
                                             : 1.0f / (1.0f + drive * 1.15f);
        const float shaped = shapeSample (x * preGain, clipMode) * compGain;
        const float engage = juce::jlimit (0.0f, 1.0f, drive * 10.0f); // fully engaged from 10 % drive
        return x + (shaped - x) * engage;
    }

    static inline float shapeSample (float x, int clipMode) noexcept
    {
        if (clipMode == 0)
        {
            // Tube: warm asymmetric triode curve (even harmonics), zero output at zero input
            return std::tanh (x + 0.14f) - std::tanh (0.14f);
        }
        if (clipMode == 1)
        {
            // Fault: punchy asymmetric op-amp / germanium knee
            constexpr float invHalfPi = 0.63661977236f;
            const float y = x >= 0.0f ? std::atan (x * 1.45f) * invHalfPi : std::tanh (x * 1.15f);
            return y * 1.08f;
        }
        // Magma: cascaded dual-stage fuzz
        const float s1 = std::tanh (x * 1.15f);
        return std::tanh ((s1 + 0.28f * s1 * s1 * s1) * 1.85f) * 0.96f;
    }

    /** Linear below 0.8, smooth knee above, asymptotically bounded to +/-1.0. */
    static inline float softCeiling (float x) noexcept
    {
        constexpr float knee = 0.8f;
        constexpr float range = 1.0f - knee;
        const float ax = std::abs (x);
        if (ax <= knee)
            return x;
        return std::copysign (knee + range * std::tanh ((ax - knee) / range), x);
    }

    static inline float evalSeismicWave (float phase, float contourNorm) noexcept
    {
        constexpr float twoPi = juce::MathConstants<float>::twoPi;
        const float swell  = std::sin (phase * twoPi);
        const float tremor = 0.64f * std::sin (phase * twoPi)
                           + 0.26f * std::sin (phase * twoPi * 3.0f + 0.6f)
                           + 0.16f * std::sin (phase * twoPi * 5.0f + 1.3f);
        const float alert  = std::tanh ((std::sin (phase * twoPi) + 0.52f * std::sin (phase * twoPi * 2.0f - 0.8f)) * 2.35f);

        if (contourNorm < 0.5f)
        {
            const float t = contourNorm * 2.0f;
            return swell + (tremor - swell) * t;
        }
        const float t = (contourNorm - 0.5f) * 2.0f;
        return tremor + (alert - tremor) * t;
    }

    static inline void updateAtomicMeter (std::atomic<float>& target, float newPeak) noexcept
    {
        const float prev = target.load (std::memory_order_relaxed);
        target.store (newPeak > prev ? newPeak : prev * 0.84f + newPeak * 0.16f, std::memory_order_relaxed);
    }

    double sampleRate = 44100.0;
    int numChannels = 2;
    int maxBlockSize = 512;
    int latencySamples = 0;

    std::unique_ptr<juce::dsp::Oversampling<float>> oversampling;
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::None> dryDelay;
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Lagrange3rd> pitchModDelay;

    juce::dsp::StateVariableTPTFilter<float> preHighPass, rumbleFilter, toneFilter, seismicFilter;

    LinearSmoother driveSmooth, toneSmooth, rumbleSmooth, levelSmooth, rateSmooth, depthSmooth,
                   contourSmooth, mixSmooth, bypassMixSmooth, seismicEnableSmooth, clipXfade;

    int clipModeCurrent = 1;
    int clipModePrevious = 1;

    std::vector<float> driveCurve;
    juce::AudioBuffer<float> dryBuffer, wetBuffer;

    std::array<float, 2> dcPrevX { 0.0f, 0.0f };
    std::array<float, 2> dcPrevY { 0.0f, 0.0f };
    float dcR = 0.9974f;

    double lfoPhase = 0.0;
    float lfoSlewed = 0.0f;
    float lfoSlewCoeff = 0.01f;
    float lastToneNorm = -1.0f;

    float limiterGain = 1.0f;
    float limiterRelease = 0.9997f;

    float blockInPeak = 0.0f, blockOutPeak = 0.0f, blockSatPeak = 0.0f, blockMinLimiterGain = 1.0f;

    std::atomic<float> meterInput { 0.0f }, meterOutput { 0.0f }, meterSat { 0.0f },
                       meterLfo { 0.0f }, meterGainReduction { 0.0f };
};
