#pragma once

#include <juce_audio_processors/juce_audio_processors.h>

namespace EarthquakeParams
{
    inline constexpr const char* drive       = "drive";
    inline constexpr const char* tone        = "tone";
    inline constexpr const char* rumble      = "rumble";
    inline constexpr const char* level       = "level";
    inline constexpr const char* rate        = "rate";
    inline constexpr const char* depth       = "depth";
    inline constexpr const char* contour     = "contour";
    inline constexpr const char* mix         = "mix";
    inline constexpr const char* clipMode    = "clipMode";
    inline constexpr const char* alertTarget = "alertTarget";
    inline constexpr const char* seismicOn   = "seismicOn";
    inline constexpr const char* bypass      = "bypass";

    inline const juce::StringArray allParamIds {
        drive, tone, rumble, level, rate, depth, contour, mix,
        clipMode, alertTarget, seismicOn, bypass
    };

    inline juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout()
    {
        std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { drive, 1 },
            "Drive",
            juce::NormalisableRange<float> (0.0f, 100.0f, 0.1f),
            58.0f,
            juce::AudioParameterFloatAttributes().withLabel ("%")));

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { tone, 1 },
            "Tone",
            juce::NormalisableRange<float> (0.0f, 100.0f, 0.1f),
            54.0f,
            juce::AudioParameterFloatAttributes().withLabel ("%")));

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { rumble, 1 },
            "Rumble",
            juce::NormalisableRange<float> (0.0f, 100.0f, 0.1f),
            42.0f,
            juce::AudioParameterFloatAttributes().withLabel ("%")));

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { level, 1 },
            "Level",
            juce::NormalisableRange<float> (-24.0f, 12.0f, 0.1f),
            0.0f,
            juce::AudioParameterFloatAttributes().withLabel ("dB")));

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { rate, 1 },
            "Tremor Rate",
            juce::NormalisableRange<float> (0.15f, 14.0f, 0.01f, 0.42f),
            3.2f,
            juce::AudioParameterFloatAttributes().withLabel ("Hz")));

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { depth, 1 },
            "Seismic Depth",
            juce::NormalisableRange<float> (0.0f, 100.0f, 0.1f),
            48.0f,
            juce::AudioParameterFloatAttributes().withLabel ("%")));

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { contour, 1 },
            "Alert Contour",
            juce::NormalisableRange<float> (0.0f, 100.0f, 0.1f),
            35.0f,
            juce::AudioParameterFloatAttributes().withLabel ("%")));

        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { mix, 1 },
            "Blend",
            juce::NormalisableRange<float> (0.0f, 100.0f, 0.1f),
            85.0f,
            juce::AudioParameterFloatAttributes().withLabel ("%")));

        params.push_back (std::make_unique<juce::AudioParameterChoice> (
            juce::ParameterID { clipMode, 1 },
            "Clipping Stage",
            juce::StringArray { "Tube", "Fault", "Magma" },
            1));

        params.push_back (std::make_unique<juce::AudioParameterChoice> (
            juce::ParameterID { alertTarget, 1 },
            "Alert Target",
            juce::StringArray { "Amp", "Filter", "Dual" },
            2));

        params.push_back (std::make_unique<juce::AudioParameterBool> (
            juce::ParameterID { seismicOn, 1 },
            "Seismic Mod",
            true));

        params.push_back (std::make_unique<juce::AudioParameterBool> (
            juce::ParameterID { bypass, 1 },
            "Bypass",
            false));

        return { params.begin(), params.end() };
    }
}
