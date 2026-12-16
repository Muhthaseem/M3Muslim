# ACJU prayer timetable sources

- Prayer times are factual timetable entries extracted from the All Ceylon Jamiyyathul Ulama's thirteen district schedules. The monthly tables list dates without a year and serve as the recurring schedule. Dated Ramadan entries take precedence when published in the bundled data. [ACJU prayer timetables](https://www.acju.lk/prayer-times/)
- District lookup uses simplified district boundaries from the Survey Department of Sri Lanka and OCHA, repackaged by geoBoundaries under CC BY 3.0 IGO. [HDX source dataset](https://data.humdata.org/dataset/cod-ab-lka) · [Bundled boundary version](https://github.com/wmgeolab/geoBoundaries/blob/9469f09/releaseData/gbHumanitarian/LKA/ADM2/geoBoundaries-LKA-ADM2_simplified.geojson)
# Automatic timetable updates

The **Publish ACJU timetables** workflow checks ACJU daily and publishes a validated JSON release asset. It can also run manually from GitHub Actions. The app checks while open with ACJU selected and saves the last valid download in AsyncStorage. The bundled timetable is available offline on first launch.

The default feed requires a publicly readable GitHub release asset. For a private repository, serve the generated JSON on a public HTTPS endpoint and set EXPO_PUBLIC_ACJU_TIMETABLE_URL before building the app.
