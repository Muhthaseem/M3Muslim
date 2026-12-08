# M3 Muslim implementation plan

## Release scope

Ship Android first with three main tabs and a Settings entry. Prayers shows today's five prayer starts, sunrise, the next prayer's time, and a live countdown. Android's ongoing notification shows the same next prayer and updates at each transition. Quran lists all 114 surahs and pairs each Arabic ayah with its selected translation. Directions uses the current device location and heading to point toward the Kaaba and shows the true-north bearing. Follow with iOS using local notifications and an optional Live Activity.

The app works offline after location setup and after the selected Quran translation is installed. It requires no account or server for calculations, reading, or local reminders. English is the initial interface and translation language assumption. Keep the data model ready for additional approved editions, including Tamil and Sinhala if desired.

## 1. Location and onboarding

1. Offer current location and manual city search. Request foreground location when the user chooses GPS or opens Directions and explicitly enables location there. Allow manual selection when GPS is denied, disabled, or slow. Show the saved place and whether it came from GPS or manual selection.
2. Resolve the location's IANA time zone from an offline lookup or a city record. Verify the city name, coordinates, and zone before calculating. Store them locally with the source, accuracy, and last successful update. Allow editing, refreshing, and clearing the location.
3. On launch and foreground return, refresh GPS for automatic mode when permission is already granted. Keep a manual prayer location fixed. Directions uses physical device location independently when available. Show the saved-location bearing with its location label if the physical location is unavailable.
4. Detect meaningful location, time-zone, and clock changes and rebuild the schedule. Explain the active place to travelers. Keep the last known valid settings for offline use and show when a location is stale. Use foreground location only for the initial release.

**Acceptance** — Setup works through GPS and manual selection. Denied permissions and offline use have a visible path forward. Choosing a city whose time zone differs from the device displays that city's times and schedules alerts at the corresponding instants.

## 2. Prayer schedule and settings

1. Calculate prayer starts locally with Adhan JS for the chosen location's calendar date and the selected calculation profile. Offer recognized calculation methods, Standard and Hanafi Asr, high-latitude handling, and per-prayer minute adjustments. Identify any geographically recommended defaults in Settings. Start with Muslim World League and Standard Asr until local timetable comparisons establish better regional defaults.
2. Test the chosen calculation profile against published local timetables, starting with Colombo and expanding to DST and high-latitude locations. Document intentional differences and allow local offsets. Label prayer start times and explain in Settings that mosque congregation times follow separate local timetables.
3. Represent each event with a stable identifier, local date, prayer key, absolute timestamp, and zone. Show sunrise as a reference. Determine the next prayer from future valid entries, including tomorrow's Fajr after Isha. If Azan is disabled for a prayer, keep its prayer start visible and label the next enabled Azan separately where relevant.
4. Derive countdowns from timestamps and the current clock. Refresh after resume and at local midnight. Handle invalid solar calculations with the chosen high-latitude fallback and surface any unavailable times before handing events to the scheduler.

**Acceptance** — All five prayers display in order for the selected location. Sunrise never triggers Azan. The next-prayer countdown rolls over after Isha, remains consistent across midnight, and uses the correct absolute time on DST changes.

[Adhan JS calculation settings](https://github.com/batoulapps/adhan-js/blob/develop/METHODS.md)

## 3. Android Azan and ongoing countdown

1. Add an Expo native module in Kotlin and a config plugin for Android permissions, receivers, and service configuration. Create separate channels for the silent countdown and prayer alerts. Request notification permission in context, then offer exact-alarm settings when the user enables alerts. Default the countdown on after location setup and notification permission. Provide a toggle and a clear indicator when Android blocks it.
2. Expose per-prayer controls for full Azan, a short alert, or off. Bundle recordings only after verifying redistribution terms and attribution, with a separate Fajr recording if available. Provide audio preview, visible playback controls, and a Stop action. Schedule exact alarms through AlarmManager when authorized. Explain approximate delivery when only inexact scheduling is available.
3. Build a rolling schedule with stable Android alarm identifiers. Persist the desired schedule and reconcile it whenever preferences, location, permissions, clock, or time zone change. Restore after reboot and app update. Recheck each event against current settings before firing to prevent stale or duplicate playback. Refresh the schedule independently of opening the UI and verify the renewal mechanism on real devices.
4. Start authorized full Azan playback through the native media playback foreground service from eligible exact alarms. Respect audio focus, device sound settings, and Do Not Disturb. Verify whether and when the platform permits background playback, then implement short-notification delivery for unsupported paths. Avoid double audio by coordinating notification sound with the playback path.
5. Publish one ongoing notification with a system chronometer, next-prayer name, local time, and zone when useful. Replace it at the prayer boundary even when prayer audio is off. Open the Prayers tab on tap. The OS controls notification visibility and can allow the user to dismiss it. Respect user dismissal and the app toggle.

**Acceptance** — On supported Android phones with permission granted, exactly one enabled alert fires per prayer under screen lock and ordinary idle. Stop works, disabled prayers stay silent, and the countdown advances. Verify notification denial, exact-alarm denial and revocation, reboot, app updates, power-saving modes, and force-stop behavior. Document recovery after force-stop and any device-specific delivery limits.

[Android exact alarms](https://developer.android.com/develop/background-work/services/alarms), [Android notification chronometer](https://developer.android.com/reference/android/app/Notification.Builder.html)

## 4. Quran library and reader

1. Select a verified Arabic edition, such as Tanzil Uthmani, and confirm its use and attribution terms. Select an English translation whose rights explicitly allow the intended offline distribution. Record the edition, translator, provenance, version, license, and checksum. Apply the same approval process to later translations.
2. Build an importer that validates canonical keys `surah:ayah`, 114 surahs, expected per-surah verse counts for the edition, order, duplicate keys, and translation coverage. Preserve Arabic text verbatim and follow the source edition's Basmala and verse-numbering conventions. Keep Arabic and translations in separately versioned packages.
3. Bundle the validated Arabic edition and initial approved translation as indexed offline data. List all surahs in canonical order with Arabic name, transliterated name, and number. Search names and chapter numbers. Open a virtualized ayah list with right-to-left Arabic, legible line heights, adjustable text size, and translation edition attribution. Save the last read verse and bookmarks locally.
4. Verify the reader against the source around surah boundaries, including Al-Fatihah, At-Tawbah, and An-Naml. Include an accessible empty state for a missing or failed translation download. Validate replacement packs before switching the active edition.

**Acceptance** — All 114 surahs open offline and every ayah displays the matching translation for the chosen edition. Long surahs scroll smoothly, bookmarks survive restart, and the source and translation credits are accessible from the reader.

[Tanzil Arabic text license](https://tanzil.net/docs/Text_License)

## 5. Directions and Qibla compass

1. Compute the initial great-circle bearing to the Kaaba from the physical location. Display degrees from true north alongside the rotating arrow. Use true heading when supported and track sensor accuracy. Convert magnetic heading only when reliable declination is available.
2. Measure signed angular difference from the device heading, smooth across the 0°/360° boundary, and update the arrow as the user turns. Start heading updates while Directions is active and release them when it loses focus or the app is backgrounded.
3. Prompt users to hold the device flat and move away from magnetic interference when accuracy drops. Show a numerical bearing and a calibration hint when the heading is missing or unreliable. Handle near-Kaaba locations where small GPS errors can materially change the bearing.

**Acceptance** — Cross-check reference bearings for Colombo, London, New York, and a location across the date line. Compare the arrow against a known direction outdoors, verify wraparound and calibration, and check the bearing-only fallback on devices without usable heading sensors.

## 6. iOS delivery

1. Add local notifications with a rolling scheduling window sized for platform limits. Replenish on launch and foreground return, verify practical renewal behavior on devices, and expose a clear delivery status. Use a licensed alert clip shorter than 30 seconds. Offer full playback from inside the app.
2. Prototype a Live Activity for the next-prayer countdown on supported devices. Check authorization, expiry, and transition behavior. Keep the in-app countdown available on every supported iPhone. Evaluate the need for remote Live Activity updates separately if users need automatic renewal beyond what local execution permits.

**Acceptance** — Authorized local alerts sound under the tested device settings, disabled alerts remain silent, and the countdown displays for the supported Live Activity window.

[Apple notification sounds](https://developer.apple.com/documentation/usernotifications/unnotificationsound), [Apple Live Activities](https://developer.apple.com/design/human-interface-guidelines/live-activities)

## 7. Verification and release

| Milestone | Work | Exit criterion |
| --- | --- | --- |
| Starter | Expo project, three tabs, foreground GPS, daily calculation and Qibla preview | Type-check and bundle successfully. Confirm GPS and compass on hardware. |
| Prayer beta | Saved settings, zone resolution, method controls, exact alarms, and ongoing notification | Pass Android lifecycle and alarm tests across at least two device manufacturers. |
| Quran beta | Approved editions, import validation, offline reader, and bookmarks | Verify all surahs and translations, plus Arabic layout and screen-reader order. |
| Android release | Integrate, review privacy and content credits, verify battery and accessibility, run closed testing | Pass offline, large text, TalkBack, denial, reboot, and travel scenarios. Review store disclosures and ship the signed build. |
| iOS release | Local alerts, Live Activity, and device testing | Verify VoiceOver, notifications, and Live Activity across supported versions. Review App Store disclosures and ship the signed build. |

Persist settings with a schema version. Keep exact coordinates on-device by default, avoid logging them, and make location reset easy to find. Check build, type checking, and domain tests in CI when introduced. Before release, confirm production identifiers, signing access, recording rights, translation rights, supported device versions, and regional timetable defaults.
