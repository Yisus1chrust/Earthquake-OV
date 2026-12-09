#pragma once

#include <juce_gui_extra/juce_gui_extra.h>
#include "PluginProcessor.h"
#include <atomic>

class EarthquakeOVAudioProcessorEditor final : public juce::AudioProcessorEditor,
                                               private juce::AudioProcessorValueTreeState::Listener,
                                               private juce::Timer
{
public:
    explicit EarthquakeOVAudioProcessorEditor (EarthquakeOVAudioProcessor& processor);
    ~EarthquakeOVAudioProcessorEditor() override;

    void paint (juce::Graphics& g) override;
    void resized() override;

private:
    void parameterChanged (const juce::String& parameterID, float newValue) override;
    void timerCallback() override;

    std::optional<juce::WebBrowserComponent::Resource> getResource (const juce::String& url);
    static juce::String getMimeTypeForPath (const juce::String& path);
    static juce::File findDiskWebAssetDir();

    EarthquakeOVAudioProcessor& audioProcessor;
    juce::WebBrowserComponent webView;

    std::atomic<bool> stateDirty { false };
    uint32_t lastSyncedRevision = 0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (EarthquakeOVAudioProcessorEditor)
};
