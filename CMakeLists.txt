cmake_minimum_required(VERSION 3.22)

project(EarthquakeOV VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(APPLE)
    set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS deployment version")
endif()

option(EARTHQUAKE_BUILD_WEBUI "Run 'npm run build' as part of the CMake build when the web UI sources change" ON)
option(EARTHQUAKE_BUILD_TESTS "Build the DSP unit test console app (EarthquakeOV_Tests)" OFF)

# ------------------------------------------------------------------------------
# 1. JUCE 8 (FetchContent). Offline builds: -DFETCHCONTENT_SOURCE_DIR_JUCE=/path/to/JUCE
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
# 2. Web UI: single self-contained dist/index.html (vite-plugin-singlefile),
#    embedded into the binary with juce_add_binary_data. No files are copied next
#    to the plugin, so every format is fully self-contained.
# ------------------------------------------------------------------------------
set(WEB_UI_HTML "${CMAKE_CURRENT_SOURCE_DIR}/dist/index.html")

if(EARTHQUAKE_BUILD_WEBUI)
    find_program(NPM_EXECUTABLE NAMES npm.cmd npm)
endif()

if(EARTHQUAKE_BUILD_WEBUI AND NPM_EXECUTABLE)
    if(NOT EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/node_modules")
        message(STATUS "Earthquake OV: installing web UI dependencies (npm ci)")
        execute_process(
            COMMAND "${NPM_EXECUTABLE}" ci --no-audit --no-fund
            WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
            RESULT_VARIABLE NPM_CI_RESULT)
        if(NOT NPM_CI_RESULT EQUAL 0)
            message(FATAL_ERROR "'npm ci' failed. Install Node.js 24+ or configure with -DEARTHQUAKE_BUILD_WEBUI=OFF and a prebuilt dist/index.html.")
        endif()
    endif()

    file(GLOB_RECURSE WEB_UI_SOURCES CONFIGURE_DEPENDS
        "${CMAKE_CURRENT_SOURCE_DIR}/src/*")
    list(APPEND WEB_UI_SOURCES
        "${CMAKE_CURRENT_SOURCE_DIR}/index.html"
        "${CMAKE_CURRENT_SOURCE_DIR}/package.json"
        "${CMAKE_CURRENT_SOURCE_DIR}/vite.config.ts"
        "${CMAKE_CURRENT_SOURCE_DIR}/tsconfig.json")

    add_custom_command(
        OUTPUT  "${WEB_UI_HTML}"
        COMMAND "${NPM_EXECUTABLE}" run build
        WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
        DEPENDS ${WEB_UI_SOURCES}
        COMMENT "Building the Earthquake OV web UI (vite -> dist/index.html)"
        VERBATIM)
elseif(NOT EXISTS "${WEB_UI_HTML}")
    message(FATAL_ERROR
        "Web UI bundle not found at '${WEB_UI_HTML}'. Run 'npm ci && npm run build' first "
        "or enable EARTHQUAKE_BUILD_WEBUI with npm available on PATH.")
endif()

juce_add_binary_data(EarthquakeOV_WebUI
    HEADER_NAME EarthquakeWebUI.h
    NAMESPACE   EarthquakeWebUI
    SOURCES     "${WEB_UI_HTML}")

set_target_properties(EarthquakeOV_WebUI PROPERTIES POSITION_INDEPENDENT_CODE ON)

# ------------------------------------------------------------------------------
# 3. Plugin target
# ------------------------------------------------------------------------------
set(EARTHQUAKE_FORMATS VST3 Standalone)
if(APPLE)
    list(APPEND EARTHQUAKE_FORMATS AU)
endif()

juce_add_plugin(EarthquakeOV
    COMPANY_NAME                "Modular Sound Technologies"
    COMPANY_COPYRIGHT           "Copyright (c) Modular Sound Technologies"
    COMPANY_WEBSITE             "https://modularsoundtechnologies.com"
    BUNDLE_ID                   "com.modularsoundtechnologies.earthquakeov"
    PLUGIN_MANUFACTURER_CODE    MstX
    PLUGIN_CODE                 EqOv
    PRODUCT_NAME                "Earthquake OV"
    IS_SYNTH                    FALSE
    NEEDS_MIDI_INPUT            FALSE
    NEEDS_MIDI_OUTPUT           FALSE
    IS_MIDI_EFFECT              FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD     FALSE
    NEEDS_WEB_BROWSER           TRUE
    NEEDS_WEBVIEW2              TRUE
    FORMATS                     ${EARTHQUAKE_FORMATS}
    VST3_CATEGORIES             "Fx" "Distortion" "Modulation"
    AU_MAIN_TYPE                "kAudioUnitType_Effect"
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
)

target_include_directories(EarthquakeOV PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/Source")

target_compile_definitions(EarthquakeOV
    PUBLIC
        # Project flags (JUCE itself does not read these; they document the build intent
        # and are available to the code): this target is a plug-in and the Standalone
        # wrapper is not expected to show a custom options page.
        JUCE_IS_PLUGIN=1
        JUCE_WANTS_OPTIONS_PAGE=0
        JUCE_WEB_BROWSER=1
        JUCE_USE_CURL=0
        JUCE_VST3_CAN_REPLACE_VST2=0
        JUCE_DISPLAY_SPLASH_SCREEN=0
        JUCE_REPORT_JUCE_APP_USAGE=0
        $<$<PLATFORM_ID:Windows>:JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1>
)

target_link_libraries(EarthquakeOV
    PRIVATE
        EarthquakeOV_WebUI
        juce::juce_audio_processors
        juce::juce_audio_plugin_client
        juce::juce_audio_utils
        juce::juce_gui_extra
        juce::juce_dsp
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags
)

# ------------------------------------------------------------------------------
# 4. Unit tests (DSP gain staging, bypass transparency, smoothing)
# ------------------------------------------------------------------------------
if(EARTHQUAKE_BUILD_TESTS)
    enable_testing()

    juce_add_console_app(EarthquakeOV_Tests PRODUCT_NAME "EarthquakeOV Tests")
    target_sources(EarthquakeOV_Tests PRIVATE Tests/DSPTests.cpp)
    target_include_directories(EarthquakeOV_Tests PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/Source")
    target_compile_definitions(EarthquakeOV_Tests PRIVATE
        JUCE_USE_CURL=0 JUCE_WEB_BROWSER=0 JUCE_UNIT_TESTS=1)
    target_link_libraries(EarthquakeOV_Tests
        PRIVATE
            juce::juce_audio_basics
            juce::juce_dsp
        PUBLIC
            juce::juce_recommended_config_flags
            juce::juce_recommended_warning_flags)

    add_test(NAME EarthquakeOV_DSPTests COMMAND EarthquakeOV_Tests)
endif()
