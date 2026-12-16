# M3 Muslim

M3 Muslim is an Android-first mobile app for prayer times and Azan alerts, Qibla direction, Quran reading, and everyday Duas, developed by **Muhthaseem**. Built with Expo, React Native, and TypeScript, the app opens with an animated splash screen, defaults to dark mode (with a Dark/Light theme toggle), and uses a floating bottom navigation bar across its main tabs.

## Features

### Prayers & Azan Alarms
- **Offline Prayer Times**: On-device calculation using `adhan` and offline IANA time-zone lookup (`tz-lookup`), plus ACJU Sri Lanka district timetables.
- **Location**: Foreground GPS and city search via the device geocoder; once saved, calculations and schedules work offline.
- **Customizable Calculation**: Starts with Muslim World League and Standard Asr, with selectable calculation methods, Hanafi Asr, and per-prayer minute adjustments.
- **Reminders & Vibration**: Per-prayer advance-reminder toggles and timings separate from Azan playback, plus four vibration patterns with live device vibration preview.
- **Full-Screen Azan Alarm**: Appears even when the screen is off, showing the prayer name, time, animations, Quran/Hadith quotes about prayer, physical button support (Volume/Power) to stop the Azan, and automatic post-Azan Dua playback (Arabic text and audio).
- **Android Home-Screen Widgets**:
  - **Prayer Day Curve**: Displays both calendar dates, next prayer and time remaining, and a full-width timeline from local midnight to midnight with sunrise and prayer markers.
  - **Prayer Countdown**: Displays the next prayer and time, time remaining, a progress bar for the current interval, and all five prayer times in 24-hour format.

### Qibla Direction
- Live Qibla bearing and compass arrow when the device supplies a usable true-north heading.

### Recite (Quran, Duas, Learn, Progress)
- **Quran**: All 114 surahs, a Juz index, bundled Arabic text, English transliteration, and selectable **English**, **Tamil**, and **Sinhala** translations. Alafasy recitation streams or plays from user-downloaded offline audio, with word highlighting where timing data is available and ayah bookmarking.
- **Duas**: 248 unique everyday duas with Arabic text, transliteration, and **English**, **Tamil**, and **Sinhala** translations, topic filter dropdown, search, and audio playback. Duas can be marked as **Favourites** from either the list or detail view, pinning them to a **Favourites** section at the top with smooth reorder animations.
- **Learn**: 28 Arabic letters with recorded letter names and examples.
- **Progress**: Organized into **Quran Reading** (continue reading/listening), **Lessons** (letter completion & next lesson), **Bookmarks**, and **Favourite duas**, all persisted locally.
- **Continuous Background & Floating Audio**: Surah and Dua audio continues playing in the background and when locking the device, with a unified floating mini-player across screens that navigates back to the active Surah or Dua when tapped.

See the [Quran content credits](src/quran/data/CREDITS.md) and [ACJU credits](src/acju/CREDITS.md).

## Run and build

Install Node.js 24.3 or later in the 24.x release line and npm. On Windows, use PowerShell.

**Expo Go** is only for UI, GPS, and Qibla. Scheduled Azan, exact alarms, reboot restore, and home-screen widgets need a native Android build.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd start
```

For a device build (dev client or standalone APK), follow the [Android build guide](BUILD_GUIDE.md). In short: set `ANDROID_HOME`, run `npx.cmd expo prebuild --platform android` when `android/` is missing, then `npm.cmd run android` for Metro-backed development or `android\gradlew.bat assembleRelease` for an APK. Local iOS builds require macOS and Xcode.

[Implementation plan](IMPLEMENTATION_PLAN.md)
