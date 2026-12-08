import { useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import { countdown, dailyPrayers, qiblaBearing, type Position } from './src/prayers';
import { clearLocation, loadSavedLocation, saveLocation, type SavedLocation } from './src/location';
import {
  AZAN_PRESETS,
  defaultAzanSettings,
  loadAzanSettings,
  saveAzanSettings,
  type AzanSettings,
  type PrayerKey,
} from './src/azan';

const tabs = ['Prayers', 'Quran', 'Directions'] as const;
const formatTime = (time: Date) =>
  Number.isFinite(time.getTime())
    ? time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : 'Unavailable';

function Home() {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Prayers');
  const [position, setPosition] = useState<SavedLocation>();
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [heading, setHeading] = useState<number>();
  const [now, setNow] = useState(() => new Date());
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [showSettings, setShowSettings] = useState(false);
  const [latitudeInput, setLatitudeInput] = useState('');
  const [longitudeInput, setLongitudeInput] = useState('');
  const [azanSettings, setAzanSettings] = useState<AzanSettings>(defaultAzanSettings);
  const [azanLoaded, setAzanLoaded] = useState(false);

  useEffect(() => {
    const lifecycle = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => lifecycle.remove();
  }, []);

  useEffect(() => {
    loadSavedLocation()
      .then((saved) => {
        if (saved) {
          setPosition(saved);
          setLatitudeInput(saved.latitude.toString());
          setLongitudeInput(saved.longitude.toString());
        }
      })
      .catch(() => setLocationMessage('Your saved location could not be loaded.'));
    loadAzanSettings()
      .then((settings) => {
        setAzanSettings(settings);
        setAzanLoaded(true);
      })
      .catch(() => setAzanLoaded(true));
  }, []);

  useEffect(() => {
    if (!azanLoaded) return;
    saveAzanSettings(azanSettings).catch(() => {
      setLocationMessage('Azan settings could not be saved.');
    });
  }, [azanLoaded, azanSettings]);

  useEffect(() => {
    if (!foreground || position?.source !== 'gps') return;
    let active = true;
    async function refreshAutomaticLocation() {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted || !(await Location.hasServicesEnabledAsync())) return;
        const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (!active) return;
        const updated: SavedLocation = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy ?? undefined,
          source: 'gps',
          updatedAt: new Date().toISOString(),
        };
        setPosition(updated);
        await saveLocation(updated);
        setNow(new Date());
      } catch {
        if (active) setLocationMessage('Automatic location refresh failed. Your saved location is still available.');
      }
    }
    refreshAutomaticLocation();
    return () => {
      active = false;
    };
  }, [foreground, position?.source]);

  useEffect(() => {
    if (tab !== 'Prayers' || !foreground) return;
    const update = () => setNow(new Date());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [tab, foreground]);

  useEffect(() => {
    if (tab !== 'Directions' || !position || !foreground) return;
    let active = true;
    let subscription: Location.LocationSubscription | undefined;
    setHeading(undefined);
    Location.watchHeadingAsync((reading) => {
      if (active) setHeading(reading.trueHeading >= 0 && reading.accuracy > 0
        ? reading.trueHeading
        : undefined);
    }).then((result) => {
      if (active) subscription = result;
      else result.remove();
    }).catch(() => {
      if (active) setHeading(undefined);
    });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [tab, position, foreground]);

  async function useDeviceLocation() {
    setLocating(true);
    setLocationMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationMessage('Allow location in system settings to use your device location.');
        return;
      }
      if (!(await Location.hasServicesEnabledAsync())) {
        setLocationMessage('Turn on location services and try again.');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const updated: SavedLocation = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy ?? undefined,
        source: 'gps',
        updatedAt: new Date().toISOString(),
      };
      setPosition(updated);
      setLatitudeInput(updated.latitude.toString());
      setLongitudeInput(updated.longitude.toString());
      await saveLocation(updated);
      setNow(new Date());
    } catch {
      setLocationMessage('Your location could not be read. Try again.');
    } finally {
      setLocating(false);
    }
  }

  async function saveManualLocation() {
    const latitude = Number(latitudeInput);
    const longitude = Number(longitudeInput);
    if (!latitudeInput.trim() || !longitudeInput.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      setLocationMessage('Enter a latitude from -90 to 90 and longitude from -180 to 180.');
      return;
    }
    const updated: SavedLocation = {
      latitude,
      longitude,
      source: 'manual',
      updatedAt: new Date().toISOString(),
    };
    setPosition(updated);
    await saveLocation(updated);
    setLocationMessage('Manual location saved.');
  }

  async function removeSavedLocation() {
    await clearLocation();
    setPosition(undefined);
    setLatitudeInput('');
    setLongitudeInput('');
    setLocationMessage('Saved location cleared.');
  }

  function updateAzanSetting(
    prayer: PrayerKey,
    update: Partial<(typeof azanSettings)[PrayerKey]>,
  ) {
    setAzanSettings((current) => ({
      ...current,
      [prayer]: { ...current[prayer], ...update },
    }));
  }

  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const [today, tomorrow] = useMemo(() => position
    ? [
        dailyPrayers(position, new Date(year, month, day)),
        dailyPrayers(position, new Date(year, month, day + 1)),
      ]
    : [[], []], [position, year, month, day]);
  const next = [...today, ...tomorrow].find((prayer) =>
    prayer.hasAzan &&
    prayer.time > now &&
    azanSettings[prayer.name as PrayerKey]?.enabled,
  );
  const bearing = position ? qiblaBearing(position) : undefined;

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brandRow}>
          <Text style={styles.brand}>M3 Muslim</Text>
          <Pressable accessibilityRole="button" onPress={() => setShowSettings((current) => !current)}>
            <Text style={styles.settingsLink}>{showSettings ? 'Close settings' : 'Settings'}</Text>
          </Pressable>
        </View>
        <Text accessibilityRole="header" style={styles.title}>{tab}</Text>
        {tab !== 'Quran' && (
          <View style={styles.location}>
            {position && (
              <Text style={styles.muted}>
                {position.source === 'gps' ? 'GPS location' : 'Manual location'} · {position.latitude.toFixed(2)}°, {position.longitude.toFixed(2)}°
              </Text>
            )}
            <Pressable accessibilityRole="button" disabled={locating} onPress={useDeviceLocation} style={styles.button}>
              <Text style={styles.buttonText}>{locating ? 'Finding location…' : position ? 'Refresh location' : 'Use current location'}</Text>
            </Pressable>
            {!!locationMessage && <Text accessibilityLiveRegion="polite" style={styles.muted}>{locationMessage}</Text>}
          </View>
        )}
        {showSettings && (
          <>
            <View style={styles.card}>
              <Text style={styles.label}>Location settings</Text>
              {position ? (
                <>
                  <Text style={styles.muted}>
                    {position.latitude.toFixed(5)}, {position.longitude.toFixed(5)}
                    {'\n'}Updated {new Date(position.updatedAt).toLocaleString()}
                    {position.source === 'gps' && position.accuracy != null
                      ? ` · accuracy ${Math.round(position.accuracy)} m`
                      : ''}
                  </Text>
                </>
              ) : (
                <Text style={styles.muted}>No saved location.</Text>
              )}
              <Text style={styles.muted}>Manual coordinates</Text>
              <View style={styles.inputs}>
                <TextInput
                  value={latitudeInput}
                  onChangeText={setLatitudeInput}
                  keyboardType="decimal-pad"
                  placeholder="Latitude"
                  accessibilityLabel="Latitude"
                  style={styles.input}
                />
                <TextInput
                  value={longitudeInput}
                  onChangeText={setLongitudeInput}
                  keyboardType="decimal-pad"
                  placeholder="Longitude"
                  accessibilityLabel="Longitude"
                  style={styles.input}
                />
              </View>
              <Pressable accessibilityRole="button" onPress={saveManualLocation} style={styles.button}>
                <Text style={styles.buttonText}>Save manual location</Text>
              </Pressable>
              {position && (
                <Pressable accessibilityRole="button" onPress={removeSavedLocation}>
                  <Text style={styles.dangerLink}>Clear saved location</Text>
                </Pressable>
              )}
            </View>
            <View style={styles.card}>
              <Text style={styles.label}>Azan settings</Text>
              <Text style={styles.muted}>
                Choose a recording type and volume for each prayer. Scheduled playback and licensed recordings are added in the next integration milestone.
              </Text>
              {(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as PrayerKey[]).map((prayer) => {
                const setting = azanSettings[prayer];
                const selectedPreset = AZAN_PRESETS.find((preset) => preset.id === setting.presetId) ?? AZAN_PRESETS[0];
                return (
                  <View key={prayer} style={styles.azanRow}>
                    <View style={styles.azanHeader}>
                      <View>
                        <Text style={styles.label}>{prayer}</Text>
                        <Text style={styles.muted}>{selectedPreset.name} · {setting.volume}%</Text>
                      </View>
                      <Switch
                        value={setting.enabled}
                        onValueChange={(enabled) => updateAzanSetting(prayer, { enabled })}
                        accessibilityLabel={`Enable Azan for ${prayer}`}
                      />
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetList}>
                      {AZAN_PRESETS.map((preset) => (
                        <Pressable
                          key={preset.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: setting.presetId === preset.id }}
                          onPress={() => updateAzanSetting(prayer, { presetId: preset.id })}
                          style={[styles.preset, setting.presetId === preset.id && styles.presetSelected]}
                        >
                          <Text style={styles.presetName}>{preset.name}</Text>
                          <Text style={styles.presetDescription}>{preset.description}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                    <Text style={styles.muted}>Volume</Text>
                    <Slider
                      value={setting.volume}
                      minimumValue={0}
                      maximumValue={100}
                      step={1}
                      minimumTrackTintColor="#235341"
                      maximumTrackTintColor="#b7cabc"
                      thumbTintColor="#235341"
                      disabled={!setting.enabled}
                      accessibilityLabel={`${prayer} Azan volume`}
                      onValueChange={(volume) => updateAzanSetting(prayer, { volume: Math.round(volume) })}
                    />
                  </View>
                );
              })}
            </View>
          </>
        )}
        {tab === 'Prayers' && (
          <>
            <View style={styles.card}>
              <Text style={styles.muted}>Next prayer</Text>
              <Text style={styles.title}>{next ? `${next.name} · ${formatTime(next.time)}` : '—'}</Text>
              {next && <Text style={styles.timer}>{countdown(next.time, now)}</Text>}
              {!position && <Text style={styles.muted}>Set your location to see your prayer schedule.</Text>}
              {position && !next && <Text style={styles.muted}>Prayer times are unavailable for this location and date.</Text>}
            </View>
            {today.map(({ name, time }) => (
              <View key={name} style={styles.row}>
                <Text style={styles.label}>{name}</Text>
                <Text style={styles.label}>{formatTime(time)}</Text>
              </View>
            ))}
            {position && <Text style={styles.muted}>Muslim World League · Standard Asr · Device time zone</Text>}
          </>
        )}
        {tab === 'Quran' && (
          <View style={styles.card}>
            <Text style={styles.label}>Quran reader</Text>
            <Text style={styles.muted}>Surah text and translations are pending content integration.</Text>
          </View>
        )}
        {tab === 'Directions' && (
          <View style={styles.card}>
            <Text style={styles.label}>Qibla</Text>
            {bearing === undefined ? (
              <Text style={styles.muted}>Set your location to find the Qibla bearing.</Text>
            ) : (
              <>
                {heading !== undefined && (
                  <View style={styles.compass} accessible accessibilityLabel="Arrow pointing toward the Qibla">
                    <Text style={[styles.arrow, { transform: [{ rotate: `${bearing - heading}deg` }] }]}>↑</Text>
                  </View>
                )}
                <Text style={styles.label}>{Math.round(bearing) % 360}° from true north</Text>
                <Text style={styles.muted}>{heading === undefined
                  ? 'Live heading is unavailable. Use the bearing with a true-north compass.'
                  : 'Hold your phone flat and turn until the arrow points straight ahead.'}</Text>
              </>
            )}
          </View>
        )}
      </ScrollView>
      <View accessibilityRole="tablist" style={styles.navigation}>
        {tabs.map((item) => (
          <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }}
            onPress={() => setTab(item)} style={[styles.tab, tab === item && styles.selected]}>
            <Text style={styles.label}>{item}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><Home /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f3eb' },
  content: { padding: 24, gap: 16, width: '100%', maxWidth: 600, alignSelf: 'center' },
  brand: { color: '#31624f', fontSize: 16, fontWeight: '700' },
  brandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  settingsLink: { color: '#235341', fontSize: 15, fontWeight: '700' },
  dangerLink: { color: '#8a3b32', fontSize: 15, fontWeight: '700', marginTop: 4 },
  inputs: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#b7cabc',
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: '#17352c' },
  azanRow: { borderTopWidth: 1, borderTopColor: '#b7cabc', paddingTop: 12, marginTop: 8, gap: 8 },
  azanHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  presetList: { gap: 8, paddingVertical: 4 },
  preset: { width: 150, minHeight: 72, borderRadius: 12, borderWidth: 1,
    borderColor: '#b7cabc', backgroundColor: '#f5f3eb', padding: 10, gap: 4 },
  presetSelected: { borderColor: '#235341', backgroundColor: '#d9e8dc' },
  presetName: { color: '#17352c', fontSize: 14, fontWeight: '700' },
  presetDescription: { color: '#485d52', fontSize: 12, lineHeight: 16 },
  title: { color: '#17352c', fontSize: 30, fontWeight: '700' },
  label: { color: '#17352c', fontSize: 16, fontWeight: '600' },
  muted: { color: '#485d52', fontSize: 15, lineHeight: 22 },
  location: { gap: 8, alignItems: 'flex-start' },
  button: { backgroundColor: '#235341', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  card: { backgroundColor: '#e3ede4', borderRadius: 20, padding: 20, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, gap: 12 },
  timer: { color: '#235341', fontSize: 26, fontVariant: ['tabular-nums'] },
  compass: { width: 150, height: 150, borderRadius: 75, borderWidth: 2, borderColor: '#235341',
    alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  arrow: { color: '#235341', fontSize: 64, textAlign: 'center' },
  navigation: { flexDirection: 'row', gap: 4, paddingHorizontal: 8, paddingVertical: 8, borderTopWidth: 1, borderColor: '#cbd9cf' },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  selected: { backgroundColor: '#d9e8dc' },
});
