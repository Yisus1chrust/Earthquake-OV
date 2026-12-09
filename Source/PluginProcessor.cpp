#include "PluginProcessor.h"
#include "PluginEditor.h"

EarthquakeOVAudioProcessor::EarthquakeOVAudioProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput  ("Input",  juce::AudioChannelSet::stereo(), true)
                          .withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "EarthquakeOVState", EarthquakeParams::createParameterLayout())
{
    driveParam       = apvts.getRawParameterValue (EarthquakeParams::drive);
    toneParam        = apvts.getRawParameterValue (EarthquakeParams::tone);
    rumbleParam      = apvts.getRawParameterValue (EarthquakeParams::rumble);
    levelParam       = apvts.getRawParameterValue (EarthquakeParams::level);
    rateParam        = apvts.getRawParameterValue (EarthquakeParams::rate);
    depthParam       = apvts.getRawParameterValue (EarthquakeParams::depth);
    contourParam     = apvts.getRawParameterValue (EarthquakeParams::contour);
    mixParam         = apvts.getRawParameterValue (EarthquakeParams::mix);
    clipModeParam    = apvts.getRawParameterValue (EarthquakeParams::clipMode);
    alertTargetParam = apvts.getRawParameterValue (EarthquakeParams::alertTarget);
    seismicOnParam   = apvts.getRawParameterValue (EarthquakeParams::seismicOn);
    bypassParam      = apvts.getRawParameterValue (EarthquakeParams::bypass);
}

void EarthquakeOVAudioProcessor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    juce::dsp::ProcessSpec spec;
    spec.sampleRate = sampleRate;
    spec.maximumBlockSize = static_cast<juce::uint32> (juce::jmax (1, samplesPerBlock));
    spec.numChannels = static_cast<juce::uint32> (juce::jmax (1, getTotalNumOutputChannels()));

    dspEngine.prepare (spec);
    setLatencySamples (dspEngine.getLatencySamples());
}

void EarthquakeOVAudioProcessor::releaseResources()
{
    dspEngine.reset();
}

bool EarthquakeOVAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto mainOut = layouts.getMainOutputChannelSet();
    const auto mainIn  = layouts.getMainInputChannelSet();

    if (mainOut != juce::AudioChannelSet::mono()
        && mainOut != juce::AudioChannelSet::stereo())
        return false;

    return mainOut == mainIn;
}

void EarthquakeOVAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer,
                                               juce::MidiBuffer& midiMessages)
{
    juce::ignoreUnused (midiMessages);
    juce::ScopedNoDenormals noDenormals;

    const auto totalNumInputChannels  = getTotalNumInputChannels();
    const auto totalNumOutputChannels = getTotalNumOutputChannels();

    for (auto i = totalNumInputChannels; i < totalNumOutputChannels; ++i)
        buffer.clear (i, 0, buffer.getNumSamples());

    SeismicOverdriveDSP::Parameters params;
    params.drive       = driveParam->load (std::memory_order_relaxed);
    params.tone        = toneParam->load (std::memory_order_relaxed);
    params.rumble      = rumbleParam->load (std::memory_order_relaxed);
    params.levelDb     = levelParam->load (std::memory_order_relaxed);
    params.rateHz      = rateParam->load (std::memory_order_relaxed);
    params.depth       = depthParam->load (std::memory_order_relaxed);
    params.contour     = contourParam->load (std::memory_order_relaxed);
    params.mix         = mixParam->load (std::memory_order_relaxed);
    params.clipMode    = static_cast<int> (std::lround (clipModeParam->load (std::memory_order_relaxed)));
    params.alertTarget = static_cast<int> (std::lround (alertTargetParam->load (std::memory_order_relaxed)));
    params.seismicOn   = seismicOnParam->load (std::memory_order_relaxed) >= 0.5f;
    params.bypass      = bypassParam->load (std::memory_order_relaxed) >= 0.5f;

    dspEngine.process (buffer, params);
}

juce::AudioProcessorEditor* EarthquakeOVAudioProcessor::createEditor()
{
    return new EarthquakeOVAudioProcessorEditor (*this);
}

void EarthquakeOVAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    auto stateCopy = apvts.copyState();
    {
        const juce::ScopedLock sl (presetMetaLock);
        stateCopy.setProperty ("activePresetName",     activePresetName,     nullptr);
        stateCopy.setProperty ("activePresetIsUser",   activePresetIsUser,   nullptr);
        stateCopy.setProperty ("activePresetModified", activePresetModified, nullptr);
    }
    stateCopy.setProperty ("schemaVersion", 2, nullptr);

    if (auto xml = stateCopy.createXml())
        copyXmlToBinary (*xml, destData);
}

void EarthquakeOVAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    if (data == nullptr || sizeInBytes <= 0)
        return;

    if (auto xmlState = getXmlFromBinary (data, sizeInBytes))
    {
        if (xmlState->hasTagName (apvts.state.getType()))
        {
            auto tree = juce::ValueTree::fromXml (*xmlState);
            {
                const juce::ScopedLock sl (presetMetaLock);
                if (tree.hasProperty ("activePresetName"))
                {
                    activePresetName     = tree.getProperty ("activePresetName").toString();
                    activePresetIsUser   = static_cast<bool> (tree.getProperty ("activePresetIsUser", false));
                    activePresetModified = static_cast<bool> (tree.getProperty ("activePresetModified", false));
                }
                else if (tree.hasProperty ("presetIndex"))
                {
                    // Backward compatibility with schemaVersion 1 saved DAW sessions
                    const int legacyIdx = static_cast<int> (tree.getProperty ("presetIndex"));
                    const auto& factory = PresetManager::getFactoryPresets();
                    if (legacyIdx >= 0 && legacyIdx < static_cast<int> (factory.size()))
                    {
                        activePresetName     = factory[static_cast<size_t> (legacyIdx)].name;
                        activePresetIsUser   = false;
                        activePresetModified = false;
                    }
                    else
                    {
                        activePresetName     = factory.front().name;
                        activePresetIsUser   = false;
                        activePresetModified = true;
                    }
                }
            }

            apvts.replaceState (tree);
            stateRevision.fetch_add (1, std::memory_order_release);
        }
    }
}

juce::var EarthquakeOVAudioProcessor::buildStateJson() const
{
    auto* obj = new juce::DynamicObject();
    obj->setProperty (EarthquakeParams::drive,       static_cast<double> (driveParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::tone,        static_cast<double> (toneParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::rumble,      static_cast<double> (rumbleParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::level,       static_cast<double> (levelParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::rate,        static_cast<double> (rateParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::depth,       static_cast<double> (depthParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::contour,     static_cast<double> (contourParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::mix,         static_cast<double> (mixParam->load (std::memory_order_relaxed)));
    obj->setProperty (EarthquakeParams::clipMode,    static_cast<int> (std::lround (clipModeParam->load (std::memory_order_relaxed))));
    obj->setProperty (EarthquakeParams::alertTarget, static_cast<int> (std::lround (alertTargetParam->load (std::memory_order_relaxed))));
    obj->setProperty (EarthquakeParams::seismicOn,   seismicOnParam->load (std::memory_order_relaxed) >= 0.5f);
    obj->setProperty (EarthquakeParams::bypass,      bypassParam->load (std::memory_order_relaxed) >= 0.5f);

    {
        const juce::ScopedLock sl (presetMetaLock);
        obj->setProperty ("activePresetName",     activePresetName);
        obj->setProperty ("activePresetIsUser",   activePresetIsUser);
        obj->setProperty ("activePresetModified", activePresetModified);
    }

    return juce::var (obj);
}

juce::var EarthquakeOVAudioProcessor::buildUserPresetsJson() const
{
    return presetManager.buildUserPresetsJson();
}

juce::var EarthquakeOVAudioProcessor::buildFullPayloadJson() const
{
    auto* payload = new juce::DynamicObject();
    payload->setProperty ("state", buildStateJson());
    payload->setProperty ("userPresets", buildUserPresetsJson());
    return juce::var (payload);
}

void EarthquakeOVAudioProcessor::beginParameterGesture (const juce::String& paramId)
{
    if (auto* param = apvts.getParameter (paramId))
        param->beginChangeGesture();
}

void EarthquakeOVAudioProcessor::endParameterGesture (const juce::String& paramId)
{
    if (auto* param = apvts.getParameter (paramId))
        param->endChangeGesture();
}

void EarthquakeOVAudioProcessor::setParameterFromUI (const juce::String& paramId, double rawValue)
{
    if (auto* param = apvts.getParameter (paramId))
    {
        const float norm = param->convertTo0to1 (static_cast<float> (rawValue));
        param->setValueNotifyingHost (juce::jlimit (0.0f, 1.0f, norm));

        if (paramId != EarthquakeParams::bypass)
        {
            const juce::ScopedLock sl (presetMetaLock);
            activePresetModified = true;
        }
    }
}

void EarthquakeOVAudioProcessor::applyPresetDataToAPVTS (const PresetManager::PresetData& p)
{
    auto setParam = [this] (const char* id, float rawVal)
    {
        if (auto* param = apvts.getParameter (id))
        {
            param->beginChangeGesture();
            param->setValueNotifyingHost (juce::jlimit (0.0f, 1.0f, param->convertTo0to1 (rawVal)));
            param->endChangeGesture();
        }
    };

    setParam (EarthquakeParams::drive,       p.drive);
    setParam (EarthquakeParams::tone,        p.tone);
    setParam (EarthquakeParams::rumble,      p.rumble);
    setParam (EarthquakeParams::level,       p.level);
    setParam (EarthquakeParams::rate,        p.rate);
    setParam (EarthquakeParams::depth,       p.depth);
    setParam (EarthquakeParams::contour,     p.contour);
    setParam (EarthquakeParams::mix,         p.mix);
    setParam (EarthquakeParams::clipMode,    static_cast<float> (p.clipMode));
    setParam (EarthquakeParams::alertTarget, static_cast<float> (p.alertTarget));
    setParam (EarthquakeParams::seismicOn,   p.seismicOn ? 1.0f : 0.0f);
    setParam (EarthquakeParams::bypass,      p.bypass ? 1.0f : 0.0f);
}

juce::var EarthquakeOVAudioProcessor::loadPresetFromUI (const juce::String& name, bool isUser)
{
    auto* result = new juce::DynamicObject();
    PresetManager::PresetData preset;

    if (presetManager.findPreset (name, isUser, preset))
    {
        applyPresetDataToAPVTS (preset);
        {
            const juce::ScopedLock sl (presetMetaLock);
            activePresetName     = preset.name;
            activePresetIsUser   = preset.isUser;
            activePresetModified = false;
        }
        stateRevision.fetch_add (1, std::memory_order_release);
        result->setProperty ("ok", true);
    }
    else
    {
        result->setProperty ("ok", false);
        result->setProperty ("error", "Preset could not be loaded from disk.");
    }

    result->setProperty ("state", buildStateJson());
    result->setProperty ("userPresets", buildUserPresetsJson());
    return juce::var (result);
}

juce::var EarthquakeOVAudioProcessor::saveUserPresetFromUI (const juce::String& name)
{
    auto* result = new juce::DynamicObject();
    juce::String savedName;
    const auto saveRes = presetManager.saveUserPreset (name, apvts, savedName);

    if (saveRes.wasOk())
    {
        {
            const juce::ScopedLock sl (presetMetaLock);
            activePresetName     = savedName;
            activePresetIsUser   = true;
            activePresetModified = false;
        }
        stateRevision.fetch_add (1, std::memory_order_release);
        result->setProperty ("ok", true);
        result->setProperty ("savedName", savedName);
    }
    else
    {
        result->setProperty ("ok", false);
        result->setProperty ("error", saveRes.getErrorMessage());
    }

    result->setProperty ("state", buildStateJson());
    result->setProperty ("userPresets", buildUserPresetsJson());
    return juce::var (result);
}

juce::var EarthquakeOVAudioProcessor::deleteUserPresetFromUI (const juce::String& name)
{
    auto* result = new juce::DynamicObject();
    const auto delRes = presetManager.deleteUserPreset (name);

    if (delRes.wasOk())
    {
        {
            const juce::ScopedLock sl (presetMetaLock);
            if (activePresetIsUser && activePresetName.equalsIgnoreCase (name.trim()))
            {
                activePresetIsUser   = false;
                activePresetModified = true;
            }
        }
        stateRevision.fetch_add (1, std::memory_order_release);
        result->setProperty ("ok", true);
    }
    else
    {
        result->setProperty ("ok", false);
        result->setProperty ("error", delRes.getErrorMessage());
    }

    result->setProperty ("state", buildStateJson());
    result->setProperty ("userPresets", buildUserPresetsJson());
    return juce::var (result);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new EarthquakeOVAudioProcessor();
}
