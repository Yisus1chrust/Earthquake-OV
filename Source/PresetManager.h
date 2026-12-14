#pragma once

#include <juce_core/juce_core.h>
#include <vector>

/**
 * User preset library for Earthquake OV.
 *
 * The WebView UI owns the user preset list and hands the complete list to the
 * plugin via the `savePresets` native function. The list is kept as a JSON
 * string in two places:
 *   1. inside the plugin state (getStateInformation) so a DAW project always
 *      carries the presets it was saved with, and
 *   2. in a shared library file so presets are visible across plugin instances
 *      and sessions:
 *        macOS   : ~/Library/Audio/Presets/Modular Sound Technologies/Earthquake OV/UserPresets.json
 *        Windows : %APPDATA%/Modular Sound Technologies/Earthquake OV/Presets/UserPresets.json
 *        Linux   : ~/.config/Modular Sound Technologies/Earthquake OV/Presets/UserPresets.json
 *
 * Factory presets live in the UI (src/types/plugin.ts) and are recalled through
 * the `setState` native function, so no factory data is duplicated here.
 */
namespace PresetLibrary
{
    inline constexpr int kMaxPresets = 512;
    inline constexpr int kMaxNameLength = 64;

    inline juce::File getPresetDirectory()
    {
       #if JUCE_MAC
        return juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory)
            .getChildFile ("Audio").getChildFile ("Presets")
            .getChildFile ("Modular Sound Technologies").getChildFile ("Earthquake OV");
       #else
        return juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory)
            .getChildFile ("Modular Sound Technologies").getChildFile ("Earthquake OV")
            .getChildFile ("Presets");
       #endif
    }

    inline juce::File getLibraryFile()
    {
        return getPresetDirectory().getChildFile ("UserPresets.json");
    }

    /** Validates an untrusted preset array: keeps objects with a non-empty name and
        a `values` object, de-duplicates names case-insensitively (last one wins). */
    inline juce::var sanitise (const juce::var& raw)
    {
        juce::Array<juce::var> out;
        if (! raw.isArray())
            return juce::var (out);

        juce::StringArray seen;
        const auto* arr = raw.getArray();
        for (int i = arr->size(); --i >= 0;)
        {
            const auto& item = arr->getReference (i);
            auto* obj = item.getDynamicObject();
            if (obj == nullptr)
                continue;

            auto name = obj->getProperty ("name").toString().trim().substring (0, kMaxNameLength);
            const auto values = obj->getProperty ("values");
            if (name.isEmpty() || values.getDynamicObject() == nullptr || seen.contains (name, true))
                continue;

            seen.add (name);
            auto* clean = new juce::DynamicObject();
            clean->setProperty ("name", name);
            clean->setProperty ("isUser", true);
            clean->setProperty ("values", values);
            out.insert (0, juce::var (clean));

            if (out.size() >= kMaxPresets)
                break;
        }
        return juce::var (out);
    }

    inline juce::String toJsonString (const juce::var& presets)
    {
        return juce::JSON::toString (sanitise (presets), true);
    }

    inline juce::var fromJsonString (const juce::String& json)
    {
        if (json.trim().isEmpty())
            return juce::var (juce::Array<juce::var>());
        return sanitise (juce::JSON::parse (json));
    }

    /** Reads the shared library file. Returns false if it does not exist or is invalid. */
    inline bool readLibrary (juce::var& outPresets)
    {
        const auto file = getLibraryFile();
        if (! file.existsAsFile())
            return false;

        const auto parsed = juce::JSON::parse (file.loadFileAsString());
        const auto list = parsed.getDynamicObject() != nullptr ? parsed.getProperty ("presets", {}) : parsed;
        if (! list.isArray())
            return false;

        outPresets = sanitise (list);
        return true;
    }

    /** Atomically writes the shared library file (temp file + rename). */
    inline juce::Result writeLibrary (const juce::var& presets)
    {
        const auto dir = getPresetDirectory();
        if (! dir.isDirectory() && ! dir.createDirectory().wasOk())
            return juce::Result::fail ("Could not create the user preset folder: " + dir.getFullPathName());

        auto* root = new juce::DynamicObject();
        root->setProperty ("schemaVersion", 2);
        root->setProperty ("plugin", "Earthquake OV");
        root->setProperty ("manufacturer", "Modular Sound Technologies");
        root->setProperty ("presets", sanitise (presets));

        const auto target = getLibraryFile();
        juce::TemporaryFile temp (target);
        if (! temp.getFile().replaceWithText (juce::JSON::toString (juce::var (root), false), false, false, "\n"))
            return juce::Result::fail ("Failed to write the user preset library.");
        if (! temp.overwriteTargetFileWithTemporary())
            return juce::Result::fail ("Failed to finalise the user preset library.");
        return juce::Result::ok();
    }
}
