#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "PluginParameters.h"
#include <algorithm>
#include <cmath>
#include <vector>

/**
 * Persistent Cross-Platform User & Factory Preset Manager for Earthquake OV.
 *
 * Disk Storage Locations:
 *   macOS   : ~/Library/Audio/Presets/Modular Sound Technologies/Earthquake OV/
 *   Windows : %APPDATA%/Modular Sound Technologies/Earthquake OV/Presets/
 *   Linux   : ~/.config/Modular Sound Technologies/Earthquake OV/Presets/
 *
 * User presets are stored as clean JSON files (*.eqov.json) so presets saved in one
 * track or DAW project are immediately available across sessions and plugin instances.
 */
class PresetManager
{
public:
    struct PresetData
    {
        juce::String name;
        bool isUser = false;
        float drive       = 58.0f;
        float tone        = 54.0f;
        float rumble      = 42.0f;
        float level       = 0.0f;
        float rate        = 3.2f;
        float depth       = 48.0f;
        float contour     = 35.0f;
        float mix         = 85.0f;
        int   clipMode    = 1;
        int   alertTarget = 2;
        bool  seismicOn   = true;
        bool  bypass      = false;
    };

    static constexpr const char* kPresetExtension = ".eqov.json";
    static constexpr int kMaxPresetNameLength = 64;

    PresetManager()
    {
        ensurePresetDirectoryExists();
    }

    static juce::File getPresetDirectory()
    {
       #if JUCE_MAC
        return juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory)
            .getChildFile ("Audio")
            .getChildFile ("Presets")
            .getChildFile ("Modular Sound Technologies")
            .getChildFile ("Earthquake OV");
       #else
        return juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory)
            .getChildFile ("Modular Sound Technologies")
            .getChildFile ("Earthquake OV")
            .getChildFile ("Presets");
       #endif
    }

    static bool ensurePresetDirectoryExists()
    {
        const auto dir = getPresetDirectory();
        if (dir.isDirectory())
            return true;
        return dir.createDirectory().wasOk();
    }

    static const std::vector<PresetData>& getFactoryPresets()
    {
        static const std::vector<PresetData> kFactory {
            { "Fault Line Crunch",   false, 58.0f, 54.0f, 42.0f,  0.0f, 3.20f, 48.0f, 35.0f,  85.0f, 1, 2, true,  false },
            { "Tectonic Tube Swell", false, 40.0f, 62.0f, 55.0f,  1.5f, 0.85f, 60.0f, 14.0f,  78.0f, 0, 1, true,  false },
            { "Seismic Alert Pulse", false, 74.0f, 68.0f, 48.0f, -1.0f, 6.40f, 76.0f, 88.0f,  92.0f, 1, 0, true,  false },
            { "Magma Sub-Rumble",    false, 88.0f, 38.0f, 82.0f, -2.0f, 1.90f, 54.0f, 52.0f,  90.0f, 2, 2, true,  false },
            { "Richter 7.8 Tremor",  false, 94.0f, 58.0f, 70.0f, -2.5f, 9.80f, 84.0f, 74.0f, 100.0f, 2, 2, true,  false },
            { "Pure Volcanic Drive", false, 66.0f, 60.0f, 50.0f,  0.5f, 2.00f,  0.0f, 20.0f, 100.0f, 0, 1, false, false }
        };
        return kFactory;
    }

    static bool isFactoryPresetName (const juce::String& name)
    {
        const auto trimmed = name.trim();
        for (const auto& fp : getFactoryPresets())
            if (fp.name.equalsIgnoreCase (trimmed))
                return true;
        return false;
    }

    static juce::String sanitizePresetName (const juce::String& rawName)
    {
        auto cleaned = rawName.trim()
                           .replaceCharacter ('\r', ' ')
                           .replaceCharacter ('\n', ' ')
                           .replaceCharacter ('\t', ' ');

        while (cleaned.contains ("  "))
            cleaned = cleaned.replace ("  ", " ");

        if (cleaned.length() > kMaxPresetNameLength)
            cleaned = cleaned.substring (0, kMaxPresetNameLength).trim();

        return cleaned;
    }

    static juce::File getFileForPresetName (const juce::String& presetName)
    {
        auto legal = juce::File::createLegalFileName (presetName.trim())
                         .removeCharacters ("/\\:");
        while (legal.startsWithChar ('.'))
            legal = legal.substring (1);

        if (legal.isEmpty())
            legal = "Preset";

        return getPresetDirectory().getChildFile (legal + kPresetExtension);
    }

    static juce::var presetToValuesJson (const PresetData& p)
    {
        auto* obj = new juce::DynamicObject();
        obj->setProperty (EarthquakeParams::drive,       static_cast<double> (p.drive));
        obj->setProperty (EarthquakeParams::tone,        static_cast<double> (p.tone));
        obj->setProperty (EarthquakeParams::rumble,      static_cast<double> (p.rumble));
        obj->setProperty (EarthquakeParams::level,       static_cast<double> (p.level));
        obj->setProperty (EarthquakeParams::rate,        static_cast<double> (p.rate));
        obj->setProperty (EarthquakeParams::depth,       static_cast<double> (p.depth));
        obj->setProperty (EarthquakeParams::contour,     static_cast<double> (p.contour));
        obj->setProperty (EarthquakeParams::mix,         static_cast<double> (p.mix));
        obj->setProperty (EarthquakeParams::clipMode,    p.clipMode);
        obj->setProperty (EarthquakeParams::alertTarget, p.alertTarget);
        obj->setProperty (EarthquakeParams::seismicOn,   p.seismicOn);
        obj->setProperty (EarthquakeParams::bypass,      p.bypass);
        return juce::var (obj);
    }

    static PresetData extractFromAPVTS (const juce::AudioProcessorValueTreeState& apvts,
                                        const juce::String& name,
                                        bool isUser)
    {
        PresetData p;
        p.name        = name;
        p.isUser      = isUser;
        p.drive       = apvts.getRawParameterValue (EarthquakeParams::drive)->load (std::memory_order_relaxed);
        p.tone        = apvts.getRawParameterValue (EarthquakeParams::tone)->load (std::memory_order_relaxed);
        p.rumble      = apvts.getRawParameterValue (EarthquakeParams::rumble)->load (std::memory_order_relaxed);
        p.level       = apvts.getRawParameterValue (EarthquakeParams::level)->load (std::memory_order_relaxed);
        p.rate        = apvts.getRawParameterValue (EarthquakeParams::rate)->load (std::memory_order_relaxed);
        p.depth       = apvts.getRawParameterValue (EarthquakeParams::depth)->load (std::memory_order_relaxed);
        p.contour     = apvts.getRawParameterValue (EarthquakeParams::contour)->load (std::memory_order_relaxed);
        p.mix         = apvts.getRawParameterValue (EarthquakeParams::mix)->load (std::memory_order_relaxed);
        p.clipMode    = static_cast<int> (std::lround (apvts.getRawParameterValue (EarthquakeParams::clipMode)->load (std::memory_order_relaxed)));
        p.alertTarget = static_cast<int> (std::lround (apvts.getRawParameterValue (EarthquakeParams::alertTarget)->load (std::memory_order_relaxed)));
        p.seismicOn   = apvts.getRawParameterValue (EarthquakeParams::seismicOn)->load (std::memory_order_relaxed) >= 0.5f;
        p.bypass      = apvts.getRawParameterValue (EarthquakeParams::bypass)->load (std::memory_order_relaxed) >= 0.5f;
        return p;
    }

    static bool parsePresetFile (const juce::File& file, PresetData& outPreset)
    {
        if (! file.existsAsFile())
            return false;

        const auto parsed = juce::JSON::parse (file);
        if (! parsed.isObject())
            return false;

        auto* root = parsed.getDynamicObject();
        if (root == nullptr)
            return false;

        const auto paramsVar = root->hasProperty ("params") ? root->getProperty ("params") : parsed;
        auto* paramsObj = paramsVar.getDynamicObject();
        if (paramsObj == nullptr)
            return false;

        auto getFloat = [paramsObj] (const char* key, float fallback, float minV, float maxV) -> float
        {
            if (! paramsObj->hasProperty (key))
                return fallback;
            const auto v = static_cast<float> (static_cast<double> (paramsObj->getProperty (key)));
            return std::isfinite (v) ? juce::jlimit (minV, maxV, v) : fallback;
        };

        auto getInt = [paramsObj] (const char* key, int fallback, int minV, int maxV) -> int
        {
            if (! paramsObj->hasProperty (key))
                return fallback;
            return juce::jlimit (minV, maxV, static_cast<int> (paramsObj->getProperty (key)));
        };

        auto getBool = [paramsObj] (const char* key, bool fallback) -> bool
        {
            if (! paramsObj->hasProperty (key))
                return fallback;
            const auto prop = paramsObj->getProperty (key);
            return prop.isBool() ? static_cast<bool> (prop) : (static_cast<double> (prop) >= 0.5);
        };

        juce::String displayName = root->hasProperty ("name")
                                       ? root->getProperty ("name").toString().trim()
                                       : file.getFileName().upToLastOccurrenceOf (kPresetExtension, false, true);

        if (displayName.isEmpty())
            displayName = file.getFileNameWithoutExtension();

        outPreset.name        = displayName;
        outPreset.isUser      = true;
        outPreset.drive       = getFloat (EarthquakeParams::drive,   58.0f,   0.0f, 100.0f);
        outPreset.tone        = getFloat (EarthquakeParams::tone,    54.0f,   0.0f, 100.0f);
        outPreset.rumble      = getFloat (EarthquakeParams::rumble,  42.0f,   0.0f, 100.0f);
        outPreset.level       = getFloat (EarthquakeParams::level,    0.0f, -24.0f,  12.0f);
        outPreset.rate        = getFloat (EarthquakeParams::rate,     3.2f,  0.15f,  14.0f);
        outPreset.depth       = getFloat (EarthquakeParams::depth,   48.0f,   0.0f, 100.0f);
        outPreset.contour     = getFloat (EarthquakeParams::contour, 35.0f,   0.0f, 100.0f);
        outPreset.mix         = getFloat (EarthquakeParams::mix,     85.0f,   0.0f, 100.0f);
        outPreset.clipMode    = getInt   (EarthquakeParams::clipMode,    1, 0, 2);
        outPreset.alertTarget = getInt   (EarthquakeParams::alertTarget, 2, 0, 2);
        outPreset.seismicOn   = getBool  (EarthquakeParams::seismicOn, true);
        outPreset.bypass      = getBool  (EarthquakeParams::bypass,    false);
        return true;
    }

    /**
     * Scans the OS-standard preset folder on disk for all saved user presets.
     * Always reads fresh from disk so cross-instance saves are immediately visible.
     */
    std::vector<PresetData> scanUserPresets() const
    {
        std::vector<PresetData> results;
        const auto dir = getPresetDirectory();
        if (! dir.isDirectory())
            return results;

        const auto files = dir.findChildFiles (juce::File::findFiles, false, juce::String ("*") + kPresetExtension);
        for (const auto& f : files)
        {
            PresetData preset;
            if (parsePresetFile (f, preset))
                results.push_back (std::move (preset));
        }

        std::sort (results.begin(), results.end(), [] (const PresetData& a, const PresetData& b)
        {
            return a.name.compareIgnoreCase (b.name) < 0;
        });

        return results;
    }

    juce::var buildUserPresetsJson() const
    {
        juce::Array<juce::var> arr;
        for (const auto& p : scanUserPresets())
        {
            auto* item = new juce::DynamicObject();
            item->setProperty ("name", p.name);
            item->setProperty ("isUser", true);
            item->setProperty ("values", presetToValuesJson (p));
            arr.add (juce::var (item));
        }
        return juce::var (arr);
    }

    /**
     * Saves the current APVTS state to disk under the specified custom preset name.
     * Overwrites cleanly if an existing user preset matches case-insensitively.
     */
    juce::Result saveUserPreset (const juce::String& rawName,
                                 const juce::AudioProcessorValueTreeState& apvts,
                                 juce::String& outSavedName) const
    {
        const auto cleanName = sanitizePresetName (rawName);
        if (cleanName.isEmpty())
            return juce::Result::fail ("Please enter a preset name.");

        if (isFactoryPresetName (cleanName))
            return juce::Result::fail ("Factory presets are protected. Choose a different custom name.");

        if (! ensurePresetDirectoryExists())
            return juce::Result::fail ("Could not create user preset directory on disk.");

        // Remove any prior file whose stored display name matches case-insensitively
        // (handles case-only renames on case-sensitive Linux filesystems cleanly)
        const auto existingFile = findUserPresetFileByName (cleanName);
        const auto targetFile   = getFileForPresetName (cleanName);
        if (existingFile.existsAsFile() && existingFile != targetFile)
            existingFile.deleteFile();

        const auto data = extractFromAPVTS (apvts, cleanName, true);

        auto* root = new juce::DynamicObject();
        root->setProperty ("schemaVersion", 1);
        root->setProperty ("plugin", "Earthquake OV");
        root->setProperty ("manufacturer", "Modular Sound Technologies");
        root->setProperty ("name", cleanName);
        root->setProperty ("params", presetToValuesJson (data));

        const auto jsonText = juce::JSON::toString (juce::var (root), false);

        // Atomic write via temporary file so DAW crash never leaves a half-written preset
        juce::TemporaryFile tempFile (targetFile);
        if (! tempFile.getFile().replaceWithText (jsonText, false, false, "\n"))
            return juce::Result::fail ("Failed to write preset file to disk.");

        if (! tempFile.overwriteTargetFileWithTemporary())
            return juce::Result::fail ("Failed to finalize preset file on disk.");

        outSavedName = cleanName;
        return juce::Result::ok();
    }

    /**
     * Finds a preset by name and category (Factory or User from disk).
     */
    bool findPreset (const juce::String& name, bool isUser, PresetData& outPreset) const
    {
        const auto target = name.trim();
        if (! isUser)
        {
            for (const auto& fp : getFactoryPresets())
            {
                if (fp.name.equalsIgnoreCase (target))
                {
                    outPreset = fp;
                    return true;
                }
            }
            return false;
        }

        const auto file = findUserPresetFileByName (target);
        if (file.existsAsFile())
            return parsePresetFile (file, outPreset);

        return false;
    }

    /**
     * Permanently deletes a saved user preset file from disk.
     * Factory presets are strictly protected and cannot be deleted.
     */
    juce::Result deleteUserPreset (const juce::String& name) const
    {
        const auto cleanName = sanitizePresetName (name);
        if (cleanName.isEmpty())
            return juce::Result::fail ("Invalid preset name.");

        if (isFactoryPresetName (cleanName))
            return juce::Result::fail ("Factory presets cannot be deleted.");

        const auto file = findUserPresetFileByName (cleanName);
        if (! file.existsAsFile())
            return juce::Result::fail ("User preset not found on disk.");

        if (! file.deleteFile())
            return juce::Result::fail ("Could not delete preset file from disk.");

        return juce::Result::ok();
    }

private:
    juce::File findUserPresetFileByName (const juce::String& targetName) const
    {
        const auto dir = getPresetDirectory();
        if (! dir.isDirectory())
            return {};

        // Fast path: direct filename match
        const auto direct = getFileForPresetName (targetName);
        if (direct.existsAsFile())
        {
            PresetData parsed;
            if (parsePresetFile (direct, parsed) && parsed.name.equalsIgnoreCase (targetName))
                return direct;
        }

        // Full scan match by JSON "name" field (handles punctuation / case differences)
        const auto files = dir.findChildFiles (juce::File::findFiles, false, juce::String ("*") + kPresetExtension);
        for (const auto& f : files)
        {
            PresetData parsed;
            if (parsePresetFile (f, parsed) && parsed.name.equalsIgnoreCase (targetName))
                return f;
        }

        return {};
    }
};
