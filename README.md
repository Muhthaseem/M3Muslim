# M3 Muslim

M3 Muslim is an Android-first mobile app for prayer times and Azan alerts, Quran reading, and Qibla direction, developed by **Muhthaseem**. The Expo and TypeScript starter has three tabs, foreground GPS, on-device prayer times, an in-app countdown, and a Qibla bearing with a live arrow when the device supplies a usable true-north heading.

The app starts with Muslim World League and Standard Asr, and lets users select other calculation methods, Hanafi Asr, and per-prayer minute adjustments. Prayer times use the saved location's IANA time zone, resolved from coordinates with an offline lookup. City search uses the device geocoder; once a location is saved, prayer calculations and reminders work offline. The Quran screen is a placeholder for the source-verified reader. Prayer reminders and Azan alerts are scheduled locally; the in-app countdown and home-screen widget do not require a persistent notification.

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

The app opens in dark mode by default. Use the theme toggle beside the app name to switch between Dark and Light; the selected appearance is saved on the device. Android provides two home-screen widgets: Prayer Day Curve shows the Hijri and Gregorian dates, next-prayer countdown, and a live sun curve with the current time, sunrise, and prayer markers; Prayer Countdown shows the next-prayer countdown, progress through the current prayer interval, and all five prayer times. Both widgets update locally while active and do not require a network connection. Android offers the prayer widget on first launch when the launcher supports pinning and requires the user to confirm; add either widget from the launcher's Widgets picker or the widget controls in app settings.

[Implementation plan](IMPLEMENTATION_PLAN.md)
