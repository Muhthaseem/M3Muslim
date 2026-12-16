# Build M3 Muslim for Android

This project is an Expo app with a custom Android module for Azan alarms and home-screen widgets. The generated `android/` folder is gitignored. You must prebuild it locally. Expo Go is not a substitute for a real Android build: it cannot play scheduled Azan, restore alarms after reboot, or show the widgets.

Use PowerShell from the **repository root** unless a command says otherwise.

## Which command to use

| Goal | Command | Result |
| --- | --- | --- |
| UI, GPS, and Qibla in Expo Go | `npm.cmd start` | Fastest loop. No native Azan or widgets. |
| Install a debug app that talks to Metro | `npm.cmd run android` | Development client with Azan, alarms, and widgets. Needs Metro running. |
| Installable APK that runs without Metro | `.\gradlew.bat assembleRelease` inside `android/` | Standalone APK, debug-signed until a production keystore is configured. |
| JS bundle only | `npm.cmd run build` | Writes `dist/`. Does **not** create an APK. |

## Prerequisites

- **Node.js 24.3+** in the 24.x line, with npm (`node -v` should print `v24.x`).
- **JDK 17 or 21** on `PATH` (`java -version`). Temurin 21 works with this project.
- **Android Studio** with the Android SDK. Gradle for this app currently uses:
  - Android SDK Platform **37**
  - Build-Tools **37.0.0**
  - NDK **27.1.12297006**
  - CMake **3.22.1**
  - minSdk **24**, targetSdk **36**
- The five Azan MP3s in `assets/azan_proper/`. Prebuild copies them into `android/app/src/main/res/raw/` and fails if any file is missing.
- A device or emulator with USB debugging if you want to install from the command line.

Install missing SDK pieces from Android Studio → **SDK Manager** → SDK Platforms and SDK Tools.

## 1. Install JavaScript dependencies

```powershell
npm.cmd ci
npm.cmd run typecheck
```

Use `npm.cmd ci` so versions match `package-lock.json`.

## 2. Point Gradle at the Android SDK

Set these in **the same PowerShell window** you use for prebuild and Gradle. They are not persisted across new terminals.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Test-Path $env:ANDROID_HOME
```

`Test-Path` must print `True`. If Android Studio uses a different SDK path, set `ANDROID_HOME` to that path instead.

Optional: also create `android/local.properties` after prebuild with:

```text
sdk.dir=C:\\Users\\<you>\\AppData\\Local\\Android\\Sdk
```

## 3. Generate the native Android project

Run this when `android/` does not exist, after changing `app.json`, Expo plugins, the app icon, or `plugins/withPrayerAlarm.js`, or when native Gradle files look stale.

```powershell
npx.cmd expo prebuild --platform android
```

That command:

- Creates `android/` (package `com.m3muslim.app`)
- Autolinks `modules/prayer-alarm` (Kotlin alarms, playback service, two widgets)
- Copies Azan audio into `res/raw`
- Injects the Windows CMake path-length workaround (`CMAKE_OBJECT_PATH_MAX=240`)

Do **not** hand-edit files under `android/` and expect them to survive the next prebuild. Put lasting native changes in `modules/prayer-alarm` or `plugins/withPrayerAlarm.js`.

If the generated tree is corrupt, regenerate it:

```powershell
npx.cmd expo prebuild --platform android --clean
```

`--clean` deletes `android/` first. Local signing files you added there would be removed.

## 4. Run a development build (recommended while coding)

Connect a device or start an emulator, then:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
npm.cmd run android
```

`expo run:android` prebuilds if needed, compiles the native app, installs it, and starts Metro. Keep that Metro session open. Reload JS from the app after JavaScript changes. Rebuild and reinstall after Kotlin, Gradle, manifest, or plugin changes.

Quran and Dua lock-screen controls require the Android playback service in the installed app. If Expo reports a playback-service binding error, install a fresh development build with `npm.cmd run android` or install the latest release APK. Expo Go can play recitations while open.

On the phone, allow **notifications** and **Alarms & reminders** (exact alarms). Without exact alarms, Azan can be delayed. Add widgets from the launcher widget picker or from in-app widget controls.

## 5. Build a standalone release APK

This APK includes the JavaScript bundle and does not need Metro.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Set-Location android
.\gradlew.bat assembleRelease
```

Output:

```text
android\app\build\outputs\apk\release\app-release.apk
```

The generated Gradle file currently signs **release with the debug keystore**. That is fine for local installs. Before Play Store or public distribution, add a private upload keystore (never commit it) and point `signingConfigs.release` at it.

## 6. Build a debug APK (optional)

```powershell
Set-Location android
.\gradlew.bat assembleDebug
```

Output: `android\app\build\outputs\apk\debug\app-debug.apk`. Opening this APK still expects Metro unless you bundled separately. Prefer `assembleRelease` for sharing a file that just runs.

## 7. Install on a device

```powershell
adb devices
adb install -r "android\app\build\outputs\apk\release\app-release.apk"
```

If Android reports a signature mismatch, uninstall `com.m3muslim.app` first. Uninstalling clears local prayer settings and saved location.

## After the first install

1. Grant location when you set a prayer place or open Directions.
2. Grant notifications, then exact alarms if you enable Azan.
3. Confirm Azan audio plays from Settings preview, then from a scheduled prayer on a locked device.
4. Add **Prayer Day Curve** and **Prayer Countdown** from the launcher if they were not pinned.

## Troubleshooting

**`SDK location not found`**  
`ANDROID_HOME` is unset in this terminal, or the path is wrong. Repeat step 2.

**`Required Azan audio asset is missing` during prebuild**  
A file listed in `plugins/withPrayerAlarm.js` is not in `assets/azan_proper/`. Restore those MP3s; do not rename them.

**`compileDebugKotlin` / type mismatch in `modules/prayer-alarm`**  
The failure is in the Kotlin module, not in Expo itself. Fix and rebuild; `android/` is generated and will pick up the module sources on the next compile.

**Ninja / CMake path-too-long on Windows**  
The config plugin already sets `CMAKE_OBJECT_PATH_MAX=240`. If it still fails:

```powershell
npx.cmd expo prebuild --platform android
Remove-Item -LiteralPath "android\app\.cxx" -Recurse -Force -ErrorAction SilentlyContinue
Set-Location android
.\gradlew.bat assembleRelease
```

**Widgets or Azan missing**  
You are on Expo Go, or you installed an old APK from before prebuild linked `m3-muslim-prayer-alarm`. Install a fresh development or release build.

**Gradle deprecation warnings**  
Ignore them unless the log also has `FAILURE` / `What went wrong`. That block is the real error.

**iOS**  
Not in this guide. `npm.cmd run ios` needs macOS and Xcode. The prayer-alarm Expo module is Android-only today.
