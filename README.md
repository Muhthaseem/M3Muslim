# M3 Muslim

M3 Muslim is an Android-first mobile app for prayer times and Azan alerts, Quran reading, and Qibla direction. The Expo and TypeScript starter has three tabs, foreground GPS, on-device prayer times, an in-app countdown, and a Qibla bearing with a live arrow when the device supplies a usable true-north heading.

The app uses Muslim World League, Standard Asr, and the device time zone. GPS is selected again after an app restart. The Quran screen is a placeholder for the source-verified reader. Prayer reminders and Azan alerts are scheduled locally; the home-screen widget shows upcoming prayer information without a persistent notification.

## Run locally

Install Node.js 24.3 or later in the 24.x release line and npm. On Windows, run these commands in PowerShell.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd start
```

Open the project with an SDK-compatible Expo Go client for UI work, GPS, and heading checks. Expo Go can show local prayer reminders, but scheduled background Azan playback and custom vibration require an Android development build. Install Android Studio, configure the Android SDK, then run `npm.cmd run android`; allow notifications and exact alarms in Android settings for scheduled alerts. The development build packages the Azan recordings from `assets/azan_proper` as native audio resources. Local iOS builds require macOS and Xcode.

Each prayer has its own advance-reminder toggle and timing, separate from the Azan playback setting. Vibration patterns are laid out as four equal-width choices, and selecting a pattern plays a short device vibration preview.

The app opens in dark mode by default. Use the theme toggle beside the app name to switch between Dark and Light; the selected appearance is saved on the device. The Android home-screen Pray Watch widget follows the dark style in the supplied reference and adapts to compact, wide, and expanded chart sizes. Android offers it on first launch when the launcher supports pinning and requires the user to confirm; otherwise, add it from the launcher's Widgets picker.

[Implementation plan](IMPLEMENTATION_PLAN.md)
