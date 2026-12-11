# M3 Muslim

M3 Muslim is an Android-first mobile app for prayer times and Azan alerts, Quran reading, and Qibla direction, developed by **Muhthaseem**. The Expo and TypeScript starter has three tabs, foreground GPS, on-device prayer times, an in-app countdown, and a Qibla bearing with a live arrow when the device supplies a usable true-north heading.

The app starts with Muslim World League and Standard Asr, and lets users select other calculation methods, Hanafi Asr, and per-prayer minute adjustments. Prayer times use the saved location's IANA time zone, resolved from coordinates with an offline lookup. City search uses the device geocoder. Once a location is saved, prayer calculations and reminders work offline. Prayer reminders and Azan alerts are scheduled locally.

The Quran tab includes all 114 surahs, a Juz index, bundled Arabic text and English transliteration, and selectable English, Tamil, and Sinhala translations. Alafasy recitation streams or plays from a user download. Word highlighting is shown where validated timing data is available. Learn includes the 28 Arabic letters and recorded letter names. My Progress stores bookmarks, reading and listening positions, and completed letters locally. See the [Quran content credits](src/quran/data/CREDITS.md).

## Run and build

Install Node.js 24.3 or later in the 24.x release line and npm. On Windows, use PowerShell.

**Expo Go** is only for UI, GPS, and Qibla. Scheduled Azan, exact alarms, reboot restore, and home-screen widgets need a native Android build.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd start
```

For a device build (dev client or standalone APK), follow the [Android build guide](BUILD_GUIDE.md). In short: set `ANDROID_HOME`, run `npx.cmd expo prebuild --platform android` when `android/` is missing, then `npm.cmd run android` for Metro-backed development or `android\gradlew.bat assembleRelease` for an APK. Local iOS builds require macOS and Xcode.

Each prayer has its own advance-reminder toggle and timing, separate from the Azan playback setting. Vibration patterns are laid out as four equal-width choices, and selecting a pattern plays a short device vibration preview.

The app opens in dark mode by default. Use the theme toggle beside the app name to switch between Dark and Light. Android provides two resizable home-screen widgets. Prayer Day Curve shows both calendar dates, the next prayer and time remaining, and a full-width timeline from local midnight to midnight with sunrise and prayer markers. Prayer Countdown shows the next prayer and its time, time remaining, a progress bar for the current prayer interval, and all five prayer times in 24-hour format. Both widgets update from the saved local schedule. Add either widget from the launcher's Widgets picker or from app settings.

[Implementation plan](IMPLEMENTATION_PLAN.md)
