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

    // CRITICAL: Persistent DAW state serialization across window closes/switches & sessions
    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    juce::AudioProcessorValueTreeState& getAPVTS() noexcept { return apvts; }
    SeismicOverdriveDSP::MeterSnapshot getMeterSnapshot() const noexcept { return dspEngine.getMeterSnapshot(); }
    uint32_t getStateRevision() const noexcept { return stateRevision.load (std::memory_order_acquire); }

    // JSON payloads for React WebView sync
    juce::var buildStateJson() const;
    juce::var buildUserPresetsJson() const;
    juce::var buildFullPayloadJson() const;

    // Parameter edits from React UI with host automation notification
    void setParameterFromUI (const juce::String& paramId, double rawValue);
    void beginParameterGesture (const juce::String& paramId);
    void endParameterGesture (const juce::String& paramId);

    // User & Factory Preset operations backed by persistent disk storage
    juce::var loadPresetFromUI (const juce::String& name, bool isUser);
    juce::var saveUserPresetFromUI (const juce::String& name);
    juce::var deleteUserPresetFromUI (const juce::String& name);

private:
    void applyPresetDataToAPVTS (const PresetManager::PresetData& preset);

    juce::AudioProcessorValueTreeState apvts;
    PresetManager presetManager;
    SeismicOverdriveDSP dspEngine;

    // Atomic raw parameter pointers for zero-overhead audio-thread reads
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

    // Active preset metadata (message/state thread only, never touched in processBlock)
    mutable juce::CriticalSection presetMetaLock;
    juce::String activePresetName { "Fault Line Crunch" };
    bool activePresetIsUser   = false;
    bool activePresetModified = false;

    std::atomic<uint32_t> stateRevision { 1 };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (EarthquakeOVAudioProcessor)
};
