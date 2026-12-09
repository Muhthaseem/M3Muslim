# Android APK Build Guide

This guide builds an installable Android APK on Windows using PowerShell and the local Android SDK.

## Prerequisites

- Node.js 24.3 or later in the 24.x release line, with npm.
- Android Studio with the Android SDK installed.
- The Android SDK components requested by this project: Android SDK Platform 37, Android SDK Build-Tools 37.0.0, NDK 27.1.12297006, and CMake 3.22.1. Install them from Android Studio's **SDK Manager** if Gradle reports that any are missing.
- A connected Android device with USB debugging enabled if you want to install the APK using `adb`.

## Prepare the project

Open PowerShell in the project root and install dependencies:

```powershell
Set-Location "D:\M3 Projects\M3Muslim"
npm.cmd ci
npm.cmd run typecheck
```

Generate the Android native project when it does not exist or after changing Expo configuration, native plugins, or app icons:

```powershell
npx.cmd expo prebuild --platform android
```

Prebuild regenerates the `android` directory. Project-specific native changes must be represented by app configuration or config plugins so they are retained.

## Configure the Android SDK

Set the SDK variables in the same PowerShell session used to build:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Test-Path $env:ANDROID_HOME
```

The final command should return `True`. If Android Studio shows a different SDK location, use that path instead. Environment variables set this way apply only to the current PowerShell session; set them again in a new window.

## Build a standalone release APK

From the project root:

```powershell
Set-Location "D:\M3 Projects\M3Muslim\android"
.\gradlew.bat assembleRelease
```

The release APK includes the JavaScript bundle and can run without a Metro development server. It is saved at:

```text
D:\M3 Projects\M3Muslim\android\app\build\outputs\apk\release\app-release.apk
```

The current release build uses the debug signing key for local testing. Before publishing or distributing an official release, configure a private production signing key and keep its credentials out of source control.

## Build a debug APK

For development testing, run:

```powershell
Set-Location "D:\M3 Projects\M3Muslim\android"
.\gradlew.bat assembleDebug
```

The debug APK is saved at:

```text
D:\M3 Projects\M3Muslim\android\app\build\outputs\apk\debug\app-debug.apk
```

Debug builds expect a Metro development server when opened. Use the release APK when you want the app to run independently.

> The `npm.cmd run build` script exports JavaScript assets; it does not create an APK.

## Install an APK

With the device connected and USB debugging enabled, install the release APK from PowerShell:

```powershell
adb install -r "D:\M3 Projects\M3Muslim\android\app\build\outputs\apk\release\app-release.apk"
```

Use the corresponding `debug\app-debug.apk` path to install the debug build. If Android reports a signing conflict, uninstall the existing app before installing the new APK; uninstalling removes the app's local data.

## Troubleshooting

### SDK location not found

Set `ANDROID_HOME` and `ANDROID_SDK_ROOT` in the same PowerShell window as Gradle, as shown above. Confirm the SDK path exists with `Test-Path $env:ANDROID_HOME`.

### Ninja fails creating a generated C++ directory

The Windows config plugin sets `CMAKE_OBJECT_PATH_MAX=240` to keep generated paths within Windows path limits. If Ninja still reports a directory-creation error after changing native configuration, regenerate the Android project, clear its generated CMake cache, and retry:

```powershell
Set-Location "D:\M3 Projects\M3Muslim"
npx.cmd expo prebuild --platform android
Set-Location "D:\M3 Projects\M3Muslim\android"
Remove-Item -LiteralPath ".\app\.cxx" -Recurse -Force -ErrorAction SilentlyContinue
.\gradlew.bat assembleRelease
```

Deprecation messages from Gradle or Android plugins are warnings; check the first `FAILURE` or `What went wrong` section for the actual cause.
