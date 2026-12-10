// Earthquake OV — DSP unit tests (build with -DEARTHQUAKE_BUILD_TESTS=ON, run via ctest).
#include <juce_core/juce_core.h>
#include <juce_dsp/juce_dsp.h>
#include "SeismicOverdriveDSP.h"
#include <iostream>

namespace
{
    constexpr double kSampleRate = 48000.0;
    constexpr int kBlock = 256;

    void fillSine (juce::AudioBuffer<float>& b, float amplitude, double freq, int64_t& sampleIndex)
    {
        for (int i = 0; i < b.getNumSamples(); ++i, ++sampleIndex)
        {
            const auto v = amplitude * static_cast<float> (std::sin (juce::MathConstants<double>::twoPi * freq * (double) sampleIndex / kSampleRate));
            for (int ch = 0; ch < b.getNumChannels(); ++ch)
                b.setSample (ch, i, v);
        }
    }

    std::unique_ptr<SeismicOverdriveDSP> makeEngine (const SeismicOverdriveDSP::Parameters& p, int maxBlock = kBlock)
    {
        auto dsp = std::make_unique<SeismicOverdriveDSP>();
        dsp->prepare ({ kSampleRate, static_cast<juce::uint32> (maxBlock), 2 });
        dsp->snapToParameters (p);
        return dsp;
    }
}

class SeismicOverdriveTests final : public juce::UnitTest
{
public:
    SeismicOverdriveTests() : juce::UnitTest ("SeismicOverdriveDSP", "Earthquake OV") {}

    void runTest() override
    {
        beginTest ("Hot input at max drive / +12 dB level never exceeds +/-1.0");
        {
            SeismicOverdriveDSP::Parameters p;
            p.drive = 100.0f; p.levelDb = 12.0f; p.mix = 100.0f; p.rumble = 100.0f; p.depth = 100.0f;
            for (int mode = 0; mode < 3; ++mode)
            {
                p.clipMode = mode;
                auto dsp = makeEngine (p);
                juce::AudioBuffer<float> buf (2, kBlock);
                int64_t idx = 0;
                float peak = 0.0f;
                for (int block = 0; block < 400; ++block)
                {
                    fillSine (buf, 4.0f, 82.4, idx); // +12 dBFS input
                    dsp->process (buf, p);
                    peak = juce::jmax (peak, buf.getMagnitude (0, kBlock));
                }
                expectLessOrEqual (peak, 1.0f, "clip mode " + juce::String (mode));
            }
        }

        beginTest ("Bypass is bit-exact (latency-aligned dry signal)");
        {
            SeismicOverdriveDSP::Parameters p;
            p.bypass = true;
            auto dsp = makeEngine (p);
            const int latency = dsp->getLatencySamples();
            juce::AudioBuffer<float> buf (2, kBlock);
            std::vector<float> input, output;
            int64_t idx = 0;
            for (int block = 0; block < 20; ++block)
            {
                fillSine (buf, 0.7f, 440.0, idx);
                input.insert (input.end(), buf.getReadPointer (0), buf.getReadPointer (0) + kBlock);
                dsp->process (buf, p);
                output.insert (output.end(), buf.getReadPointer (0), buf.getReadPointer (0) + kBlock);
            }
            float maxErr = 0.0f;
            for (size_t i = (size_t) latency; i < output.size(); ++i)
                maxErr = juce::jmax (maxErr, std::abs (output[i] - input[i - (size_t) latency]));
            expectEquals (maxErr, 0.0f);
        }

        beginTest ("Clean path: 0 % blend passes the dry signal untouched");
        {
            SeismicOverdriveDSP::Parameters p;
            p.mix = 0.0f;
            auto dsp = makeEngine (p);
            const int latency = dsp->getLatencySamples();
            juce::AudioBuffer<float> buf (2, kBlock);
            std::vector<float> input, output;
            int64_t idx = 0;
            for (int block = 0; block < 20; ++block)
            {
                fillSine (buf, 0.9f, 1000.0, idx);
                input.insert (input.end(), buf.getReadPointer (1), buf.getReadPointer (1) + kBlock);
                dsp->process (buf, p);
                output.insert (output.end(), buf.getReadPointer (1), buf.getReadPointer (1) + kBlock);
            }
            float maxErr = 0.0f;
            for (size_t i = (size_t) latency; i < output.size(); ++i)
                maxErr = juce::jmax (maxErr, std::abs (output[i] - input[i - (size_t) latency]));
            expectLessOrEqual (maxErr, 1.0e-6f);
        }

        beginTest ("Silence in -> silence out (no DC, no self-oscillation)");
        {
            SeismicOverdriveDSP::Parameters p;
            p.drive = 100.0f; p.clipMode = 0; p.depth = 100.0f;
            auto dsp = makeEngine (p);
            juce::AudioBuffer<float> buf (2, kBlock);
            float peak = 0.0f;
            for (int block = 0; block < 100; ++block)
            {
                buf.clear();
                dsp->process (buf, p);
                peak = juce::jmax (peak, buf.getMagnitude (0, kBlock));
            }
            expectLessOrEqual (peak, 1.0e-6f);
        }

        beginTest ("Parameter jumps are ramped (no zipper steps) and oversized host blocks are handled");
        {
            SeismicOverdriveDSP::Parameters p;
            p.drive = 0.0f; p.mix = 100.0f; p.seismicOn = false; p.levelDb = -6.0f;
            auto dsp = makeEngine (p, 128);
            juce::AudioBuffer<float> buf (2, 1024); // larger than the prepared block size
            int64_t idx = 0;
            fillSine (buf, 0.25f, 110.0, idx);
            dsp->process (buf, p);

            float steadyMaxStep = 0.0f;
            fillSine (buf, 0.25f, 110.0, idx);
            dsp->process (buf, p);
            for (int i = 1; i < 1024; ++i)
                steadyMaxStep = juce::jmax (steadyMaxStep, std::abs (buf.getSample (0, i) - buf.getSample (0, i - 1)));

            p.drive = 100.0f; p.levelDb = 12.0f; p.clipMode = 2; // abrupt automation jump
            fillSine (buf, 0.25f, 110.0, idx);
            dsp->process (buf, p);
            float jumpMaxStep = 0.0f;
            bool finite = true;
            for (int i = 1; i < 1024; ++i)
            {
                finite = finite && std::isfinite (buf.getSample (0, i));
                jumpMaxStep = juce::jmax (jumpMaxStep, std::abs (buf.getSample (0, i) - buf.getSample (0, i - 1)));
            }
            expect (finite);
            // A 110 Hz signal at <= 1.0 peak changes by at most ~0.015/sample; an unsmoothed
            // jump would produce a step of several tenths. Allow headroom for added harmonics.
            expectLessOrEqual (jumpMaxStep, 0.25f);
            expectGreaterThan (steadyMaxStep, 0.0f);
        }
    }
};

static SeismicOverdriveTests seismicOverdriveTests;

int main()
{
    juce::UnitTestRunner runner;
    runner.setAssertOnFailure (false);
    runner.runTestsInCategory ("Earthquake OV");

    int failures = 0;
    for (int i = 0; i < runner.getNumResults(); ++i)
        failures += runner.getResult (i)->failures;

    std::cout << (failures == 0 ? "ALL TESTS PASSED" : "TESTS FAILED") << " (" << failures << " failures)" << std::endl;
    return failures == 0 ? 0 : 1;
}
