cmake_minimum_required(VERSION 3.22)

project(EarthquakeOV VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(APPLE)
    set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS deployment version")
endif()

# ------------------------------------------------------------------------------
# 1. Fetch JUCE 8
# ------------------------------------------------------------------------------
include(FetchContent)

set(JUCE_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(JUCE_BUILD_EXTRAS OFF CACHE BOOL "" FORCE)

FetchContent_Declare(
    JUCE
    GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
    GIT_TAG        8.0.6
    GIT_SHALLOW    TRUE
)
FetchContent_MakeAvailable(JUCE)

# ------------------------------------------------------------------------------
# 2. Bundle React/Vite `dist/` into EmbeddedWebAssets.h / EmbeddedWebAssets.cpp
# ------------------------------------------------------------------------------
set(WEB_DIST_DIR "${CMAKE_CURRENT_SOURCE_DIR}/dist")
set(GENERATED_ASSETS_DIR "${CMAKE_CURRENT_BINARY_DIR}/generated")

find_program(NODE_EXECUTABLE NAMES node nodejs REQUIRED)

if(NOT EXISTS "${WEB_DIST_DIR}/index.html")
    message(FATAL_ERROR
        "React/Vite production build not found at '${WEB_DIST_DIR}/index.html'. "
        "Run 'npm ci && npm run build' before running CMake.")
endif()

execute_process(
    COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/scripts/embed-web-assets.mjs"
            "${WEB_DIST_DIR}" "${GENERATED_ASSETS_DIR}"
    RESULT_VARIABLE EMBED_RESULT
)
if(NOT EMBED_RESULT EQUAL 0)
    message(FATAL_ERROR "Failed to embed Vite web assets from ${WEB_DIST_DIR}")
endif()

# ------------------------------------------------------------------------------
# 3. Configure Plugin Formats per Platform
# ------------------------------------------------------------------------------
set(EARTHQUAKE_FORMATS Standalone VST3)
if(APPLE)
    list(APPEND EARTHQUAKE_FORMATS AU)
endif()

juce_add_plugin(EarthquakeOV
    COMPANY_NAME               "Modular Sound Technologies"
    COMPANY_COPYRIGHT          "Copyright (c) Modular Sound Technologies"
    COMPANY_WEBSITE            "https://modularsoundtechnologies.com"
    BUNDLE_ID                  "com.modularsoundtechnologies.earthquakeov"
    PLUGIN_MANUFACTURER_CODE   MstX
    PLUGIN_CODE                EqOv
    PRODUCT_NAME               "Earthquake OV"
    IS_SYNTH                   FALSE
    NEEDS_MIDI_INPUT           FALSE
    NEEDS_MIDI_OUTPUT          FALSE
    IS_MIDI_EFFECT             FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD    FALSE
    NEEDS_WEB_BROWSER          TRUE
    NEEDS_WEBVIEW2             TRUE
    FORMATS                    ${EARTHQUAKE_FORMATS}
    VST3_CATEGORIES            "Fx" "Distortion" "Modulation"
    AU_MAIN_TYPE               "kAudioUnitType_Effect"
)

target_sources(EarthquakeOV
    PRIVATE
        Source/PluginParameters.h
        Source/PresetManager.h
        Source/SeismicOverdriveDSP.h
        Source/PluginProcessor.h
        Source/PluginProcessor.cpp
        Source/PluginEditor.h
        Source/PluginEditor.cpp
        "${GENERATED_ASSETS_DIR}/EmbeddedWebAssets.h"
        "${GENERATED_ASSETS_DIR}/EmbeddedWebAssets.cpp"
)

target_include_directories(EarthquakeOV
    PRIVATE
        "${CMAKE_CURRENT_SOURCE_DIR}/Source"
        "${GENERATED_ASSETS_DIR}"
)

target_compile_definitions(EarthquakeOV
    PUBLIC
        JUCE_WEB_BROWSER=1
        JUCE_USE_CURL=0
        JUCE_VST3_CAN_REPLACE_VST2=0
        JUCE_DISPLAY_SPLASH_SCREEN=0
        JUCE_REPORT_JUCE_APP_USAGE=0
        $<$<PLATFORM_ID:Windows>:JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1>
)

target_link_libraries(EarthquakeOV
    PRIVATE
        juce::juce_audio_utils
        juce::juce_audio_processors
        juce::juce_dsp
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags
)

# ------------------------------------------------------------------------------
# 4. Copy React/Vite `dist/` into each binary's Resources/web directory as well
#    (dual-path guarantee: embedded binary lookup + bundle Resources fallback)
# ------------------------------------------------------------------------------
function(earthquake_copy_web_assets_to_target target_name rel_resources_dir)
    if(TARGET ${target_name})
        add_custom_command(TARGET ${target_name} POST_BUILD
            COMMAND ${CMAKE_COMMAND} -E make_directory
                "$<TARGET_FILE_DIR:${target_name}>/${rel_resources_dir}/web"
            COMMAND ${CMAKE_COMMAND} -E copy_directory
                "${WEB_DIST_DIR}"
                "$<TARGET_FILE_DIR:${target_name}>/${rel_resources_dir}/web"
            COMMENT "Copying Vite web UI assets into ${target_name} Resources/web"
        )
    endif()
endfunction()

if(APPLE)
    # macOS bundles place binary in Contents/MacOS and resources in Contents/Resources
    earthquake_copy_web_assets_to_target(EarthquakeOV_Standalone "../Resources")
    earthquake_copy_web_assets_to_target(EarthquakeOV_VST3       "../Resources")
    earthquake_copy_web_assets_to_target(EarthquakeOV_AU         "../Resources")
elseif(WIN32)
    # Windows Standalone places Resources beside .exe; VST3 bundle has Contents/Resources
    earthquake_copy_web_assets_to_target(EarthquakeOV_Standalone "Resources")
    earthquake_copy_web_assets_to_target(EarthquakeOV_VST3       "../Resources")
else()
    # Linux Standalone places Resources beside binary; VST3 bundle has Contents/Resources
    earthquake_copy_web_assets_to_target(EarthquakeOV_Standalone "Resources")
    earthquake_copy_web_assets_to_target(EarthquakeOV_VST3       "../Resources")
endif()
