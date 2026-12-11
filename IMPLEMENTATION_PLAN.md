# M3 Muslim implementation plan

## Release scope

Ship Android first with three main tabs and a Settings entry. Prayers shows today's five prayer starts, sunrise, the next prayer's time, and a live countdown. Prayer reminders and Azan alerts appear at their scheduled times. The in-app countdown and home-screen widgets remain available. The Quran milestone replaces the existing placeholder with Read, Learn, and My Progress. Directions uses the current device location and heading to point toward the Kaaba and shows the true-north bearing. Follow with iOS using local notifications and an optional Live Activity.

Prayer calculations and reminders work offline after location setup. Quran reading works offline once the required content is installed. Streaming and updates need an internet connection. Reading, bookmarks, and learning progress require no user account. Keep the interface and transliteration guide in English for the first release, with English and Tamil as the first translation targets and Sinhala as the next target. Actual edition availability depends on source rights and review.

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

## 3. Android Azan alerts

1. Add an Expo native module in Kotlin and a config plugin for Android permissions, receivers, and service configuration. Create channels for prayer alerts. Request notification permission in context, then offer exact-alarm settings when the user enables alerts. Provide a clear indicator when Android blocks alerts.
2. Expose per-prayer controls for full Azan, a short alert, or off. Bundle recordings only after verifying redistribution terms and attribution, with a separate Fajr recording if available. Provide audio preview, visible playback controls, and a Stop action. Schedule exact alarms through AlarmManager when authorized. Explain approximate delivery when only inexact scheduling is available.
3. Build a rolling schedule with stable Android alarm identifiers. Persist the desired schedule and reconcile it whenever preferences, location, permissions, clock, or time zone change. Restore after reboot and app update. Recheck each event against current settings before firing to prevent stale or duplicate playback. Refresh the schedule independently of opening the UI and verify the renewal mechanism on real devices.
4. Start authorized full Azan playback through the native media playback foreground service from eligible exact alarms. Respect audio focus, device sound settings, and Do Not Disturb. Verify whether and when the platform permits background playback, then implement short-notification delivery for unsupported paths. Avoid double audio by coordinating notification sound with the playback path.
5. Do not publish an ongoing countdown notification. Keep the countdown in the app and widget. Deliver only scheduled advance reminders and prayer-time alerts; remove any legacy countdown notification during app startup.

**Acceptance** — On supported Android phones with permission granted, exactly one enabled reminder or prayer alert fires per schedule under screen lock and ordinary idle, with no ongoing countdown notification. Stop works, disabled prayers stay silent, and the countdown advances in the app and widget. Verify notification denial, exact-alarm denial and revocation, reboot, app updates, power-saving modes, and force-stop behavior. Document recovery after force-stop and any device-specific delivery limits.

[Android exact alarms](https://developer.android.com/develop/background-work/services/alarms), [Android notifications](https://developer.android.com/develop/ui/views/notifications)

## 4. Quran library, recitation, and learning

### 4.1. Navigation and screen design

- Replace the Quran placeholder in `App.tsx` with a dedicated feature under `src/quran/`. Keep the main app tabs. Give Quran its own navigation for the library, reader, bookmarks, display preferences, and lessons. Handle Android Back so it returns from an open reader or lesson to the relevant Quran tab and restores its scroll position.
- **Read** follows the reference hierarchy with a Quran header, search and bookmark actions, and tabs for Read, Learn, and My Progress. List all 114 surahs in canonical order. Each row shows the surah number, Arabic name, transliterated name, and a title meaning when available, with the meaning's language clearly identified. Search by number, Arabic name, transliterated aliases, and title meaning. Start with surah view. Add Juz as an alternate index when verified boundaries are available and jump into the same reader.
- **Reader** opens one surah in a focused screen. Keep Back, a surah selector, source information, and display settings at the top. Use an original M3 Muslim chapter heading and preserve the references' reading order and generous spacing. Keep the existing green theme and support a warm reading surface in light mode and a high-contrast dark surface. Use original card styling and licensed fonts.
- **Player** docks above the bottom safe area. Show the reciter, current ayah, play/pause, previous/next ayah, speed, and a seek control. Give the reading list bottom padding equal to the dock so the final ayah and translation remain reachable.

### 4.2. Verified text and language editions

1. Start with one specified reading and script, proposed as Ḥafṣ ʿan ʿĀṣim in Uthmani script. Use an approved verified edition, such as Tanzil Uthmani, with its copyright notice and source link. Store exact source text and diacritics. Derive separate search keys and highlight spans without rewriting the display text. Check Basmala and ayah-number conventions for the selected edition.
2. Display the Quran **one ayah at a time**, including ayah number, Arabic in right-to-left reading direction, a separate Latin-script pronunciation guide, and the selected translation. Keep the Arabic ayah together while allowing natural line wrapping. Use nested text spans for word highlighting and verify shaping, ligatures, diacritics, and punctuation on Android and iOS.
3. Use reviewed transliteration with a consistent convention for long vowels, doubled consonants, and sounds that have no direct English equivalent. Provide an optional short guide to its symbols. A qualified reviewer checks the transliteration against the edition and records any notes about stopping versus reading continuously. The reference recording remains the pronunciation model.
4. Provide a translation picker by language and edition, with the translator visible. Start with English and Tamil after rights and completeness checks. Add Sinhala through the same pipeline. Switch languages without changing the active ayah, Arabic text, playback position, or bookmark. Allow independent toggles for transliteration and translation and separate text sizes for Arabic and reading aids.
5. Keep an edition manifest containing the source, translator or reviewer, edition revision, file checksum, credits, and rights for bundled, streamed, or offline use. Confirm these rights separately for Arabic, each translation, transliteration, font, recitation, and lesson clip. Make credits reachable from the reader and Learn.

[Tanzil Arabic text license](https://tanzil.net/docs/Text_License) · [Quran Foundation font guidance](https://api-docs.quran.com/docs/tutorials/fonts/font-rendering/)

### 4.3. Data model and delivery

| Record | Identity and required fields |
| --- | --- |
| Surah | Canonical number, Arabic name, transliterated name, search aliases, verse count, and localized title meanings |
| Ayah | Stable `surah:ayah` key, edition and text revision, verbatim Arabic, and ordered word ranges into the display text |
| Language edition | Resource identifier, language tag, translator or transliteration reviewer, revision, credits, and content keyed by ayah |
| Recording and timing | Reciter, reading, recording ID and revision, chapter, audio URI, duration, and ayah and word intervals in milliseconds |
| Lesson | Stable letter or lesson ID, Arabic glyph and forms, English guide, examples, reviewed audio assets, and attribution |
| Progress | Last read ayah, last listened ayah and offset, bookmarked ayah IDs, and completed lessons |

- Validate imports for all 114 chapters, canonical ordering, edition-specific ayah counts, duplicate keys, text integrity, full translation coverage, and valid word spans. Preserve stable keys across content upgrades. Check that each displayed text token maps to the expected recording token. Reject mismatched timing editions and verify content hashes before installing an update.
- Use a local indexed content store that retrieves chapter and ayah ranges on demand. Keep user preferences, bookmarks, and progress in a separate versioned store so a content update leaves the reading position intact. Install downloads through staging and validate them before switching the active version. Keep the previous valid version usable if installation fails.
- Bundle independently approved resources where their terms permit it. If using Quran Foundation content for offline text or timing, use its Content Sync process and apply corrections on the required cadence when online. Use a server-side integration for provider credentials. Stream directly from approved audio hosts and offer user-initiated audio downloads in private storage when permitted. Track revisions and remove or replace unavailable downloads as required by the provider.
- Offer download, retry, and delete actions for translation and audio packs, with size and storage status. Offline, open installed text immediately and explain when a translation or recording has yet to be downloaded. Preserve existing readable content when an update is interrupted.

[Quran Foundation developer terms](https://api-docs.quran.com/legal/developer-terms/) · [Content Sync setup](https://api-docs.quran.com/docs/tutorials/content-sync/getting-started/) · [Server-side API authentication](https://api-docs.quran.com/docs/quickstart/)

### 4.4. Recitation and word highlighting

1. Prototype Al-Fatihah and a multi-line passage from Al-Baqarah using one human reciter with a verified matching reading and word-level timings on the **same audio file**. Evaluate the reciter shown in the reference if that recording has full aligned coverage. Select the first release reciter based on chapter coverage, alignment quality, source rights, and review.
2. Reuse the app's Expo Audio dependency for stream and local-file playback. Isolate Quran playback from the Azan preview player. Handle interruption by scheduled Azan, calls, headphones disconnecting, and backgrounding. For the first release, pause reading audio when leaving the reader or backgrounding the app. Require the user to resume after an interruption. Play alphabet clips one at a time using the same media coordination.
3. Normalize provider timestamps to the loaded file's time origin and store them in milliseconds. Use the native player position as the playback clock. Convert seconds to milliseconds, find the active ayah and word through indexed interval lookup, and update only the rows that changed. Start with an audio status interval around 100 ms and tune it on devices. Playback rate changes must use the new player position directly.
4. Validate segment boundaries, timing coverage, indexes, sequence, repeated passages, pauses, and file duration. Tie each interval to the matched ayah and word ID. Recalculate immediately after seeking, play/pause, or switching ayahs. Discard stale updates when changing the loaded recording. During silence leave no word highlighted. Where only reliable ayah timings exist, show ayah highlighting and make the limited mode clear. Where timing is missing entirely, keep playback available where the recording is approved.
5. Use a high-contrast highlight that preserves the Arabic glyphs and diacritics. Keep the playing ayah visible when follow mode is on. If the user scrolls away, pause auto-follow and show a control to return to the current ayah. Let a user start playback from any ayah and optionally repeat that ayah for practice. Screen readers should describe player controls and ayah references without announcing every word change.

[Quran Foundation chapter audio and word segment schema](https://api-docs.quran.com/docs/content_apis_versioned/4.0.0/chapter-reciter-audio-file/) · [Expo Audio playback status](https://docs.expo.dev/versions/v58.0.0/sdk/audio/)

### 4.5. Learn and My Progress

- **Learn** lists the 28 common Arabic alphabet letters in order. Include separate lessons for hamzah, tāʾ marbūṭah, and other reading forms where relevant. Each letter lesson shows the isolated glyph, name, English pronunciation guidance, mouth or tongue placement where useful, and its initial, medial, and final forms where applicable. Include contrasting sounds and introduce the short vowels after the alphabet.
- Provide qualified-speaker recordings for each letter's name, its sound in a context that can actually be pronounced, and reviewed example syllables. Give each clip its own Play and Replay control. Use approved recordings with consistent loudness and clearly label the difference between a letter name and its sound. Include the complete alphabet set offline when the recording rights permit.
- **My Progress** opens the last read or last listened ayah, lists bookmarks, and shows completed letter lessons. Mark lessons complete by an explicit action. If the reading-minute goal from the reference is included, count active reading or listening without counting time twice. Keep progress on-device and allow users to reset it.

### 4.6. Implementation order and release checks

| Stage | Deliverable | Exit criterion |
| --- | --- | --- |
| 1. Source proof | Edition manifest, importer fixtures, one approved timed recording pair, and reviewed sample letter clips | Al-Fatihah and an Al-Baqarah passage render correctly and highlight the audible words in a phone prototype |
| 2. Read | Full surah list, search, reader, bookmarks, and settings | All 114 surahs open offline after installation. English and Tamil editions pass coverage checks before inclusion. Test changing edition mid-ayah and reopening the app |
| 3. Listen | Full recitation catalogue for the selected reciter, player dock, synchronized follow mode, and audio downloads where allowed | Verify segment coverage for every chapter. Test pause/resume, seek, speed changes, interruptions, offline downloads, and audio or timing failures |
| 4. Learn and progress | Complete alphabet lessons, playable recordings, saved progress, and credits | A qualified Arabic pronunciation reviewer approves all lessons. Every letter plays, and saved ayahs and lesson completions survive restart |
| 5. Release | Content approval, accessibility and device checks, and provider terms verification | Test narrow screens, large text, TalkBack and VoiceOver, slow connections, low storage, recoverable downloads, and long surahs. Verify the release against the content manifest |

**Acceptance** — All 114 surahs show verified Arabic ayah by ayah, with reviewed English transliteration and selectable licensed translations. The primary reciter has validated word highlighting that follows the recording across all chapters. Compare visible highlight changes against the spoken audio on physical Android and iOS devices at normal and changed playback speeds, including when playback starts mid-surah. Sample Al-Fatihah for numbering, Al-Baqarah for long text and scrolling, At-Tawbah for opening Basmala handling, and An-Naml for in-ayah Basmala handling. Learn offers every alphabet letter with playable, reviewed pronunciation and My Progress reliably restores saved activity.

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
| Prayer beta | Saved settings, zone resolution, method controls, exact alerts, and widget | Pass Android lifecycle and alarm tests across at least two device manufacturers. |
| Quran beta | Validated Arabic and translations, offline reader, aligned recitation, alphabet lessons, and progress | Pass the reader, word-highlighting, pronunciation, offline, and accessibility checks in section 4. |
| Android release | Integrate, review privacy and content credits, verify battery and accessibility, run closed testing | Pass offline, large text, TalkBack, denial, reboot, and travel scenarios. Review store disclosures and ship the signed build. |
| iOS release | Local alerts, Live Activity, and device testing | Verify VoiceOver, notifications, and Live Activity across supported versions. Review App Store disclosures and ship the signed build. |

Persist settings with a schema version. Keep exact coordinates on-device by default, avoid logging them, and make location reset easy to find. Check build, type checking, and domain tests in CI when introduced. Before release, confirm production identifiers, signing access, recording rights, translation rights, supported device versions, and regional timetable defaults.
