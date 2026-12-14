#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "PluginParameters.h"
#include "PresetManager.h"
#include "SeismicOverdriveDSP.h"
#include <atomic>

class EarthquakeOVAudioProcessor final : public juce::AudioProcessor
{
public:
    EarthquakeOVAudioProcessor();
    ~EarthquakeOVAudioProcessor() override = default;

    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;
    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;

    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 0.15; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    /** Session state: all APVTS parameters + preset name/flags + user preset list (JSON) in one XmlElement. */
    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    juce::AudioProcessorValueTreeState& getAPVTS() noexcept { return apvts; }
    SeismicOverdriveDSP::MeterSnapshot getMeterSnapshot() const noexcept { return dspEngine.getMeterSnapshot(); }

    /** Incremented whenever the host restores a session (setStateInformation). */
    uint32_t getStateRevision() const noexcept { return stateRevision.load (std::memory_order_acquire); }

    /** True while parameters are being written on behalf of the WebView (prevents echoing them back). */
    bool isApplyingUIState() const noexcept { return applyingUIState.load (std::memory_order_acquire) > 0; }

    // ---- WebView bridge -----------------------------------------------------------
    juce::var buildStateJson() const;           // parameter values + preset metadata
    juce::var buildFullPayloadJson();           // { state, userPresets }
    juce::var applyStateFromUI (const juce::var& state, bool asGesture); // syncState / setState
    juce::var savePresetsFromUI (const juce::var& presets);
    juce::var loadPresetsForUI();
    juce::var getPluginInfoJson() const;

    void beginParameterGesture (const juce::String& paramId);
    void endParameterGesture (const juce::String& paramId);

    static constexpr int kStateSchemaVersion = 3;

private:
    SeismicOverdriveDSP::Parameters readParameters() const noexcept;

    juce::AudioProcessorValueTreeState apvts;
    SeismicOverdriveDSP dspEngine;

    std::atomic<float>* driveParam       = nullptr;
    std::atomic<float>* toneParam        = nullptr;
    std::atomic<float>* rumbleParam      = nullptr;
    std::atomic<float>* levelParam       = nullptr;
    std::atomic<float>* rateParam        = nullptr;
    std::atomic<float>* depthParam       = nullptr;
    std::atomic<float>* contourParam     = nullptr;
    std::atomic<float>* mixParam         = nullptr;
    std::atomic<float>* clipModeParam    = nullptr;
    std::atomic<float>* alertTargetParam = nullptr;
    std::atomic<float>* seismicOnParam   = nullptr;
    std::atomic<float>* bypassParam      = nullptr;

    // Custom (non-parameter) state. Message/state threads only — never read in processBlock.
    mutable juce::CriticalSection customStateLock;
    juce::String activePresetName { "Fault Line Crunch" };
    bool activePresetIsUser   = false;
    bool activePresetModified = false;
    juce::String userPresetsJson { "[]" };

    std::atomic<uint32_t> stateRevision { 1 };
    std::atomic<int> applyingUIState { 0 };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (EarthquakeOVAudioProcessor)
};
