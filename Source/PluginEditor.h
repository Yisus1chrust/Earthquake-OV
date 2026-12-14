#pragma once

#include <juce_gui_extra/juce_gui_extra.h>
#include "PluginProcessor.h"
#include <atomic>
#include <optional>

/**
 * Hosts the React/Vite UI (embedded as BinaryData, see CMakeLists.txt) inside a
 * juce::WebBrowserComponent and bridges it to the processor.
 *
 * Native functions (JS -> C++): getState, setState, syncState, savePresets,
 * loadPresets, getPluginInfo, beginGesture, endGesture.
 * Events (C++ -> JS, every 100 ms when visible): meterData, masterState
 * (host-side parameter changes), stateRestored (session restored by the host).
 */
class EarthquakeOVAudioProcessorEditor final : public juce::AudioProcessorEditor,
                                               private juce::AudioProcessorValueTreeState::Listener,
                                               private juce::Timer
{
public:
    static constexpr int kDefaultWidth  = 900;
    static constexpr int kDefaultHeight = 600;

    explicit EarthquakeOVAudioProcessorEditor (EarthquakeOVAudioProcessor& processor);
    ~EarthquakeOVAudioProcessorEditor() override;

    void paint (juce::Graphics& g) override;
    void resized() override;

private:
    void parameterChanged (const juce::String& parameterID, float newValue) override;
    void timerCallback() override;

    juce::WebBrowserComponent::Options createWebViewOptions();
    static std::optional<juce::WebBrowserComponent::Resource> getResource (const juce::String& url);

    EarthquakeOVAudioProcessor& audioProcessor;
    juce::WebBrowserComponent webView;

    std::atomic<bool> hostChangedParams { false };
    uint32_t lastSeenRevision = 0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (EarthquakeOVAudioProcessorEditor)
};
