#include "PluginProcessor.h"
#include "PluginEditor.h"

namespace
{
    constexpr const char* kUserPresetsTag = "UserPresets";

    // Legacy (schema 2) ValueTree properties that are now stored as XML attributes.
    const juce::StringArray kLegacyProperties { "activePresetName", "activePresetIsUser",
                                                "activePresetModified", "schemaVersion", "presetIndex" };

    /** RAII counter so nested UI applications are handled correctly. */
    struct ScopedCounter
    {
        explicit ScopedCounter (std::atomic<int>& c) : counter (c) { counter.fetch_add (1, std::memory_order_acq_rel); }
        ~ScopedCounter() { counter.fetch_sub (1, std::memory_order_acq_rel); }
        std::atomic<int>& counter;
    };
}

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

    // Seed the session preset list from the shared library so new instances see existing presets.
    juce::var library;
    if (PresetLibrary::readLibrary (library))
        userPresetsJson = PresetLibrary::toJsonString (library);
}

//==============================================================================
SeismicOverdriveDSP::Parameters EarthquakeOVAudioProcessor::readParameters() const noexcept
{
    SeismicOverdriveDSP::Parameters p;
    p.drive       = driveParam->load (std::memory_order_relaxed);
    p.tone        = toneParam->load (std::memory_order_relaxed);
    p.rumble      = rumbleParam->load (std::memory_order_relaxed);
    p.levelDb     = levelParam->load (std::memory_order_relaxed);
    p.rateHz      = rateParam->load (std::memory_order_relaxed);
    p.depth       = depthParam->load (std::memory_order_relaxed);
    p.contour     = contourParam->load (std::memory_order_relaxed);
    p.mix         = mixParam->load (std::memory_order_relaxed);
    p.clipMode    = static_cast<int> (std::lround (clipModeParam->load (std::memory_order_relaxed)));
    p.alertTarget = static_cast<int> (std::lround (alertTargetParam->load (std::memory_order_relaxed)));
    p.seismicOn   = seismicOnParam->load (std::memory_order_relaxed) >= 0.5f;
    p.bypass      = bypassParam->load (std::memory_order_relaxed) >= 0.5f;
    return p;
}

void EarthquakeOVAudioProcessor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    juce::dsp::ProcessSpec spec;
    spec.sampleRate = sampleRate;
    spec.maximumBlockSize = static_cast<juce::uint32> (juce::jmax (1, samplesPerBlock));
    spec.numChannels = static_cast<juce::uint32> (juce::jmax (1, getTotalNumOutputChannels()));

    dspEngine.prepare (spec);
    dspEngine.snapToParameters (readParameters());
    setLatencySamples (dspEngine.getLatencySamples());
}

void EarthquakeOVAudioProcessor::releaseResources()
{
    dspEngine.reset();
}

bool EarthquakeOVAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto mainOut = layouts.getMainOutputChannelSet();
    if (mainOut != juce::AudioChannelSet::mono() && mainOut != juce::AudioChannelSet::stereo())
        return false;
    return mainOut == layouts.getMainInputChannelSet();
}

void EarthquakeOVAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi)
{
    juce::ignoreUnused (midi);
    juce::ScopedNoDenormals noDenormals;

    for (auto i = getTotalNumInputChannels(); i < getTotalNumOutputChannels(); ++i)
        buffer.clear (i, 0, buffer.getNumSamples());

    dspEngine.process (buffer, readParameters());
}

juce::AudioProcessorEditor* EarthquakeOVAudioProcessor::createEditor()
{
    return new EarthquakeOVAudioProcessorEditor (*this);
}

//==============================================================================
void EarthquakeOVAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    auto xml = apvts.copyState().createXml();
    if (xml == nullptr)
        return;

    for (const auto& legacy : kLegacyProperties)
        xml->removeAttribute (legacy);

    xml->setAttribute ("schemaVersion", kStateSchemaVersion);
    {
        const juce::ScopedLock sl (customStateLock);
        xml->setAttribute ("presetName", activePresetName);
        xml->setAttribute ("presetIsUser", activePresetIsUser);
        xml->setAttribute ("presetModified", activePresetModified);

        auto* presetsXml = xml->createNewChildElement (kUserPresetsTag);
        presetsXml->addTextElement (userPresetsJson);
    }

    copyXmlToBinary (*xml, destData);
}

void EarthquakeOVAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    if (data == nullptr || sizeInBytes <= 0)
        return;

    // 1. Parse and validate everything first; nothing is touched if the blob is invalid.
    auto xml = getXmlFromBinary (data, sizeInBytes);
    if (xml == nullptr || ! xml->hasTagName (apvts.state.getType()))
        return;

    juce::String presetName;
    bool presetIsUser = false, presetModified = false;

    if (xml->hasAttribute ("presetName"))                   // schema 3
    {
        presetName     = xml->getStringAttribute ("presetName");
        presetIsUser   = xml->getBoolAttribute ("presetIsUser");
        presetModified = xml->getBoolAttribute ("presetModified");
    }
    else if (xml->hasAttribute ("activePresetName"))        // schema 2
    {
        presetName     = xml->getStringAttribute ("activePresetName");
        presetIsUser   = xml->getBoolAttribute ("activePresetIsUser");
        presetModified = xml->getBoolAttribute ("activePresetModified");
    }
    else
    {
        presetModified = true;                              // schema 1: factory index no longer mapped
    }

    juce::String presetsJson;
    bool hasPresets = false;
    if (auto* presetsXml = xml->getChildByName (kUserPresetsTag))
    {
        presetsJson = PresetLibrary::toJsonString (PresetLibrary::fromJsonString (presetsXml->getAllSubText()));
        hasPresets = true;
    }
    xml->deleteAllChildElementsWithTagName (kUserPresetsTag);

    for (const auto& legacy : kLegacyProperties)
        xml->removeAttribute (legacy);
    xml->removeAttribute ("presetName");
    xml->removeAttribute ("presetIsUser");
    xml->removeAttribute ("presetModified");

    auto tree = juce::ValueTree::fromXml (*xml);
    if (! tree.isValid())
        return;

    // 2. Commit in one step.
    {
        const juce::ScopedLock sl (customStateLock);
        activePresetName     = presetName.isNotEmpty() ? presetName : juce::String ("Fault Line Crunch");
        activePresetIsUser   = presetIsUser;
        activePresetModified = presetModified;
        if (hasPresets)
            userPresetsJson = presetsJson;
    }
    apvts.replaceState (tree);
    stateRevision.fetch_add (1, std::memory_order_release);
}

//==============================================================================
juce::var EarthquakeOVAudioProcessor::buildStateJson() const
{
    const auto p = readParameters();
    auto* obj = new juce::DynamicObject();
    obj->setProperty (EarthquakeParams::drive,       static_cast<double> (p.drive));
    obj->setProperty (EarthquakeParams::tone,        static_cast<double> (p.tone));
    obj->setProperty (EarthquakeParams::rumble,      static_cast<double> (p.rumble));
    obj->setProperty (EarthquakeParams::level,       static_cast<double> (p.levelDb));
    obj->setProperty (EarthquakeParams::rate,        static_cast<double> (p.rateHz));
    obj->setProperty (EarthquakeParams::depth,       static_cast<double> (p.depth));
    obj->setProperty (EarthquakeParams::contour,     static_cast<double> (p.contour));
    obj->setProperty (EarthquakeParams::mix,         static_cast<double> (p.mix));
    obj->setProperty (EarthquakeParams::clipMode,    p.clipMode);
    obj->setProperty (EarthquakeParams::alertTarget, p.alertTarget);
    obj->setProperty (EarthquakeParams::seismicOn,   p.seismicOn);
    obj->setProperty (EarthquakeParams::bypass,      p.bypass);

    const juce::ScopedLock sl (customStateLock);
    obj->setProperty ("activePresetName",     activePresetName);
    obj->setProperty ("activePresetIsUser",   activePresetIsUser);
    obj->setProperty ("activePresetModified", activePresetModified);
    return juce::var (obj);
}

juce::var EarthquakeOVAudioProcessor::buildFullPayloadJson()
{
    auto* payload = new juce::DynamicObject();
    payload->setProperty ("state", buildStateJson());
    payload->setProperty ("userPresets", loadPresetsForUI());
    return juce::var (payload);
}

juce::var EarthquakeOVAudioProcessor::applyStateFromUI (const juce::var& state, bool asGesture)
{
    auto* obj = state.getDynamicObject();
    if (obj == nullptr)
        return buildStateJson();

    const ScopedCounter applying (applyingUIState);

    for (const auto& id : EarthquakeParams::allParamIds)
    {
        if (! obj->hasProperty (id))
            continue;

        auto* param = apvts.getParameter (id);
        const auto& value = obj->getProperty (id);
        if (param == nullptr || ! (value.isDouble() || value.isInt() || value.isInt64() || value.isBool()))
            continue;

        const auto raw = static_cast<float> (static_cast<double> (value));
        if (! std::isfinite (raw))
            continue;

        const float norm = juce::jlimit (0.0f, 1.0f, param->convertTo0to1 (raw));
        if (std::abs (norm - param->getValue()) < 1.0e-6f)
            continue;

        if (asGesture) param->beginChangeGesture();
        param->setValueNotifyingHost (norm);
        if (asGesture) param->endChangeGesture();
    }

    if (obj->hasProperty ("activePresetName"))
    {
        const auto name = obj->getProperty ("activePresetName").toString().trim();
        const juce::ScopedLock sl (customStateLock);
        if (name.isNotEmpty())
            activePresetName = name.substring (0, PresetLibrary::kMaxNameLength);
        activePresetIsUser   = static_cast<bool> (obj->getProperty ("activePresetIsUser"));
        activePresetModified = static_cast<bool> (obj->getProperty ("activePresetModified"));
    }

    return buildStateJson();
}

juce::var EarthquakeOVAudioProcessor::savePresetsFromUI (const juce::var& presets)
{
    auto* result = new juce::DynamicObject();

    if (! presets.isArray())
    {
        result->setProperty ("ok", false);
        result->setProperty ("error", "Expected an array of presets.");
        return juce::var (result);
    }

    const auto clean = PresetLibrary::sanitise (presets);
    {
        const juce::ScopedLock sl (customStateLock);
        userPresetsJson = PresetLibrary::toJsonString (clean);
    }

    // The session copy is authoritative; a failed library write is reported but not fatal.
    const auto writeResult = PresetLibrary::writeLibrary (clean);
    result->setProperty ("ok", true);
    result->setProperty ("userPresets", clean);
    if (writeResult.failed())
        result->setProperty ("warning", writeResult.getErrorMessage());
    return juce::var (result);
}

juce::var EarthquakeOVAudioProcessor::loadPresetsForUI()
{
    juce::var session;
    {
        const juce::ScopedLock sl (customStateLock);
        session = PresetLibrary::fromJsonString (userPresetsJson);
    }

    juce::var library;
    if (! PresetLibrary::readLibrary (library))
        return session;

    // Union of library + session; the shared library wins on name clashes, session-only
    // presets (e.g. a project opened on another machine) are kept.
    juce::Array<juce::var> merged;
    juce::StringArray names;
    for (const auto& p : *library.getArray())
    {
        merged.add (p);
        names.add (p.getProperty ("name", {}).toString());
    }
    for (const auto& p : *session.getArray())
        if (! names.contains (p.getProperty ("name", {}).toString(), true))
            merged.add (p);

    const auto result = PresetLibrary::sanitise (juce::var (merged));
    {
        const juce::ScopedLock sl (customStateLock);
        userPresetsJson = PresetLibrary::toJsonString (result);
    }
    return result;
}

juce::var EarthquakeOVAudioProcessor::getPluginInfoJson() const
{
    auto* info = new juce::DynamicObject();
    info->setProperty ("name", JucePlugin_Name);
    info->setProperty ("company", JucePlugin_Manufacturer);
    info->setProperty ("version", JucePlugin_VersionString);
    info->setProperty ("wrapperType", juce::String (getWrapperTypeDescription (wrapperType)));
    info->setProperty ("sampleRate", getSampleRate());
    info->setProperty ("latencySamples", getLatencySamples());
    return juce::var (info);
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

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new EarthquakeOVAudioProcessor();
}
