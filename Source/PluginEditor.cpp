#include "PluginEditor.h"
#include "EmbeddedWebAssets.h"
#include <cstring>

namespace
{
    juce::WebBrowserComponent::Options buildWebViewOptions (
        EarthquakeOVAudioProcessor& processor,
        std::function<std::optional<juce::WebBrowserComponent::Resource> (const juce::String&)> resourceProvider)
    {
        auto options = juce::WebBrowserComponent::Options {}
                           .withNativeIntegrationEnabled()
                           .withResourceProvider (std::move (resourceProvider))
                           .withKeepPageLoadedWhenBrowserIsHidden()
                           .withNativeFunction (
                               "requestState",
                               [&processor] (const juce::Array<juce::var>&,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   complete (processor.buildFullPayloadJson());
                               })
                           .withNativeFunction (
                               "refreshPresets",
                               [&processor] (const juce::Array<juce::var>&,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   complete (processor.buildUserPresetsJson());
                               })
                           .withNativeFunction (
                               "beginGesture",
                               [&processor] (const juce::Array<juce::var>& args,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   if (! args.isEmpty())
                                       processor.beginParameterGesture (args[0].toString());
                                   complete ({});
                               })
                           .withNativeFunction (
                               "endGesture",
                               [&processor] (const juce::Array<juce::var>& args,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   if (! args.isEmpty())
                                       processor.endParameterGesture (args[0].toString());
                                   complete ({});
                               })
                           .withNativeFunction (
                               "setParameter",
                               [&processor] (const juce::Array<juce::var>& args,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   if (args.size() >= 2)
                                       processor.setParameterFromUI (args[0].toString(), static_cast<double> (args[1]));
                                   complete ({});
                               })
                           .withNativeFunction (
                               "loadPreset",
                               [&processor] (const juce::Array<juce::var>& args,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   const juce::String name = args.size() >= 1 ? args[0].toString() : juce::String {};
                                   const bool isUser       = args.size() >= 2 ? static_cast<bool> (args[1]) : false;
                                   complete (processor.loadPresetFromUI (name, isUser));
                               })
                           .withNativeFunction (
                               "saveUserPreset",
                               [&processor] (const juce::Array<juce::var>& args,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   const juce::String name = args.size() >= 1 ? args[0].toString() : juce::String {};
                                   complete (processor.saveUserPresetFromUI (name));
                               })
                           .withNativeFunction (
                               "deleteUserPreset",
                               [&processor] (const juce::Array<juce::var>& args,
                                             juce::WebBrowserComponent::NativeFunctionCompletion complete)
                               {
                                   const juce::String name = args.size() >= 1 ? args[0].toString() : juce::String {};
                                   complete (processor.deleteUserPresetFromUI (name));
                               });

       #if JUCE_WINDOWS
        const auto userDataDir = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory)
                                     .getChildFile ("ModularSoundTechnologies")
                                     .getChildFile ("EarthquakeOV")
                                     .getChildFile ("WebView2");
        userDataDir.createDirectory();

        options = options
                      .withBackend (juce::WebBrowserComponent::Options::Backend::webview2)
                      .withWinWebView2Options (
                          juce::WebBrowserComponent::Options::WinWebView2 {}
                              .withUserDataFolder (userDataDir)
                              .withBackgroundColour (juce::Colour (0xff060608)));
       #endif

        return options;
    }
} // namespace

EarthquakeOVAudioProcessorEditor::EarthquakeOVAudioProcessorEditor (EarthquakeOVAudioProcessor& p)
    : AudioProcessorEditor (&p),
      audioProcessor (p),
      webView (buildWebViewOptions (p, [this] (const juce::String& url) { return getResource (url); })),
      lastSyncedRevision (p.getStateRevision())
{
    for (const auto& id : EarthquakeParams::allParamIds)
        audioProcessor.getAPVTS().addParameterListener (id, this);

    addAndMakeVisible (webView);

    setResizable (true, true);
    setResizeLimits (760, 520, 1280, 860);
    setSize (940, 624);

    webView.goToURL (juce::WebBrowserComponent::getResourceProviderRoot());
    startTimerHz (30);
}

EarthquakeOVAudioProcessorEditor::~EarthquakeOVAudioProcessorEditor()
{
    stopTimer();
    for (const auto& id : EarthquakeParams::allParamIds)
        audioProcessor.getAPVTS().removeParameterListener (id, this);
}

void EarthquakeOVAudioProcessorEditor::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colour (0xff060608));
}

void EarthquakeOVAudioProcessorEditor::resized()
{
    webView.setBounds (getLocalBounds());
}

void EarthquakeOVAudioProcessorEditor::parameterChanged (const juce::String&, float)
{
    stateDirty.store (true, std::memory_order_release);
}

void EarthquakeOVAudioProcessorEditor::timerCallback()
{
    const auto rev = audioProcessor.getStateRevision();
    if (stateDirty.exchange (false, std::memory_order_acq_rel) || rev != lastSyncedRevision)
    {
        lastSyncedRevision = rev;
        webView.emitEventIfBrowserIsVisible ("stateSync", audioProcessor.buildStateJson());
    }

    const auto meters = audioProcessor.getMeterSnapshot();
    auto* meterObj = new juce::DynamicObject();
    meterObj->setProperty ("inputLevel",  static_cast<double> (meters.inputLevel));
    meterObj->setProperty ("outputLevel", static_cast<double> (meters.outputLevel));
    meterObj->setProperty ("saturation",  static_cast<double> (meters.saturation));
    meterObj->setProperty ("lfoValue",    static_cast<double> (meters.lfoValue));
    meterObj->setProperty ("hasAudio",    true);
    webView.emitEventIfBrowserIsVisible ("meterData", juce::var (meterObj));
}

juce::String EarthquakeOVAudioProcessorEditor::getMimeTypeForPath (const juce::String& path)
{
    const auto lower = path.toLowerCase();
    if (lower.endsWith (".html") || lower.endsWith (".htm")) return "text/html; charset=utf-8";
    if (lower.endsWith (".js")   || lower.endsWith (".mjs")) return "application/javascript; charset=utf-8";
    if (lower.endsWith (".css"))                             return "text/css; charset=utf-8";
    if (lower.endsWith (".svg"))                             return "image/svg+xml";
    if (lower.endsWith (".png"))                             return "image/png";
    if (lower.endsWith (".jpg")  || lower.endsWith (".jpeg")) return "image/jpeg";
    if (lower.endsWith (".webp"))                            return "image/webp";
    if (lower.endsWith (".json"))                            return "application/json; charset=utf-8";
    if (lower.endsWith (".woff2"))                           return "font/woff2";
    if (lower.endsWith (".woff"))                            return "font/woff";
    if (lower.endsWith (".ico"))                             return "image/x-icon";
    return "application/octet-stream";
}

juce::File EarthquakeOVAudioProcessorEditor::findDiskWebAssetDir()
{
    const auto exeFile = juce::File::getSpecialLocation (juce::File::currentExecutableFile);
    const auto exeDir  = exeFile.getParentDirectory();

    const juce::Array<juce::File> candidates {
        // macOS .app / .vst3 / .component bundle Resources/web
        exeDir.getParentDirectory().getChildFile ("Resources").getChildFile ("web"),
        // Windows / Linux sibling Resources/web inside VST3 or Standalone folder
        exeDir.getChildFile ("Resources").getChildFile ("web"),
        exeDir.getParentDirectory().getParentDirectory().getChildFile ("Resources").getChildFile ("web"),
        // Local dev build tree fallback
        exeDir.getChildFile ("web")
    };

    for (const auto& dir : candidates)
        if (dir.isDirectory() && dir.getChildFile ("index.html").existsAsFile())
            return dir;

    return {};
}

std::optional<juce::WebBrowserComponent::Resource>
EarthquakeOVAudioProcessorEditor::getResource (const juce::String& url)
{
    juce::String relPath = url;
    if (relPath.contains ("?"))
        relPath = relPath.upToFirstOccurrenceOf ("?", false, false);
    if (relPath.contains ("#"))
        relPath = relPath.upToFirstOccurrenceOf ("#", false, false);

    while (relPath.startsWithChar ('/'))
        relPath = relPath.substring (1);

    if (relPath.isEmpty())
        relPath = "index.html";

    // 1. Primary: Look up self-contained embedded asset compiled into the plugin binary
    if (const auto* asset = EarthquakeWebAssets::findAsset (relPath.toRawUTF8()))
    {
        std::vector<std::byte> bytes (asset->size);
        if (asset->size > 0)
            std::memcpy (bytes.data(), asset->data, asset->size);

        return juce::WebBrowserComponent::Resource {
            std::move (bytes),
            getMimeTypeForPath (relPath)
        };
    }

    // 2. Fallback: Serve from copied bundle Resources/web directory
    const auto webDir = findDiskWebAssetDir();
    if (webDir.isDirectory())
    {
        auto targetFile = webDir.getChildFile (relPath);
        if (! targetFile.existsAsFile())
            targetFile = webDir.getChildFile ("index.html");

        if (targetFile.existsAsFile() && targetFile.isAChildOf (webDir))
        {
            juce::MemoryBlock block;
            if (targetFile.loadFileAsData (block))
            {
                std::vector<std::byte> bytes (block.getSize());
                if (block.getSize() > 0)
                    std::memcpy (bytes.data(), block.getData(), block.getSize());

                return juce::WebBrowserComponent::Resource {
                    std::move (bytes),
                    getMimeTypeForPath (targetFile.getFileName())
                };
            }
        }
    }

    return std::nullopt;
}
