import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Easing,
  Image,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  Vibration,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import * as Location from 'expo-location';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { FontAwesome6, MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import {
  calculationMethodsForLocation,
  countdown,
  dailyPrayers,
  defaultPrayerCalculationSettings,
  qiblaBearing,
  type Position,
  type PrayerCalculationSettings,
} from './src/prayers';
import { acjuPrayerMinutes, acjuTimetableUrl } from './src/acju';
import { loadPrayerCalculationSettings, savePrayerCalculationSettings } from './src/prayerCalculation';
import { areaForAddress, clearLocation, loadSavedLocation, saveLocation, searchCityLocations, type SavedLocation } from './src/location';
import {
  AZAN_PRESETS,
  defaultAzanSettings,
  loadAzanSettings,
  saveAzanSettings,
  type AzanSettings,
  type AzanPresetId,
  type AzanVibrationPatternId,
  type PrayerKey,
} from './src/azan';
import { AZAN_AUDIO_SOURCES } from './src/azanAudio';
import { buildPrayerAlarmSchedule, getVibrationPattern } from './src/prayerAlarm';
import {
  alarmOverAppsAccessAvailable,
  canOpenAlarmOverApps,
  canUseFullScreenIntent,
  ensurePrayerAlarmChannels,
  formatPrayerHijriDate,
  prayerAlarmNativeAvailable,
  requestAlarmOverAppsAccess,
  requestFullScreenIntentAccess,
  requestPrayerWidgetPin,
  requestPrayerCountdownWidgetPin,
  requestPrayerLiveClockWidgetPin,
  requestPrayerWeatherWidgetPin,
  replaceNativePrayerAlarmSchedule,
  updatePrayerWidget,
} from './src/prayerAlarmNative';
import { buildPrayerWidgetData } from './src/prayerWidget';
import { loadThemePreference, saveThemePreference, type ThemeMode } from './src/theme';
import { SplashScreen } from './src/SplashScreen';
import QuranScreen from './src/quran/QuranScreen';
import appConfig from './app.json';
import {
  addCalendarDays,
  dateInTimeZone,
  formatTimeInTimeZone,
  timeZoneForPosition,
} from './src/timezone';

const PRAYER_NOTIFICATION_ID = 'daily-prayer-times';
const APP_DEVELOPER = 'Muhthaseem';
const COUNTDOWN_DIGIT_HEIGHT = 45;
const FLOATING_NAV_GAP = 10;
const vibrationPatternOptions: Array<{ id: AzanVibrationPatternId; label: string }> = [
  { id: 'short', label: 'Short' },
  { id: 'double', label: 'Double' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'long', label: 'Long' },
];

Notifications.setNotificationHandler({
  handleNotification: async () => {
    return {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: Platform.OS === 'ios',
      shouldSetBadge: false,
      priority: Notifications.AndroidNotificationPriority.LOW,
    };
  },
});

const tabs = ['Prayers', 'Quran', 'Directions', 'Settings'] as const;
const settingsSections = [
  { id: 'location', title: 'Location', icon: 'map-marker-radius-outline' },
  { id: 'azan', title: 'Azan preferences', icon: 'volume-high' },
  { id: 'calculation', title: 'Prayer calculations', icon: 'calculator-variant-outline' },
  { id: 'widgets', title: 'Home-screen widgets', icon: 'view-dashboard-outline' },
  { id: 'about', title: 'App details', icon: 'information-outline' },
] as const;
type SettingsSection = (typeof settingsSections)[number]['id'];
const prayerOptions = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as const;
const themePalettes = {
  dark: {
    accent: '#42C58A',
    muted: '#A1A7A3',
    iconMuted: '#A1A7A3',
    danger: '#EF8374',
    warning: '#E8BA6A',
    onAccent: '#101512',
    compassFace: '#171E1A',
    compassFaceAligned: '#1D3025',
    compassBorder: '#33443A',
    compassBorderAligned: '#42C58A',
    compassInner: '#121815',
    compassInnerAligned: '#1A2A20',
  },
  light: {
    accent: '#235341',
    muted: '#718278',
    iconMuted: '#527466',
    danger: '#8A3B32',
    warning: '#8A6A2F',
    onAccent: '#111111',
    compassFace: '#F7FAF6',
    compassFaceAligned: '#E3F0E4',
    compassBorder: '#D4E2D6',
    compassBorderAligned: '#7CAE83',
    compassInner: '#FBFDFB',
    compassInnerAligned: '#F3FAF3',
  },
} as const;
const prayerIcons = {
  Fajr: 'weather-sunset-up',
  Sunrise: 'weather-sunny',
  Dhuhr: 'white-balance-sunny',
  Asr: 'weather-sunset',
  Maghrib: 'weather-sunset-down',
  Isha: 'weather-night',
} as const;
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const sameDay = (first: Date, second: Date) =>
  first.getFullYear() === second.getFullYear() &&
  first.getMonth() === second.getMonth() &&
  first.getDate() === second.getDate();
const nearestContinuousAngle = (angle: number, previous?: number) => {
  if (previous === undefined) return angle;
  const normalized = ((angle % 360) + 360) % 360;
  const previousNormalized = ((previous % 360) + 360) % 360;
  const difference = ((normalized - previousNormalized + 540) % 360) - 180;
  return previous + difference;
};
const signedAngleDifference = (target: number, current: number) =>
  ((target - current + 540) % 360) - 180;
const distanceToKaaba = (position: Position) => {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitude = radians(position.latitude);
  const kaabaLatitude = radians(21.4225);
  const latitudeDelta = kaabaLatitude - latitude;
  const longitudeDelta = radians(39.8262 - position.longitude);
  const rawHaversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitude) * Math.cos(kaabaLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  const haversine = Math.min(1, Math.max(0, rawHaversine));
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

async function replaceExpoPrayerAlarms(events: ReturnType<typeof buildPrayerAlarmSchedule>) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existingPrayerAlarms = scheduled.filter(({ identifier }) =>
    identifier.startsWith('reminder:') || identifier.startsWith('prayer:'),
  );
  await Promise.all(existingPrayerAlarms.map(({ identifier }) =>
    Notifications.cancelScheduledNotificationAsync(identifier),
  ));
  await Promise.all(events.map((event) =>
    Notifications.scheduleNotificationAsync({
      identifier: event.id,
      content: {
        title: event.title,
        body: event.body,
        sound: Platform.OS === 'ios' ? 'default' : false,
        vibrate: [],
        data: { kind: event.type === 'prayer' ? 'prayer-alert' : 'prayer-reminder' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(event.triggerAt),
      },
    }),
  ));
}

async function addPlaceDetails(location: SavedLocation, preserveName = false): Promise<SavedLocation> {
  const [address] = await Location.reverseGeocodeAsync(location);
  if (!address) throw new Error('No address found for these coordinates.');

  const placeName = (preserveName ? location.placeName : undefined)
    ?? address.city ?? address.district ?? address.subregion ?? address.region ?? address.name;
  if (!placeName) throw new Error('No place name found for these coordinates.');

  return {
    ...location,
    placeName,
    area: areaForAddress(address, placeName) ?? (preserveName ? location.area : undefined),
    country: address.country ?? (preserveName ? location.country : undefined),
    countryCode: address.isoCountryCode?.toUpperCase() ?? (preserveName ? location.countryCode : undefined),
  };
}

async function withLocationTimeout<T>(request: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Location refresh timed out.')), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function countryFlag(code?: string) {
  const countryCode = code?.toUpperCase();
  if (!countryCode || !/^[A-Z]{2}$/.test(countryCode)) return '';
  return String.fromCodePoint(...Array.from(countryCode, (letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

function Home() {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Prayers');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>();
  const [splashVisible, setSplashVisible] = useState(true);
  const { top: safeTop, bottom: safeBottom } = useSafeAreaInsets();
  const [navigationHeight, setNavigationHeight] = useState(60);
  const [notices, setNotices] = useState<string[]>([]);
  const notice = notices[0];
  const showNotice = useCallback((message: string) => {
    if (!message) return;
    setNotices((current) => current.includes(message) ? current : [...current, message]);
  }, []);
  const dismissNotice = useCallback(() => setNotices((current) => current.slice(1)), []);

  useEffect(() => {
    if (splashVisible || !notice) return;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(notice);
    const timer = setTimeout(dismissNotice, 4500);
    return () => clearTimeout(timer);
  }, [dismissNotice, notice, splashVisible]);
  const [themeMode, setThemeMode] = useState<ThemeMode>('dark');
  const [themeLoaded, setThemeLoaded] = useState(false);
  const [position, setPosition] = useState<SavedLocation>();
  const [locationLoaded, setLocationLoaded] = useState(false);
  const [locating, setLocating] = useState(false);
  const locationRefreshInFlight = useRef(false);
  const [exactAlarmAllowed, setExactAlarmAllowed] = useState(false);
  const [fullScreenAlarmAllowed, setFullScreenAlarmAllowed] = useState(true);
  const [alarmOverAppsAllowed, setAlarmOverAppsAllowed] = useState(false);
  const [heading, setHeading] = useState<number>();
  const [headingAccuracy, setHeadingAccuracy] = useState<number>();
  const [physicalLocation, setPhysicalLocation] = useState<Position>();
  const [physicalLocationBusy, setPhysicalLocationBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [latitudeInput, setLatitudeInput] = useState('');
  const [longitudeInput, setLongitudeInput] = useState('');
  const [citySearchQuery, setCitySearchQuery] = useState('');
  const [citySearchResults, setCitySearchResults] = useState<SavedLocation[]>([]);
  const [citySearching, setCitySearching] = useState(false);
  const locationSelectionVersion = useRef(0);
  const [calculationMethodsExpanded, setCalculationMethodsExpanded] = useState(false);
  const [settingsKeyboardVisible, setSettingsKeyboardVisible] = useState(false);
  const screenScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const openSettingsSection = useCallback((section?: SettingsSection) => {
    Keyboard.dismiss();
    screenScroll.current?.scrollTo({ y: 0, animated: false });
    setCalculationMethodsExpanded(false);
    setSettingsSection(section);
  }, []);

  useEffect(() => {
    if (tab !== 'Settings' || !settingsSection) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      openSettingsSection();
      return true;
    });
    return () => listener.remove();
  }, [tab, settingsSection, openSettingsSection]);
  const screenScrollY = useRef(0);
  const citySearchSection = useRef<ComponentRef<typeof View>>(null);
  const citySearchFocused = useRef(false);
  const [azanSettings, setAzanSettings] = useState<AzanSettings>(defaultAzanSettings);
  const [azanLoaded, setAzanLoaded] = useState(false);
  const [calculationSettings, setCalculationSettings] = useState<PrayerCalculationSettings>(
    defaultPrayerCalculationSettings,
  );
  const [calculationLoaded, setCalculationLoaded] = useState(false);
  const [selectedPrayer, setSelectedPrayer] = useState<PrayerKey>('Fajr');
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [calendarMonth, setCalendarMonth] = useState(() => startOfDay(new Date()));
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [qiblaAligned, setQiblaAligned] = useState(false);
  const colors = themePalettes[themeMode];
  const styles = useMemo(() => createStyles(themeMode), [themeMode]);
  const azanPlayer = useAudioPlayer(null);
  const notificationPermissionRequested = useRef(false);
  const notificationPermissionRequest = useRef<ReturnType<typeof Notifications.requestPermissionsAsync> | null>(null);
  const activeAzanPreview = useRef<{ prayer: PrayerKey; presetId: AzanPresetId } | null>(null);
  const previousLocationTodayKey = useRef<string | undefined>(undefined);
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const screenOffset = useRef(new Animated.Value(0)).current;
  const themeTransition = useRef(new Animated.Value(1)).current;
  const themeBackgroundProgress = useRef(new Animated.Value(0)).current;
  const themeIconMotion = useRef(new Animated.Value(1)).current;
  const previousThemeMode = useRef(themeMode);
  const tabSelectionProgress = useRef({
    Prayers: new Animated.Value(1),
    Quran: new Animated.Value(0),
    Directions: new Animated.Value(0),
    Settings: new Animated.Value(0),
  }).current;
  const compassNeedleRotation = useRef(new Animated.Value(0)).current;
  const compassCardinalRotation = useRef(new Animated.Value(0)).current;
  const previousNeedleAngle = useRef<number | undefined>(undefined);
  const previousCardinalAngle = useRef<number | undefined>(undefined);
  const alignmentPulse = useRef(new Animated.Value(0)).current;
  const compassColorProgress = useRef(new Animated.Value(0)).current;
  const countdownProgress = useRef(new Animated.Value(0)).current;
  const screenContentOpacity = useMemo(
    () => Animated.multiply(screenOpacity, themeTransition),
    [screenOpacity, themeTransition],
  );
  const themeIconRotation = useMemo(
    () => themeIconMotion.interpolate({
      inputRange: [0, 1],
      outputRange: themeMode === 'dark' ? ['120deg', '0deg'] : ['-120deg', '0deg'],
    }),
    [themeIconMotion, themeMode],
  );
  const themeIconScale = useMemo(
    () => themeIconMotion.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }),
    [themeIconMotion],
  );
  const themeIconOpacity = useMemo(
    () => themeIconMotion.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
    [themeIconMotion],
  );
  const qiblaPosition = physicalLocation ?? position;
  const availableCalculationMethods = useMemo(() => calculationMethodsForLocation(position), [position]);
  const selectedCalculationMethod = availableCalculationMethods.find(({ id }) => id === calculationSettings.calculationMethod)
    ?? availableCalculationMethods[0];
  const calculationMethodLabel = selectedCalculationMethod.label;
  const qiblaLocationLabel = physicalLocation
    ? 'Current device location'
    : position
      ? [position.placeName, position.country].filter(Boolean).join(', ') || 'Saved prayer location'
      : 'Location unavailable';
  const qiblaDistanceMeters = qiblaPosition ? distanceToKaaba(qiblaPosition) : undefined;
  const bearingValue = qiblaPosition && (qiblaDistanceMeters ?? Infinity) >= 100
    ? qiblaBearing(qiblaPosition)
    : undefined;
  const bearing = bearingValue !== undefined && Number.isFinite(bearingValue)
    ? ((bearingValue % 360) + 360) % 360
    : undefined;
  const turnDegrees = bearing !== undefined && heading !== undefined
    ? signedAngleDifference(bearing, heading)
    : undefined;

  useEffect(() => {
    screenOpacity.setValue(0);
    screenOffset.setValue(10);
    const transition = Animated.parallel([
      Animated.timing(screenOpacity, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(screenOffset, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [screenOffset, screenOpacity, tab, themeMode]);

  useEffect(() => {
    const transition = Animated.parallel(tabs.map((item) => Animated.spring(
      tabSelectionProgress[item],
      {
        toValue: item === tab ? 1 : 0,
        speed: 18,
        bounciness: 6,
        useNativeDriver: true,
      },
    )));
    transition.start();
    return () => transition.stop();
  }, [tab, tabSelectionProgress]);

  useEffect(() => {
    if (previousThemeMode.current === themeMode) return;
    previousThemeMode.current = themeMode;
    themeTransition.setValue(0.68);
    themeIconMotion.setValue(0);
    const transition = Animated.parallel([
      Animated.timing(themeTransition, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(themeBackgroundProgress, {
        toValue: themeMode === 'light' ? 1 : 0,
        duration: 280,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(themeIconMotion, {
        toValue: 1,
        speed: 15,
        bounciness: 9,
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [themeBackgroundProgress, themeIconMotion, themeMode, themeTransition]);

  useEffect(() => {
    if (bearing === undefined) {
      previousNeedleAngle.current = undefined;
      previousCardinalAngle.current = undefined;
      compassNeedleRotation.setValue(0);
      compassCardinalRotation.setValue(0);
      return;
    }

    if (heading === undefined) {
      previousNeedleAngle.current = undefined;
      previousCardinalAngle.current = undefined;
      compassNeedleRotation.setValue(bearing);
      compassCardinalRotation.setValue(0);
      return;
    }

    const firstHeading = previousNeedleAngle.current === undefined;
    const currentNeedleAngle = previousNeedleAngle.current ?? bearing;
    const currentCardinalAngle = previousCardinalAngle.current ?? 0;
    const needleTarget = nearestContinuousAngle(bearing - heading, currentNeedleAngle);
    const cardinalTarget = nearestContinuousAngle(-heading, currentCardinalAngle);
    previousNeedleAngle.current = needleTarget;
    previousCardinalAngle.current = cardinalTarget;

    if (firstHeading) {
      compassNeedleRotation.setValue(currentNeedleAngle);
      compassCardinalRotation.setValue(currentCardinalAngle);
    }

    Animated.parallel([
      Animated.timing(compassNeedleRotation, {
        toValue: needleTarget,
        duration: 140,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(compassCardinalRotation, {
        toValue: cardinalTarget,
        duration: 140,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [bearing, compassCardinalRotation, compassNeedleRotation, heading]);

  useEffect(() => {
    if (turnDegrees === undefined) {
      setQiblaAligned(false);
      return;
    }
    setQiblaAligned((aligned) =>
      aligned ? Math.abs(turnDegrees) <= 4 : Math.abs(turnDegrees) <= 2,
    );
  }, [turnDegrees]);

  useEffect(() => {
    if (!qiblaAligned) {
      alignmentPulse.stopAnimation();
      alignmentPulse.setValue(0);
      return;
    }

    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(alignmentPulse, {
        toValue: 1,
        duration: 900,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }),
      Animated.timing(alignmentPulse, {
        toValue: 0,
        duration: 900,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [alignmentPulse, qiblaAligned]);

  useEffect(() => {
    const transition = Animated.timing(compassColorProgress, {
      toValue: qiblaAligned ? 1 : 0,
      duration: 420,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: false,
    });
    transition.start();
    return () => transition.stop();
  }, [compassColorProgress, qiblaAligned]);

  useEffect(() => {
    const lifecycle = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => lifecycle.remove();
  }, []);

  useEffect(() => {
    let active = true;

    async function removeLegacyPrayerScheduleNotification() {
      if (Platform.OS !== 'android') return;
      try {
        const [scheduledNotifications, presentedNotifications] = await Promise.all([
          Notifications.getAllScheduledNotificationsAsync(),
          Notifications.getPresentedNotificationsAsync(),
        ]);
        if (scheduledNotifications.some(({ identifier }) => identifier === PRAYER_NOTIFICATION_ID)) {
          await Notifications.cancelScheduledNotificationAsync(PRAYER_NOTIFICATION_ID);
        }
        if (presentedNotifications.some(({ request }) => request.identifier === PRAYER_NOTIFICATION_ID)) {
          await Notifications.dismissNotificationAsync(PRAYER_NOTIFICATION_ID);
        }
      } catch (error) {
        console.error('Failed to remove the legacy persistent prayer-times notification.', error);
        if (active) showNotice('The old persistent prayer notification could not be dismissed.');
      }
    }

    void removeLegacyPrayerScheduleNotification();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!locationLoaded || !calculationLoaded || Platform.OS !== 'android' || !prayerAlarmNativeAvailable) return;
    let active = true;

    void updatePrayerWidget(buildPrayerWidgetData(
      position,
      new Date(),
      30,
      calculationSettings,
    )).catch((error: unknown) => {
      console.error('Failed to update the prayer home-screen widget.', error);
    });

    const pinPromptTimer = foreground
      ? setTimeout(() => {
          if (!active) return;
          try {
            requestPrayerWidgetPin(true);
          } catch (error) {
            console.error('Failed to request the prayer widget pin prompt.', error);
          }
        }, 1500)
      : undefined;

    return () => {
      active = false;
      if (pinPromptTimer) clearTimeout(pinPromptTimer);
    };
  }, [calculationLoaded, calculationSettings, foreground, locationLoaded, position]);

  useEffect(() => {
    if (!foreground || !azanLoaded || !calculationLoaded || !locationLoaded) return;
    let active = true;

    async function reconcilePrayerAlarms() {
      try {
        const events = position
          ? buildPrayerAlarmSchedule(
              position,
              azanSettings,
              new Date(),
              Platform.OS === 'ios' ? 6 : 30,
              calculationSettings,
            )
          : [];

        if (prayerAlarmNativeAvailable) {
          ensurePrayerAlarmChannels();
        }

        if (!position) {
          if (prayerAlarmNativeAvailable) await replaceNativePrayerAlarmSchedule([]);
          await replaceExpoPrayerAlarms([]);
          if (active) showNotice('Set a location to schedule prayer alerts.');
          return;
        }

        if (Platform.OS === 'ios') {
          const notificationPermission = await getNotificationPermission();
          if (!active) return;
          if (!notificationPermission.granted) {
            await replaceExpoPrayerAlarms([]);
            if (active) showNotice('Allow notifications to receive prayer reminders and prayer-time alerts.');
            return;
          }
          await replaceExpoPrayerAlarms(events);
          if (active) showNotice('iPhone prayer alerts are scheduled for the next six days.');
          return;
        }

        const notificationPermission = await getNotificationPermission();
        if (!active) return;
        if (!notificationPermission.granted) {
          if (prayerAlarmNativeAvailable) await replaceNativePrayerAlarmSchedule([]);
          await replaceExpoPrayerAlarms([]);
          if (active) showNotice('Allow notifications to receive prayer reminders and prayer-time alerts.');
          return;
        }

        if (!prayerAlarmNativeAvailable) {
          setExactAlarmAllowed(false);
          await replaceExpoPrayerAlarms(events);
          if (active) {
            showNotice('Expo Go can show prayer alerts; automatic Azan playback and custom vibration require an Android development build.');
          }
          return;
        }

        const exactAlarmPermission = await Notifications.getExactAlarmPermissionsAsync();
        if (!active) return;
        setExactAlarmAllowed(exactAlarmPermission.granted);
        if (!exactAlarmPermission.granted) {
          await replaceNativePrayerAlarmSchedule([]);
          await replaceExpoPrayerAlarms(events);
          if (active) {
            showNotice('Allow exact alarms in Settings for on-time Azan playback. Notifications may be delayed until then.');
          }
          return;
        }

        await replaceExpoPrayerAlarms([]);
        await replaceNativePrayerAlarmSchedule(events);
      } catch (error) {
        console.error('Failed to schedule prayer reminders and Azan alerts.', error);
        if (active) showNotice('Prayer alerts could not be scheduled. Check notification and exact-alarm access.');
      }
    }

    const timer = setTimeout(() => {
      void reconcilePrayerAlarms();
    }, 500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [azanLoaded, azanSettings, calculationLoaded, calculationSettings, exactAlarmAllowed, foreground, locationLoaded, position]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !foreground || !prayerAlarmNativeAvailable) return;
    let active = true;
    try {
      setFullScreenAlarmAllowed(canUseFullScreenIntent());
      setAlarmOverAppsAllowed(canOpenAlarmOverApps());
    } catch (error) {
      console.error('Failed to check full-screen alarm access.', error);
    }
    Notifications.getExactAlarmPermissionsAsync()
      .then((permission) => {
        if (active) setExactAlarmAllowed(permission.granted);
      })
      .catch((error: unknown) => {
        console.error('Failed to check exact-alarm access.', error);
      });
    return () => {
      active = false;
    };
  }, [foreground]);

  useEffect(() => {
    let active = true;
    async function restoreLocation() {
      const version = locationSelectionVersion.current;
      try {
        const saved = await loadSavedLocation();
        if (!saved || !active || version !== locationSelectionVersion.current) return;
        setPosition(saved);
        setLatitudeInput(saved.latitude.toString());
        setLongitudeInput(saved.longitude.toString());
      } catch {
        if (active) showNotice('Your saved location could not be loaded.');
      } finally {
        if (active) setLocationLoaded(true);
      }
    }
    restoreLocation();
    loadAzanSettings()
      .then((settings) => {
        setAzanSettings(settings);
        setAzanLoaded(true);
      })
      .catch(() => setAzanLoaded(true));
    loadPrayerCalculationSettings()
      .then(setCalculationSettings)
      .catch((error: unknown) => {
        console.error('Failed to load prayer calculation settings.', error);
        showNotice('Prayer calculation settings could not be loaded.');
      })
      .finally(() => setCalculationLoaded(true));
    loadThemePreference()
      .then((mode) => {
        if (active) setThemeMode(mode);
      })
      .catch((error: unknown) => {
        console.error('Failed to load the saved theme preference.', error);
        if (active) showNotice('The saved appearance could not be loaded.');
      })
      .finally(() => {
        if (active) setThemeLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!themeLoaded) return;
    saveThemePreference(themeMode)
      .catch((error: unknown) => {
        console.error('Failed to save the theme preference.', error);
        showNotice('The appearance could not be saved on this device.');
      });
  }, [themeLoaded, themeMode]);

  useEffect(() => {
    if (!azanLoaded) return;
    saveAzanSettings(azanSettings).catch(() => {
      showNotice('Azan settings could not be saved.');
    });
  }, [azanLoaded, azanSettings]);

  useEffect(() => {
    if (!calculationLoaded) return;
    savePrayerCalculationSettings(calculationSettings).catch((error: unknown) => {
      console.error('Failed to save prayer calculation settings.', error);
      showNotice('Prayer calculation settings could not be saved.');
    });
  }, [calculationLoaded, calculationSettings]);

  useEffect(() => {
    let active = true;
    setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
      allowsRecording: false,
      shouldPlayInBackground: false,
    }).catch((error: unknown) => {
      console.error('Failed to initialize Azan preview audio mode.', error);
      if (active) showNotice('Azan previews could not be initialized on this device.');
    });

    return () => {
      active = false;
      azanPlayer.pause();
    };
  }, [azanPlayer]);

  useEffect(() => {
    if (tab !== 'Settings' || !foreground) stopAzanPreview();
  }, [tab, foreground]);

  const refreshOnOpen = useEffectEvent(() => { void useDeviceLocation(false); });
  useEffect(() => {
    if (foreground && locationLoaded && !splashVisible) refreshOnOpen();
  }, [foreground, locationLoaded, splashVisible]);

  useEffect(() => {
    if (!position?.timeZoneId) return;
    const today = startOfDay(dateInTimeZone(new Date(), position.timeZoneId));
    setSelectedDate(today);
    setCalendarMonth(today);
  }, [position?.timeZoneId]);

  useEffect(() => {
    if (tab !== 'Prayers' || !foreground) return;
    const update = () => setNow(new Date());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [tab, foreground]);

  useEffect(() => {
    if (tab !== 'Directions' || (!position && !physicalLocation) || !foreground) return;
    let active = true;
    let headingSubscription: Location.LocationSubscription | undefined;
    let positionSubscription: Location.LocationSubscription | undefined;
    setHeading(undefined);
    setHeadingAccuracy(undefined);
    Location.watchHeadingAsync((reading) => {
      if (!active) return;
      const usable = reading.trueHeading >= 0 && reading.accuracy > 0;
      setHeading(usable ? reading.trueHeading : undefined);
      setHeadingAccuracy(usable ? reading.accuracy : undefined);
    }).then((result) => {
      if (active) headingSubscription = result;
      else result.remove();
    }).catch(() => {
      if (active) {
        setHeading(undefined);
        setHeadingAccuracy(undefined);
      }
    });
    if (physicalLocation) {
      Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 25, timeInterval: 15000 },
        ({ coords }) => {
          if (active) setPhysicalLocation({ latitude: coords.latitude, longitude: coords.longitude });
        },
      ).then((result) => {
        if (active) positionSubscription = result;
        else result.remove();
      }).catch((error: unknown) => {
        console.error('Failed to watch the physical location for Qibla.', error);
        if (active) showNotice('Live location updates are unavailable; using the last device location.');
      });
    }
    return () => {
      active = false;
      headingSubscription?.remove();
      positionSubscription?.remove();
    };
  }, [tab, position, physicalLocation !== undefined, foreground]);

  async function useDeviceLocation(interactive: boolean) {
    if (locationRefreshInFlight.current) return;
    locationRefreshInFlight.current = true;
    const version = ++locationSelectionVersion.current;
    const saved = position;
    setLocating(true);
    try {
      const existing = await Location.getForegroundPermissionsAsync();
      const shouldRequest = interactive || (!saved && existing.status === 'undetermined');
      const permission = !existing.granted && existing.canAskAgain && shouldRequest
        ? await Location.requestForegroundPermissionsAsync()
        : existing;
      const keepManualPlace = !interactive && saved?.source === 'manual';
      if (!permission.granted && (!keepManualPlace || Platform.OS === 'android')) {
        if (interactive) showNotice('Allow location in system settings to use your device location.');
        return;
      }
      let updated: SavedLocation;
      if (keepManualPlace) {
        updated = saved;
      } else {
        if (!(await Location.hasServicesEnabledAsync())) {
          if (interactive) showNotice('Turn on location services and try again.');
          return;
        }
        const { coords } = await withLocationTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          12_000,
        );
        updated = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          timeZoneId: timeZoneForPosition(coords),
          accuracy: coords.accuracy ?? undefined,
          source: 'gps',
          updatedAt: new Date().toISOString(),
        };
      }
      if (version !== locationSelectionVersion.current) return;
      try {
        updated = await withLocationTimeout(addPlaceDetails(updated, keepManualPlace), 8_000);
      } catch {
        if (version !== locationSelectionVersion.current) return;
        if (saved) {
          if (interactive) showNotice('Location details could not be refreshed. Using your saved location.');
          return;
        }
        if (interactive) showNotice('Coordinates found, but the place name could not be resolved.');
      }
      if (version !== locationSelectionVersion.current) return;
      await saveLocation(updated);
      if (version !== locationSelectionVersion.current) return;
      setPosition(updated);
      setLatitudeInput(updated.latitude.toString());
      setLongitudeInput(updated.longitude.toString());
      setNow(new Date());
    } catch {
      if (interactive && version === locationSelectionVersion.current) {
        showNotice(saved
          ? 'Location could not be refreshed. Using your saved location.'
          : 'Location could not be updated. Check access and try again.');
      }
    } finally {
      locationRefreshInFlight.current = false;
      setLocating(false);
    }
  }

  async function useCurrentQiblaLocation() {
    setPhysicalLocationBusy(true);
    setPhysicalLocation(undefined);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        showNotice('Allow location access to use your current position for Qibla.');
        return;
      }
      if (!(await Location.hasServicesEnabledAsync())) {
        showNotice('Turn on location services to find Qibla from your current position.');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setPhysicalLocation({ latitude: coords.latitude, longitude: coords.longitude });
      showNotice('Qibla is using your current device location.');
    } catch (error) {
      console.error('Failed to get the current Qibla location.', error);
      showNotice('Current location could not be found. The saved prayer location remains available.');
    } finally {
      setPhysicalLocationBusy(false);
    }
  }

  async function saveManualLocation() {
    const latitude = Number(latitudeInput);
    const longitude = Number(longitudeInput);
    if (!latitudeInput.trim() || !longitudeInput.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      showNotice('Enter a latitude from -90 to 90 and longitude from -180 to 180.');
      return;
    }
    locationSelectionVersion.current++;
    let updated: SavedLocation = {
      latitude,
      longitude,
      timeZoneId: timeZoneForPosition({ latitude, longitude }),
      source: 'manual',
      updatedAt: new Date().toISOString(),
    };
    try {
      updated = await addPlaceDetails(updated);
    } catch {
      showNotice('Coordinates saved, but the place name could not be resolved.');
    }
    setPosition(updated);
    try {
      await saveLocation(updated);
      if (updated.placeName) showNotice('Manual location saved.');
    } catch {
      showNotice('Manual location could not be saved on this device.');
    }
  }

  useEffect(() => {
    const query = citySearchQuery.trim();
    if (tab !== 'Settings' || settingsSection !== 'location' || query.length < 3) {
      setCitySearching(false);
      return;
    }
    let active = true;

    async function loadSuggestions() {
      setCitySearching(true);
      try {
        const results = await searchCityLocations(query);
        if (!active) return;
        if (results === null) {
          showNotice('Allow location access in Android settings to search for a city, or enter coordinates below.');
          return;
        }
        setCitySearchResults(results);
        if (results.length === 0) {
          showNotice('No matching places found. Try adding the country or region.');
        }
      } catch (error) {
        if (!active) return;
        console.error('Failed to search for a city location.', error);
        showNotice('City lookup is unavailable. Check your connection or enter coordinates below.');
      } finally {
        if (active) setCitySearching(false);
      }
    }
    const timer = setTimeout(() => void loadSuggestions(), 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [citySearchQuery, settingsSection, showNotice, tab]);

  const revealCitySearch = useCallback(() => {
    if (!citySearchFocused.current || !Keyboard.isVisible()) return;
    requestAnimationFrame(() => {
      const scrollView = screenScroll.current;
      const section = citySearchSection.current;
      if (!scrollView || !section || !citySearchFocused.current || !Keyboard.isVisible()) return;

      scrollView.getNativeScrollRef()?.measureInWindow((_x, viewportTop, _width, viewportHeight) => {
        section.measureInWindow((_left, sectionTop, _sectionWidth, sectionHeight) => {
          if (!citySearchFocused.current || !Keyboard.isVisible()) return;
          const keyboardTop = Keyboard.metrics()?.screenY ?? Infinity;
          const viewportBottom = Math.min(viewportTop + viewportHeight, keyboardTop);
          const topOffset = sectionTop - viewportTop - 8;
          const bottomOverflow = sectionTop + sectionHeight - viewportBottom + 8;
          // Keep the input visible even if the entire list cannot fit above the keyboard.
          const scrollDelta = topOffset < 0 ? topOffset : Math.min(topOffset, Math.max(0, bottomOverflow));
          if (Math.abs(scrollDelta) > 1) {
            scrollView.scrollTo({ y: Math.max(0, screenScrollY.current + scrollDelta), animated: false });
          }
        });
      });
    });
  }, []);

  useEffect(() => {
    if (tab !== 'Settings') return;
    const opened = Keyboard.addListener('keyboardDidShow', () => {
      setSettingsKeyboardVisible(true);
      revealCitySearch();
    });
    const closed = Keyboard.addListener('keyboardDidHide', () => setSettingsKeyboardVisible(false));
    return () => {
      opened.remove();
      closed.remove();
      setSettingsKeyboardVisible(false);
    };
  }, [revealCitySearch, tab]);

  async function selectCityLocation(location: SavedLocation) {
    const version = ++locationSelectionVersion.current;
    Keyboard.dismiss();
    setPosition(location);
    setLatitudeInput(location.latitude.toString());
    setLongitudeInput(location.longitude.toString());
    setCitySearchResults([]);
    setCitySearchQuery('');
    try {
      const named = location.area ? location : await addPlaceDetails(location, true).catch(() => location);
      if (version !== locationSelectionVersion.current) return;
      setPosition((current) => current === location ? named : current);
      await saveLocation(named);
      showNotice('City location saved.');
    } catch (error) {
      console.error('Failed to save the selected city location.', error);
      showNotice('City location could not be saved on this device.');
    }
  }

  async function removeSavedLocation() {
    locationSelectionVersion.current++;
    await clearLocation();
    setPosition(undefined);
    setLatitudeInput('');
    setLongitudeInput('');
    showNotice('Saved location cleared.');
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

  function setAllAzansEnabled(enabled: boolean) {
    if (!enabled) stopAzanPreview();
    setAzanSettings((current) => {
      const updated = { ...current };
      for (const prayer of prayerOptions) {
        updated[prayer] = { ...current[prayer], enabled };
      }
      return updated;
    });
  }

  function updatePrayerAdjustment(prayer: PrayerKey, offset: number) {
    setCalculationSettings((current) => ({
      ...current,
      adjustments: { ...current.adjustments, [prayer]: offset },
    }));
  }

  function previewVibrationPattern(patternId: AzanVibrationPatternId) {
    try {
      Vibration.vibrate(getVibrationPattern(patternId));
    } catch (error) {
      console.error('Failed to preview the selected vibration pattern.', error);
      showNotice('The vibration preview could not be played on this device.');
    }
  }

  async function getNotificationPermission() {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || notificationPermissionRequested.current) return current;
    if (notificationPermissionRequest.current) return notificationPermissionRequest.current;

    notificationPermissionRequested.current = true;
    const request = Notifications.requestPermissionsAsync();
    notificationPermissionRequest.current = request;
    try {
      return await request;
    } finally {
      notificationPermissionRequest.current = null;
    }
  }

  async function requestExactAlarmAccess() {
    try {
      const permission = await Notifications.requestExactAlarmPermissionsAsync();
      setExactAlarmAllowed(permission.granted);
      showNotice(permission.granted
        ? ''
        : 'Exact alarm access is needed for on-time Azan playback.');
    } catch (error) {
      console.error('Failed to request exact-alarm access.', error);
      showNotice('Exact alarm access could not be opened. Check Android app settings.');
    }
  }

  function requestFullScreenAlarmAccess() {
    try {
      requestFullScreenIntentAccess();
    } catch (error) {
      console.error('Failed to open full-screen alarm access settings.', error);
      showNotice('Full-screen alarm settings could not be opened. Check Android app settings.');
    }
  }

  function openAlarmOverAppsSettings() {
    try {
      requestAlarmOverAppsAccess();
    } catch (error) {
      console.error('Failed to open alarm display settings.', error);
      showNotice('Open Android Settings and look for Display over other apps.');
    }
  }

  function stopAzanPreview() {
    if (!activeAzanPreview.current) return;
    activeAzanPreview.current = null;
    azanPlayer.pause();
  }

  function playAzanPreview(prayer: PrayerKey, presetId: AzanPresetId, volume: number) {
    try {
      azanPlayer.pause();
      azanPlayer.replace(AZAN_AUDIO_SOURCES[presetId]);
      azanPlayer.volume = volume / 100;
      activeAzanPreview.current = { prayer, presetId };
      azanPlayer.play();
    } catch (error) {
      console.error('Failed to play the selected Azan preview.', error);
      activeAzanPreview.current = null;
      showNotice('The Azan preview could not be played on this device.');
    }
  }

  function previewAzanAtVolume(prayer: PrayerKey, presetId: AzanPresetId, volume: number) {
    const activePreview = activeAzanPreview.current;
    if (activePreview?.prayer === prayer && activePreview.presetId === presetId && azanPlayer.playing) {
      try {
        azanPlayer.volume = volume / 100;
      } catch (error) {
        console.error('Failed to adjust the Azan preview volume.', error);
        showNotice('The Azan preview volume could not be adjusted.');
      }
      return;
    }

    playAzanPreview(prayer, presetId, volume);
  }

  function moveSelectedDate(days: number) {
    const nextDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate() + days);
    setSelectedDate(nextDate);
    setCalendarMonth(startOfDay(nextDate));
  }

  function selectCalendarDate(date: Date) {
    setSelectedDate(startOfDay(date));
    setCalendarMonth(startOfDay(date));
    setCalendarVisible(false);
  }

  const selectedYear = selectedDate.getFullYear();
  const selectedMonth = selectedDate.getMonth();
  const selectedDay = selectedDate.getDate();
  const locationUpdatedAt = position ? Date.parse(position.updatedAt) : Number.NaN;
  const locationIsStale = position?.source === 'gps'
    && Number.isFinite(locationUpdatedAt)
    && Date.now() - locationUpdatedAt > 24 * 60 * 60 * 1000;
  const locationToday = position?.timeZoneId
    ? dateInTimeZone(now, position.timeZoneId)
    : startOfDay(now);
  const locationTodayKey = `${locationToday.getFullYear()}-${locationToday.getMonth()}-${locationToday.getDate()}`;
  // The date label changes at midnight in the prayer location, independently of the schedule picker.
  const todayHijri = useMemo(() => formatPrayerHijriDate(now, position?.timeZoneId),
    [locationTodayKey, position?.timeZoneId]);
  useEffect(() => {
    if (!position?.timeZoneId) return;
    if (previousLocationTodayKey.current && previousLocationTodayKey.current !== locationTodayKey) {
      const [year, month, day] = previousLocationTodayKey.current.split('-').map(Number);
      const previousToday = new Date(year, month, day, 12);
      if (sameDay(selectedDate, previousToday)) {
        const today = startOfDay(locationToday);
        setSelectedDate(today);
        setCalendarMonth(today);
      }
    }
    previousLocationTodayKey.current = locationTodayKey;
  }, [locationTodayKey, position?.timeZoneId, selectedDate]);
  const selectedAzanSetting = azanSettings[selectedPrayer];
  const enabledAzanCount = prayerOptions.filter((prayer) => azanSettings[prayer].enabled).length;
  const selectedAzanPreset = AZAN_PRESETS.find((preset) => preset.id === selectedAzanSetting.presetId) ?? AZAN_PRESETS[0];
  const selectedPrayers = useMemo(() => position
    ? dailyPrayers(position, selectedDate, calculationSettings)
    : [], [calculationSettings, position, selectedDate, selectedYear, selectedMonth, selectedDay]);
  const currentPrayerDays = useMemo(() => {
    if (!position) return [];
    const today = position.timeZoneId ? dateInTimeZone(now, position.timeZoneId) : startOfDay(now);
    return [
      dailyPrayers(position, addCalendarDays(today, -1), calculationSettings),
      dailyPrayers(position, today, calculationSettings),
      dailyPrayers(position, addCalendarDays(today, 1), calculationSettings),
    ];
  }, [calculationSettings, position, locationTodayKey]);
  const prayerSchedule = currentPrayerDays.flat().filter((prayer) => prayer.hasAzan);
  const upcomingPrayer = prayerSchedule.find((prayer) => prayer.time > now);
  const previousPrayer = prayerSchedule.reduce<
    (typeof prayerSchedule)[number] | undefined
  >((previous, prayer) => prayer.time <= now ? prayer : previous, undefined);
  const viewingToday = sameDay(selectedDate, locationToday);
  const nextOnSelectedDate = viewingToday ? upcomingPrayer : undefined;
  const countdownProgressValue = upcomingPrayer && previousPrayer
    && upcomingPrayer.time > previousPrayer.time
    ? Math.max(0, Math.min(
        1,
        (now.getTime() - previousPrayer.time.getTime())
          / (upcomingPrayer.time.getTime() - previousPrayer.time.getTime()),
      ))
    : 0;
  const calendarYear = calendarMonth.getFullYear();
  const calendarMonthIndex = calendarMonth.getMonth();
  const calendarFirstWeekday = new Date(calendarYear, calendarMonthIndex, 1).getDay();
  const calendarDays = new Date(calendarYear, calendarMonthIndex + 1, 0).getDate();
  const calendarCells: Array<number | undefined> = [
    ...Array.from({ length: calendarFirstWeekday }, () => undefined),
    ...Array.from({ length: calendarDays }, (_, index) => index + 1),
  ];
  while (calendarCells.length % 7 !== 0) calendarCells.push(undefined);
  useEffect(() => {
    const animation = Animated.timing(countdownProgress, {
      toValue: countdownProgressValue,
      duration: 900,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [countdownProgress, countdownProgressValue]);
  const countdownProgressWidth = countdownProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  const turnMessage = turnDegrees === undefined
    ? 'Align the N marker with true north'
    : qiblaAligned
      ? 'Qibla aligned'
      : `Turn ${turnDegrees > 0 ? 'right' : 'left'} ${Math.round(Math.abs(turnDegrees))}°`;
  const directionHintMessage = heading === undefined
    ? 'Live heading is unavailable. Hold the phone flat and align N with true north.'
    : headingAccuracy !== undefined && headingAccuracy < 3
      ? 'Compass accuracy is limited. Hold the phone flat and move away from magnetic sources to recalibrate.'
      : (qiblaDistanceMeters ?? Infinity) < 500
        ? 'You are close to the Kaaba. Small GPS errors can noticeably change the bearing.'
        : qiblaAligned
          ? 'You are facing the Qibla. Keep facing this direction for prayer.'
          : 'Hold your phone flat. The arrow points toward the Kaaba marker.';
  const alignmentScale = alignmentPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.55],
  });
  const alignmentOpacity = alignmentPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0],
  });
  const markerScale = alignmentPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });
  const compassRotation = compassNeedleRotation.interpolate({
    inputRange: [-360, 0, 360],
    outputRange: ['-360deg', '0deg', '360deg'],
    extrapolate: 'extend',
  });
  const compassFaceColor = compassColorProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.compassFace, colors.compassFaceAligned],
  });
  const compassBorderColor = compassColorProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.compassBorder, colors.compassBorderAligned],
  });
  const compassInnerColor = compassColorProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.compassInner, colors.compassInnerAligned],
  });
  const markerCounterRotation = compassNeedleRotation.interpolate({
    inputRange: [-360, 0, 360],
    outputRange: ['360deg', '0deg', '-360deg'],
    extrapolate: 'extend',
  });
  const cardinalRotation = compassCardinalRotation.interpolate({
    inputRange: [-360, 0, 360],
    outputRange: ['-360deg', '0deg', '360deg'],
    extrapolate: 'extend',
  });
  const cardinalCounterRotation = compassCardinalRotation.interpolate({
    inputRange: [-360, 0, 360],
    outputRange: ['360deg', '0deg', '-360deg'],
    extrapolate: 'extend',
  });
  const locationFlag = countryFlag(position?.countryCode);
  const prayerLocationName = position ? position.placeName || position.country || 'Saved location' : 'Set location';
  const settingsSummaries: Record<SettingsSection, string> = {
    location: position ? prayerLocationName : 'Use GPS, search for a city, or enter coordinates',
    azan: 'Alerts, reciters, reminders, and vibration',
    calculation: `${calculationMethodLabel} · ${calculationSettings.asrMethod === 'hanafi' ? 'Hanafi' : 'Standard'} Asr`,
    widgets: 'Prayer curves, countdown, clock, and weather',
    about: `Version ${appConfig.expo.version} · Developer and privacy`,
  };
  const prayerLocationSubtitle = [position?.area, position?.country]
    .filter((name) => name && name !== position?.placeName)
    .join(', ');
  const locationDetails = position ? (
    <>
      <View style={styles.placeHeader}>
        <View style={styles.placeInfo}>
          <Text style={styles.placeName}>{position.placeName ?? 'Location name unavailable'}</Text>
          {!!position.country && <Text style={styles.countryName}>{position.country}</Text>}
        </View>
        {locationFlag ? (
          <Text style={styles.countryFlag}>{locationFlag}</Text>
        ) : (
          <MaterialCommunityIcons name="flag-outline" size={28} color={colors.iconMuted} />
        )}
      </View>
      <View style={styles.coordinateRow}>
        <MaterialCommunityIcons name="map-marker-outline" size={15} color={colors.iconMuted} />
        <Text style={styles.coordinates}>
          Lat {position.latitude.toFixed(5)}  ·  Lon {position.longitude.toFixed(5)}
        </Text>
      </View>
      <View style={styles.settingsLocationFooter}>
        <Text style={[styles.locationTimeZone, styles.settingsLocationTimeZone]}>{position.timeZoneId}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh location"
          accessibilityHint="Use your device’s current location for prayer times"
          accessibilityState={{ busy: locating, disabled: locating }}
          disabled={locating}
          onPress={() => void useDeviceLocation(true)}
          hitSlop={8}
          style={styles.settingsLocationRefresh}
        >
          {locating
            ? <ActivityIndicator size="small" color={colors.accent} />
            : <MaterialCommunityIcons name="refresh" size={16} color={colors.accent} />}
        </Pressable>
      </View>
    </>
  ) : null;

  const requestHomeWidget = (type: 'curve' | 'countdown' | 'clock' | 'weather') => {
    if (!prayerAlarmNativeAvailable) {
      showNotice('Install the Android development build to add a home-screen widget.');
      return;
    }
    try {
      const widgets = {
        curve: { title: 'Prayer Day Curve', pin: () => requestPrayerWidgetPin(false) },
        countdown: { title: 'Prayer Countdown', pin: () => requestPrayerCountdownWidgetPin(false) },
        clock: { title: 'Prayer Clock & Curve', pin: requestPrayerLiveClockWidgetPin },
        weather: { title: 'Prayer Clock & Weather', pin: requestPrayerWeatherWidgetPin },
      };
      const { title, pin } = widgets[type];
      const requested = pin();
      showNotice(requested
        ? `Confirm adding ${title} to your home screen.`
        : `If the prompt did not appear, add ${title} from your launcher’s Widgets list.`);
    } catch (error) {
      console.error(`Failed to request the ${type} widget pin prompt.`, error);
      showNotice('The widget could not be added. Try it from your launcher’s Widgets list.');
    }
  };

  const brandHeader = (
    <>
        <View style={styles.brandRow}>
          <View style={styles.brandIdentity}>
            <Image
              source={require('./M3_Muslim.png')}
              style={{ width: 42, height: 42, borderRadius: 10 }}
              accessible={false}
            />
            <View>
              <Text style={styles.brand}>M3 Muslim</Text>
              <Text style={styles.brandCaption}>PRAYER · QURAN · QIBLA</Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={themeMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            accessibilityState={{ disabled: !themeLoaded }}
            disabled={!themeLoaded}
            onPress={() => setThemeMode((mode) => mode === 'dark' ? 'light' : 'dark')}
            style={[styles.themeToggle, !themeLoaded && styles.themeToggleDisabled]}
            hitSlop={8}
          >
            <Animated.View
              style={{
                opacity: themeIconOpacity,
                transform: [{ rotate: themeIconRotation }, { scale: themeIconScale }],
              }}
            >
              <MaterialCommunityIcons
                name={themeMode === 'dark' ? 'weather-night' : 'white-balance-sunny'}
                size={21}
                color={colors.accent}
              />
            </Animated.View>
          </Pressable>
        </View>
    </>
  );

  const navigationVisible = tab !== 'Settings' || !settingsKeyboardVisible;
  const navigationClearance = navigationVisible ? navigationHeight + FLOATING_NAV_GAP * 2 : 0;
  const screenTransitionStyle = {
    opacity: screenContentOpacity,
    transform: [{ translateY: screenOffset }],
  };

  return (
    <View style={styles.appRoot}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, pageGradients.dark]} />
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, pageGradients.light, { opacity: themeBackgroundProgress }]}
      />
      <SafeAreaView
        style={styles.page}
        onTouchStart={stopAzanPreview}
      >
        <StatusBar barStyle={splashVisible || themeMode === 'dark' ? 'light-content' : 'dark-content'} />
      {tab === 'Quran' ? (
        <Animated.View style={[styles.screenMotion, screenTransitionStyle]}>
          <QuranScreen theme={themeMode} accentColor={colors.accent} bottomClearance={navigationClearance}
            cardColors={styles.card} onNotice={showNotice}
            header={<View style={styles.quranBrandHeader}>{brandHeader}</View>} />
        </Animated.View>
      ) : (
      <Animated.ScrollView
        ref={screenScroll}
        style={[styles.screenMotion, screenTransitionStyle]}
        contentContainerStyle={[styles.content, { paddingBottom: 28 + navigationClearance }]}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios' && tab === 'Settings'}
        onLayout={revealCitySearch}
        onScroll={(event) => { screenScrollY.current = event.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
      >
        {brandHeader}
        <View style={styles.pageTitleRow}>
          {tab === 'Settings' && settingsSection ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Back to settings"
              onPress={() => openSettingsSection()} style={styles.settingsBackButton}>
              <MaterialCommunityIcons name="arrow-left" size={22} color={colors.accent} />
            </Pressable>
          ) : tab === 'Prayers'
            ? <FontAwesome6 accessible={false} name="person-praying" size={22} color={colors.accent} />
            : <MaterialCommunityIcons
                name={tab === 'Directions' ? 'compass-outline' : 'cog-outline'}
                accessible={false}
                size={22}
                color={colors.accent}
              />}
          <Text accessibilityRole="header" style={styles.title}>
            {tab === 'Directions' ? 'Qibla Direction' : tab}
          </Text>
          {tab === 'Prayers' && (
            <Text style={styles.prayersHijriDate}>{todayHijri}</Text>
          )}
        </View>
        {tab === 'Prayers' && (
          <View style={styles.locationCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={[prayerLocationName, prayerLocationSubtitle].filter(Boolean).join(', ')}
              accessibilityHint={position ? 'Refresh from your current device location' : 'Use your current location'}
              accessibilityState={{ busy: locating, disabled: locating || !locationLoaded }}
              disabled={locating || !locationLoaded}
              onPress={() => void useDeviceLocation(true)}
              style={styles.prayerLocationRow}
            >
              <View style={styles.prayerLocationDetails}>
                <Text style={styles.label} numberOfLines={1}>
                  {prayerLocationName}
                </Text>
                {!!prayerLocationSubtitle && (
                  <Text style={styles.locationTimeZone} numberOfLines={1}>{prayerLocationSubtitle}</Text>
                )}
              </View>
              <View style={styles.prayerLocationAccessory} accessible={false}>
                {locationFlag ? (
                  <Text style={styles.prayerLocationFlag}>{locationFlag}</Text>
                ) : locating ? <ActivityIndicator size="small" color={colors.accent} /> : !position ? (
                  <MaterialCommunityIcons name="crosshairs-gps" size={22} color={colors.accent} />
                ) : null}
              </View>
            </Pressable>
          </View>
        )}
        {tab === 'Settings' && (
          <View style={styles.settingsPanel}>
            {!settingsSection && (
              <View style={[styles.card, styles.settingsMenu]}>
                {settingsSections.map(({ id, title, icon }, index) => (
                  <Pressable key={id} accessibilityRole="button"
                    onPress={() => openSettingsSection(id)}
                    style={[styles.settingsMenuRow, index > 0 && styles.settingsMenuDivider]}>
                    <View style={styles.sectionIcon}>
                      <MaterialCommunityIcons accessible={false} name={icon} size={20} color={colors.accent} />
                    </View>
                    <View style={styles.sectionTitleBlock}>
                      <Text style={styles.label}>{title}</Text>
                      <Text style={styles.sectionDescription}>{settingsSummaries[id]}</Text>
                    </View>
                    <MaterialCommunityIcons accessible={false} name="chevron-right" size={21} color={colors.iconMuted} />
                  </Pressable>
                ))}
              </View>
            )}
            {settingsSection === 'location' && (
              <View style={styles.card}>
                <View style={styles.sectionHeading}>
                  <View style={styles.sectionIcon}>
                    <MaterialCommunityIcons name="map-marker-radius-outline" size={20} color={colors.accent} />
                  </View>
                  <View style={styles.sectionTitleBlock}>
                    <Text style={styles.label}>Location</Text>
                    <Text style={styles.sectionDescription}>Choose the place used for prayer times.</Text>
                  </View>
                </View>
                {position ? (
                  <>
                    <View style={styles.settingsLocationSummary}>{locationDetails}</View>
                    <View style={styles.locationMeta}>
                      <MaterialCommunityIcons name="clock-outline" size={15} color={colors.muted} />
                      <Text style={styles.locationMetaText}>
                        Updated {new Date(position.updatedAt).toLocaleString([], { hour12: true })}
                        {position.source === 'gps' && position.accuracy != null
                          ? ` · ±${Math.round(position.accuracy)} m`
                          : ''}
                      </Text>
                    </View>
                    {locationIsStale && (
                      <Text style={styles.locationMessage}>
                        This GPS location is over 24 hours old. Refresh it when you have a connection.
                      </Text>
                    )}
                  </>
                ) : (
                  <View style={styles.locationEmpty}>
                    <MaterialCommunityIcons name="map-marker-off-outline" size={22} color={colors.muted} />
                    <Text style={styles.muted}>No saved location yet.</Text>
                  </View>
                )}
                <View style={styles.sectionDivider} />
                <Text style={styles.fieldSectionTitle}>Search for a city</Text>
                <View ref={citySearchSection} collapsable={false} onLayout={revealCitySearch} style={styles.citySearchSection}>
                  <TextInput
                    value={citySearchQuery}
                    onChangeText={(query) => {
                      setCitySearchQuery(query);
                      setCitySearchResults([]);
                      setCitySearching(false);
                    }}
                    onFocus={() => {
                      citySearchFocused.current = true;
                      revealCitySearch();
                    }}
                    onBlur={() => { citySearchFocused.current = false; }}
                    returnKeyType="search"
                    placeholder="Type a city, region, or address"
                    placeholderTextColor={colors.iconMuted}
                    keyboardAppearance={themeMode}
                    accessibilityLabel="Search for a city"
                    style={[styles.input, styles.citySearchInput]}
                  />
                  {citySearching && (
                    <Text accessibilityLiveRegion="polite" style={styles.sectionDescription}>Searching…</Text>
                  )}
                  {citySearchResults.length > 0 && (
                    <View style={styles.dropdown}>
                      {citySearchResults.map((result, index) => (
                        <Pressable
                          accessibilityRole="button"
                          key={`${result.latitude}:${result.longitude}`}
                          onPress={() => void selectCityLocation(result)}
                          style={[styles.dropdownOption, index > 0 && styles.dropdownDivider]}
                        >
                          <Text style={styles.cityResultName}>
                            {result.placeName}{result.country ? `, ${result.country}` : ''}
                          </Text>
                          <Text style={styles.cityResultZone}>
                            {result.timeZoneId} · {result.latitude.toFixed(3)}, {result.longitude.toFixed(3)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
                <View style={styles.sectionDivider} />
                <Text style={styles.fieldSectionTitle}>Set location manually</Text>
                <View style={styles.inputs}>
                  <View style={styles.inputField}>
                    <Text style={styles.inputLabel}>Latitude</Text>
                    <TextInput
                      value={latitudeInput}
                      onChangeText={setLatitudeInput}
                      keyboardType="decimal-pad"
                      placeholder="e.g. 6.9271"
                      placeholderTextColor={colors.iconMuted}
                      keyboardAppearance={themeMode}
                      accessibilityLabel="Latitude"
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.inputField}>
                    <Text style={styles.inputLabel}>Longitude</Text>
                    <TextInput
                      value={longitudeInput}
                      onChangeText={setLongitudeInput}
                      keyboardType="decimal-pad"
                      placeholder="e.g. 79.8612"
                      placeholderTextColor={colors.iconMuted}
                      keyboardAppearance={themeMode}
                      accessibilityLabel="Longitude"
                      style={styles.input}
                    />
                  </View>
                </View>
                <Pressable accessibilityRole="button" onPress={saveManualLocation} style={styles.button}>
                  <MaterialCommunityIcons name="content-save-outline" size={18} color="#fff" />
                  <Text style={styles.buttonText}>Save manual location</Text>
                </Pressable>
                {position && (
                  <Pressable accessibilityRole="button" onPress={removeSavedLocation} style={styles.clearLocationButton}>
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.danger} />
                    <Text style={styles.dangerLink}>Clear saved location</Text>
                  </Pressable>
                )}
              </View>
            )}
            {settingsSection === 'azan' && (
              <View style={styles.card}>
                <View style={styles.sectionHeading}>
                  <View style={styles.sectionIcon}>
                    <MaterialCommunityIcons name="volume-high" size={20} color={colors.accent} />
                  </View>
                  <View style={styles.sectionTitleBlock}>
                    <Text style={styles.label}>Azan preferences</Text>
                    <Text style={styles.sectionDescription}>Choose an Azan type and volume for each prayer.</Text>
                  </View>
                </View>
                <View style={styles.reminderSettingRow}>
                  <View style={styles.sectionTitleBlock}>
                    <Text style={styles.label}>All azans</Text>
                    <Text style={styles.sectionDescription}>{enabledAzanCount} of {prayerOptions.length} prayers enabled</Text>
                  </View>
                  <Switch value={enabledAzanCount > 0} disabled={!azanLoaded} onValueChange={setAllAzansEnabled}
                    accessibilityLabel="All prayer azans"
                    accessibilityHint={enabledAzanCount > 0 ? 'Turn off azan for all five prayers' : 'Turn on azan for all five prayers'}
                    trackColor={{ false: themeMode === 'dark' ? '#3A443D' : '#d8e2d9', true: themeMode === 'dark' ? '#246D4C' : '#76a883' }}
                    thumbColor={enabledAzanCount > 0 ? colors.accent : '#fff'}
                    ios_backgroundColor={themeMode === 'dark' ? '#3A443D' : '#d8e2d9'} />
                </View>
                <View style={styles.alertAccessCard}>
                  <MaterialCommunityIcons
                    name={prayerAlarmNativeAvailable && exactAlarmAllowed && fullScreenAlarmAllowed
                      ? 'check-circle-outline'
                      : 'alarm'}
                    size={21}
                    color={prayerAlarmNativeAvailable && exactAlarmAllowed && fullScreenAlarmAllowed
                      ? colors.accent
                      : colors.warning}
                  />
                  <View style={styles.alertAccessCopy}>
                    <Text style={styles.alertAccessTitle}>
                      {prayerAlarmNativeAvailable && exactAlarmAllowed && fullScreenAlarmAllowed
                        ? 'Scheduled Azan alerts are ready'
                        : 'Background Azan alerts'}
                    </Text>
                    <Text style={styles.alertAccessDescription}>
                      {!prayerAlarmNativeAvailable
                        ? 'Expo Go can show reminders, but automatic Azan playback and custom vibration require an Android development build.'
                        : !exactAlarmAllowed
                          ? 'Allow exact alarms so Android can start Azan on time.'
                          : !fullScreenAlarmAllowed
                            ? 'Allow full-screen alarms so the Azan screen opens even when your phone is locked.'
                            : 'Reminders and Azan are scheduled for enabled prayers.'}
                    </Text>
                    {prayerAlarmNativeAvailable && !exactAlarmAllowed && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={requestExactAlarmAccess}
                        style={styles.exactAlarmButton}
                      >
                        <Text style={styles.exactAlarmButtonText}>Allow exact alarms</Text>
                      </Pressable>
                    )}
                    {prayerAlarmNativeAvailable && exactAlarmAllowed && !fullScreenAlarmAllowed && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={requestFullScreenAlarmAccess}
                        style={styles.exactAlarmButton}
                      >
                        <Text style={styles.exactAlarmButtonText}>Allow full-screen alarms</Text>
                      </Pressable>
                    )}
                    {alarmOverAppsAccessAvailable && Platform.OS === 'android' && Number(Platform.Version) >= 29 && (
                      <>
                        <Text style={styles.alertAccessDescription}>
                          {alarmOverAppsAllowed
                            ? 'The alarm screen can open while you use another app.'
                            : 'Allow M3 Muslim to display over other apps to open the alarm screen while your phone is unlocked.'}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={openAlarmOverAppsSettings}
                          style={styles.exactAlarmButton}
                        >
                          <Text style={styles.exactAlarmButtonText}>
                            {alarmOverAppsAllowed ? 'Manage display over apps' : 'Allow display over apps'}
                          </Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                </View>
                <View style={styles.prayerSelector}>
                  {prayerOptions.map((prayer) => {
                    const selected = selectedPrayer === prayer;
                    return (
                      <Pressable
                        key={prayer}
                        accessibilityRole="button"
                        accessibilityLabel={`Select ${prayer} Azan settings`}
                        accessibilityState={{ selected }}
                        onPress={() => setSelectedPrayer(prayer)}
                        style={styles.prayerSelectorItem}
                      >
                        <MaterialCommunityIcons
                          name={prayerIcons[prayer]}
                          size={selected ? 32 : 22}
                          color={selected ? colors.accent : colors.muted}
                        />
                        <Text style={[styles.prayerSelectorLabel, selected && styles.prayerSelectorLabelSelected]}>
                          {prayer}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={styles.azanSettingCard}>
                  <View style={styles.azanHeader}>
                    <View style={styles.azanHeaderInfo}>
                      <Text style={styles.label}>{selectedPrayer}</Text>
                      <View style={[
                        styles.azanStatus,
                        selectedAzanSetting.enabled ? styles.azanStatusOn : styles.azanStatusOff,
                      ]}>
                        <Text style={[
                          styles.azanStatusText,
                          selectedAzanSetting.enabled ? styles.azanStatusTextOn : styles.azanStatusTextOff,
                        ]}>
                          {selectedAzanSetting.enabled ? 'Azan on' : 'Azan off'}
                        </Text>
                      </View>
                    </View>
                    <Switch
                      value={selectedAzanSetting.enabled}
                      onValueChange={(enabled) => {
                        if (!enabled && activeAzanPreview.current?.prayer === selectedPrayer) stopAzanPreview();
                        updateAzanSetting(selectedPrayer, { enabled });
                      }}
                      accessibilityLabel={`Enable Azan for ${selectedPrayer}`}
                      trackColor={{
                        false: themeMode === 'dark' ? '#3A443D' : '#d8e2d9',
                        true: themeMode === 'dark' ? '#246D4C' : '#76a883',
                      }}
                      thumbColor={selectedAzanSetting.enabled ? colors.accent : '#fff'}
                      ios_backgroundColor={themeMode === 'dark' ? '#3A443D' : '#d8e2d9'}
                    />
                  </View>
                  <Text style={styles.fieldSectionTitle}>Azan type · {selectedAzanPreset.name}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetList}>
                    {AZAN_PRESETS.map((preset) => (
                      <Pressable
                        key={preset.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: selectedAzanSetting.presetId === preset.id }}
                        onPress={() => {
                          updateAzanSetting(selectedPrayer, { presetId: preset.id });
                          playAzanPreview(selectedPrayer, preset.id, selectedAzanSetting.volume);
                        }}
                        style={[styles.preset, selectedAzanSetting.presetId === preset.id && styles.presetSelected]}
                      >
                        <Text style={styles.presetName}>{preset.name}</Text>
                        <Text style={styles.presetDescription}>{preset.description}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <View style={styles.volumeHeading}>
                    <View style={styles.volumeLabel}>
                      <MaterialCommunityIcons name="volume-medium" size={17} color={colors.iconMuted} />
                      <Text style={styles.fieldSectionTitle}>Volume</Text>
                    </View>
                    <Text style={styles.volumeValue}>{selectedAzanSetting.volume}%</Text>
                  </View>
                  <View onTouchStart={(event) => event.stopPropagation()}>
                    <Slider
                      value={selectedAzanSetting.volume}
                      minimumValue={0}
                      maximumValue={100}
                      step={1}
                      minimumTrackTintColor={colors.accent}
                      maximumTrackTintColor={themeMode === 'dark' ? '#3A4740' : '#b7cabc'}
                      thumbTintColor={colors.accent}
                      disabled={!selectedAzanSetting.enabled}
                      accessibilityLabel={`${selectedPrayer} Azan volume`}
                      onValueChange={(volume) => {
                        const nextVolume = Math.round(volume);
                        updateAzanSetting(selectedPrayer, { volume: nextVolume });
                        previewAzanAtVolume(selectedPrayer, selectedAzanSetting.presetId, nextVolume);
                      }}
                      onSlidingComplete={(volume) => {
                        const finalVolume = Math.round(volume);
                        updateAzanSetting(selectedPrayer, { volume: finalVolume });
                        previewAzanAtVolume(selectedPrayer, selectedAzanSetting.presetId, finalVolume);
                      }}
                    />
                  </View>
                  <View style={styles.prayerAlertSettings}>
                    <View style={styles.reminderSettingRow}>
                      <View style={styles.reminderCopy}>
                        <Text style={styles.fieldSectionTitle}>Reminder before Azan</Text>
                        <Text style={styles.sectionDescription}>Send an advance reminder for this prayer.</Text>
                      </View>
                      <Switch
                        value={selectedAzanSetting.reminderEnabled}
                        onValueChange={(reminderEnabled) => updateAzanSetting(selectedPrayer, { reminderEnabled })}
                        accessibilityLabel={`Reminder before ${selectedPrayer}`}
                        trackColor={{
                          false: themeMode === 'dark' ? '#3A443D' : '#d8e2d9',
                          true: themeMode === 'dark' ? '#246D4C' : '#76a883',
                        }}
                        thumbColor={selectedAzanSetting.reminderEnabled ? colors.accent : '#fff'}
                        ios_backgroundColor={themeMode === 'dark' ? '#3A443D' : '#d8e2d9'}
                      />
                    </View>
                    {selectedAzanSetting.reminderEnabled && (
                      <View style={styles.reminderTimeRow}>
                        <Text style={styles.sectionDescription}>Advance notice</Text>
                        <MinuteStepper
                          key={selectedPrayer}
                          label={`${selectedPrayer} advance notice`}
                          value={selectedAzanSetting.reminderMinutesBefore}
                          min={1}
                          max={60}
                          onChange={(reminderMinutesBefore) => updateAzanSetting(selectedPrayer, { reminderMinutesBefore })}
                          styles={styles}
                          accent={colors.accent}
                          themeMode={themeMode}
                        />
                      </View>
                    )}
                    <View style={styles.vibrationSettingRow}>
                      <View style={styles.reminderCopy}>
                        <Text style={styles.fieldSectionTitle}>Vibrate during Azan</Text>
                        <Text style={styles.sectionDescription}>Repeat the selected pattern while it plays.</Text>
                      </View>
                      <Switch
                        value={selectedAzanSetting.vibrationEnabled}
                        onValueChange={(vibrationEnabled) => updateAzanSetting(selectedPrayer, { vibrationEnabled })}
                        accessibilityLabel={`Vibrate during ${selectedPrayer} Azan`}
                        trackColor={{
                          false: themeMode === 'dark' ? '#3A443D' : '#d8e2d9',
                          true: themeMode === 'dark' ? '#246D4C' : '#76a883',
                        }}
                        thumbColor={selectedAzanSetting.vibrationEnabled ? colors.accent : '#fff'}
                        ios_backgroundColor={themeMode === 'dark' ? '#3A443D' : '#d8e2d9'}
                      />
                    </View>
                    {selectedAzanSetting.vibrationEnabled && (
                      <View style={styles.vibrationPatternList}>
                        {vibrationPatternOptions.map((pattern) => {
                          const selected = selectedAzanSetting.vibrationPattern === pattern.id;
                          return (
                            <Pressable
                              key={pattern.id}
                              accessibilityRole="button"
                              accessibilityLabel={`Preview ${pattern.label} vibration pattern`}
                              accessibilityState={{ selected }}
                              onPress={() => {
                                updateAzanSetting(selectedPrayer, { vibrationPattern: pattern.id });
                                previewVibrationPattern(pattern.id);
                              }}
                              style={[styles.vibrationPattern, selected && styles.vibrationPatternSelected]}
                            >
                              <Text style={[
                                styles.vibrationPatternText,
                                selected && styles.vibrationPatternTextSelected,
                              ]}>
                                {pattern.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>
                </View>
              </View>
            )}
            {settingsSection === 'calculation' && (
              <View style={styles.card}>
                <View style={styles.sectionHeading}>
                  <View style={styles.sectionIcon}>
                    <MaterialCommunityIcons name="calculator-variant-outline" size={20} color={colors.accent} />
                  </View>
                  <View style={styles.sectionTitleBlock}>
                    <Text style={styles.label}>Prayer calculations</Text>
                    <Text style={styles.sectionDescription}>Choose a calculation profile and local minute adjustments.</Text>
                  </View>
                </View>
                <Text style={styles.fieldSectionTitle}>Calculation method</Text>
                <Pressable
                  accessibilityRole="combobox"
                  accessibilityLabel="Calculation method"
                  accessibilityValue={{ text: calculationMethodLabel }}
                  accessibilityState={{ expanded: calculationMethodsExpanded }}
                  onPress={() => {
                    Keyboard.dismiss();
                    setCalculationMethodsExpanded((expanded) => !expanded);
                  }}
                  style={[styles.dropdown, styles.calculationMethodRow]}
                >
                  <Text style={[styles.presetName, styles.calculationMethodName]}>
                    {calculationMethodLabel}
                  </Text>
                  <MaterialCommunityIcons
                    name={calculationMethodsExpanded ? 'chevron-up' : 'chevron-down'}
                    size={22}
                    color={colors.accent}
                  />
                </Pressable>
                {calculationMethodsExpanded && (
                  <View style={styles.dropdown}>
                    {availableCalculationMethods.map((method, index) => {
                      const checked = selectedCalculationMethod.id === method.id;
                      return (
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityState={{ checked }}
                          key={method.id}
                          onPress={() => {
                            setCalculationSettings((current) => ({ ...current, calculationMethod: method.id }));
                            setCalculationMethodsExpanded(false);
                          }}
                          style={[styles.calculationMethodRow, index > 0 && styles.dropdownDivider]}
                        >
                          <Text style={[styles.presetName, styles.calculationMethodName]}>{method.label}</Text>
                          {checked && <MaterialCommunityIcons name="check" size={20} color={colors.accent} />}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {selectedCalculationMethod.id === 'ACJU' && (
                  <Pressable accessibilityRole="link" onPress={() => {
                    void Linking.openURL(acjuTimetableUrl).catch(() => showNotice('The ACJU timetable could not be opened.'));
                  }}>
                    <Text style={styles.locationTimeZone}>View the official ACJU district timetables ↗</Text>
                  </Pressable>
                )}
                <Text style={styles.fieldSectionTitle}>Asr method</Text>
                <View style={styles.vibrationPatternList}>
                  {(['standard', 'hanafi'] as const).map((method) => {
                    const selected = calculationSettings.asrMethod === method;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        key={method}
                        onPress={() => setCalculationSettings((current) => ({ ...current, asrMethod: method }))}
                        style={[styles.vibrationPattern, selected && styles.vibrationPatternSelected]}
                      >
                        <Text style={[styles.vibrationPatternText, selected && styles.vibrationPatternTextSelected]}>
                          {method === 'standard' ? 'Standard' : 'Hanafi'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.fieldSectionTitle}>Prayer time adjustments</Text>
                {prayerOptions.map((prayer) => (
                  <View key={prayer} style={styles.reminderSettingRow}>
                    <Text style={styles.fieldSectionTitle}>{prayer}</Text>
                    <MinuteStepper
                      label={`${prayer} time adjustment`}
                      value={calculationSettings.adjustments[prayer]}
                      min={-30}
                      max={30}
                      onChange={(minutes) => updatePrayerAdjustment(prayer, minutes)}
                      styles={styles}
                      accent={colors.accent}
                      themeMode={themeMode}
                    />
                  </View>
                ))}
                <Text style={styles.sectionDescription}>
                  High-latitude handling is selected automatically for your coordinates. Mosque congregation times may differ from prayer starts.
                </Text>
              </View>
            )}
            {settingsSection === 'widgets' && (
              <View style={styles.card}>
                <View style={styles.sectionHeading}>
                  <View style={styles.sectionIcon}>
                    <MaterialCommunityIcons name="view-dashboard-outline" size={20} color={colors.accent} />
                  </View>
                  <View style={styles.sectionTitleBlock}>
                    <Text style={styles.label}>Home-screen widgets</Text>
                    <Text style={styles.sectionDescription}>
                      Add a prayer curve, countdown, or clock with local weather.
                    </Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => requestHomeWidget('curve')}
                  style={styles.widgetAddButton}
                >
                  <Text style={styles.widgetAddButtonText}>Add prayer day curve</Text>
                  <MaterialCommunityIcons name="arrow-top-right" size={17} color="#fff" />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => requestHomeWidget('countdown')}
                  style={styles.widgetAddButton}
                >
                  <Text style={styles.widgetAddButtonText}>Add prayer countdown</Text>
                  <MaterialCommunityIcons name="arrow-top-right" size={17} color="#fff" />
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => requestHomeWidget('clock')} style={styles.widgetAddButton}>
                  <Text style={styles.widgetAddButtonText}>Add prayer clock &amp; curve</Text>
                  <MaterialCommunityIcons name="arrow-top-right" size={17} color="#fff" />
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => requestHomeWidget('weather')} style={styles.widgetAddButton}>
                  <Text style={styles.widgetAddButtonText}>Add prayer clock &amp; weather</Text>
                  <MaterialCommunityIcons name="arrow-top-right" size={17} color="#fff" />
                </Pressable>
                <Text style={styles.sectionDescription}>
                  The weather widget uses approximate coordinates from your saved prayer location.
                </Text>
                <Pressable accessibilityRole="link" onPress={() => {
                  void Linking.openURL('https://open-meteo.com/en/licence')
                    .catch(() => showNotice('The weather data credits could not be opened.'));
                }}>
                  <Text style={styles.locationTimeZone}>Weather data by Open-Meteo · CC BY 4.0</Text>
                </Pressable>
              </View>
            )}
            {settingsSection === 'about' && (
              <View style={styles.card}>
                <View style={styles.sectionHeading}>
                  <View style={styles.sectionIcon}>
                    <MaterialCommunityIcons name="information-outline" size={20} color={colors.accent} />
                  </View>
                  <View style={styles.sectionTitleBlock}>
                    <Text style={styles.label}>App details</Text>
                  </View>
                </View>
                <View style={styles.aboutAppHeader}>
                  <Image
                    source={require('./assets/m3-muslim-app-icon.png')}
                    style={{ width: 46, height: 46, borderRadius: 13 }}
                    accessible={false}
                  />
                  <View style={styles.aboutAppCopy}>
                    <Text style={styles.label}>{appConfig.expo.name}</Text>
                    <Text style={styles.sectionDescription}>Version {appConfig.expo.version}</Text>
                  </View>
                </View>
                <View style={styles.aboutDetailList}>
                  <View style={styles.aboutDetailRow}>
                    <Text style={styles.aboutDetailLabel}>Developer</Text>
                    <Text style={styles.aboutDetailHighlight}>{APP_DEVELOPER}</Text>
                  </View>
                  <View style={styles.sectionDivider} />
                  <View style={styles.aboutDetailRow}>
                    <Text style={styles.aboutDetailLabel}>Android package</Text>
                    <Text style={styles.aboutDetailValue}>{appConfig.expo.android.package}</Text>
                  </View>
                  <View style={styles.sectionDivider} />
                  <View style={styles.aboutDetailRow}>
                    <Text style={styles.aboutDetailLabel}>Privacy</Text>
                    <Text style={styles.aboutDetailValue}>No account required. Preferences and Quran progress are stored on this device.</Text>
                  </View>
                  <View style={styles.sectionDivider} />
                  <View style={styles.aboutDetailRow}>
                    <Text style={styles.aboutDetailLabel}>Offline use</Text>
                    <Text style={styles.aboutDetailValue}>Prayer times, Qibla, Quran text, and downloaded recitations.</Text>
                  </View>
                  <View style={styles.sectionDivider} />
                  <View style={styles.aboutDetailRow}>
                    <Text style={styles.aboutDetailLabel}>Internet use</Text>
                    <Text style={styles.aboutDetailValue}>City lookup, widget weather, and streaming or downloading recitations.</Text>
                  </View>
                </View>
              </View>
            )}
          </View>
        )}
        {tab === 'Prayers' && (
          <>
            <View style={styles.countdownCard}>
              {upcomingPrayer ? (
                <>
                  <View style={styles.countdownHeader}>
                    <View style={styles.countdownIconTile}>
                      <MaterialCommunityIcons
                        name={prayerIcons[upcomingPrayer.name as PrayerKey]}
                        size={20}
                        color={colors.accent}
                      />
                    </View>
                    <View style={styles.countdownPrayerDetails}>
                      <Text style={styles.countdownEyebrow}>NEXT PRAYER</Text>
                      <View style={styles.countdownPrayerSummary}>
                        <Text style={styles.countdownPrayerName}>{upcomingPrayer.name}</Text>
                        <Text style={styles.countdownPrayerTime}>
                          {formatTimeInTimeZone(upcomingPrayer.time, position?.timeZoneId)}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.countdownTimerRow}>
                    <DroppingCountdown
                      value={countdown(upcomingPrayer.time, now)}
                      rowStyle={styles.countdownDigitSequence}
                      viewportStyle={styles.countdownDigitViewport}
                      characterStyle={styles.countdownDigits}
                      accessibilityLiveRegion="polite"
                      accessibilityLabel={`Time until ${upcomingPrayer.name}: ${countdown(upcomingPrayer.time, now)}`}
                    />
                    <Text style={styles.countdownRemaining}>LEFT</Text>
                  </View>
                  <View style={styles.countdownProgressTrack}>
                    <Animated.View
                      style={[
                        styles.countdownProgressFill,
                        { width: countdownProgressWidth, backgroundColor: colors.accent },
                      ]}
                    />
                  </View>
                </>
              ) : (
                <View style={styles.countdownEmpty}>
                  <MaterialCommunityIcons name="clock-alert-outline" size={24} color={colors.iconMuted} />
                  <View style={styles.countdownPrayerDetails}>
                    <Text style={styles.countdownPrayerName}>
                      {position ? 'No upcoming prayer' : 'Set your location'}
                    </Text>
                    <Text style={styles.countdownPrayerTime}>
                      {position ? 'Prayer times are unavailable.' : 'Your next prayer countdown will appear here.'}
                    </Text>
                  </View>
                </View>
              )}
            </View>
            <View style={[styles.card, styles.prayerScheduleCard]}>
              <View style={styles.scheduleHeader}>
                <View style={styles.scheduleDateCopy}>
                  <Text style={styles.label}>Prayer schedule</Text>
                  <Text style={styles.scheduleDate}>
                    {selectedDate.toLocaleDateString([], {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </Text>
                </View>
                <View style={styles.scheduleDateControls}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Previous day"
                    onPress={() => moveSelectedDate(-1)}
                    style={styles.scheduleDateButton}
                  >
                    <MaterialCommunityIcons name="chevron-left" size={22} color={colors.accent} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Choose schedule date"
                    accessibilityState={{ expanded: calendarVisible }}
                    onPress={() => {
                      setCalendarMonth(selectedDate);
                      setCalendarVisible(true);
                    }}
                    style={styles.scheduleDateButton}
                  >
                    <MaterialCommunityIcons
                      name="calendar-month-outline"
                      size={18}
                      color={colors.accent}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Next day"
                    onPress={() => moveSelectedDate(1)}
                    style={styles.scheduleDateButton}
                  >
                    <MaterialCommunityIcons name="chevron-right" size={22} color={colors.accent} />
                  </Pressable>
                </View>
              </View>
              <View style={styles.sectionDivider} />
              {selectedPrayers.map(({ name, time, hasAzan }) => {
                const prayerKey = hasAzan ? name as PrayerKey : undefined;
                const prayerIcon = prayerIcons[name as keyof typeof prayerIcons] ?? 'clock-outline';
                const azanEnabled = prayerKey ? azanSettings[prayerKey].enabled : false;
                return (
                  <View
                    key={name}
                    style={[styles.prayerRow, nextOnSelectedDate?.name === name && styles.prayerRowNext]}
                  >
                    <View style={styles.prayerInfo}>
                      <View style={styles.prayerIcon}>
                        <MaterialCommunityIcons
                          name={prayerIcon}
                          size={17}
                          color={colors.accent}
                        />
                      </View>
                      <Text style={[styles.label, styles.prayerLabel]}>{name}</Text>
                    </View>
                    <View style={styles.prayerActions}>
                      <Text style={styles.prayerTime}>{formatTimeInTimeZone(time, position?.timeZoneId)}</Text>
                      {prayerKey ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${azanEnabled ? 'Turn off' : 'Turn on'} Azan for ${name}`}
                          accessibilityState={{ selected: azanEnabled }}
                          onPress={() => updateAzanSetting(prayerKey, { enabled: !azanEnabled })}
                          style={[styles.azanToggle, !azanEnabled && styles.azanToggleOff]}
                          hitSlop={4}
                        >
                          <MaterialCommunityIcons
                            name={azanEnabled ? 'volume-high' : 'volume-off'}
                            size={17}
                            color={azanEnabled ? colors.accent : colors.muted}
                          />
                        </Pressable>
                      ) : <View style={styles.prayerToggleSpace} />}
                    </View>
                  </View>
                );
              })}
              {!position && <Text style={styles.muted}>Set your location to see prayer times.</Text>}
              {position && selectedPrayers.length === 0 && (
                <Text style={styles.muted}>Prayer times are unavailable for this location and date.</Text>
              )}
            </View>
            {position && (
              <Text style={styles.scheduleDetails}>
                {selectedCalculationMethod.id === 'ACJU' && !acjuPrayerMinutes(position, selectedDate)
                  ? 'Muslim World League (ACJU date unavailable)' : calculationMethodLabel}
                {' · '}{calculationSettings.asrMethod === 'hanafi' ? 'Hanafi' : 'Standard'} Asr
                {' · '}{position.timeZoneId}
              </Text>
            )}
          </>
        )}
        {tab === 'Directions' && (
          <>
            <View style={styles.card}>
              {bearing === undefined ? (
                <View style={styles.emptyState}>
                  <MaterialCommunityIcons name="map-marker-question-outline" size={42} color={colors.iconMuted} />
                  <Text style={styles.muted}>
                    {!qiblaPosition
                      ? 'Set a prayer location or use your current location to find the Qibla bearing.'
                      : (qiblaDistanceMeters ?? Infinity) < 100
                        ? 'You are very close to the Kaaba; a precise bearing is not meaningful.'
                        : 'A reliable Qibla bearing is unavailable for this location.'}
                  </Text>
                </View>
              ) : (
                <>
                  <Animated.View
                    style={[styles.compass, {
                      backgroundColor: compassFaceColor,
                      borderColor: compassBorderColor,
                    }]}
                    accessible
                    accessibilityLabel={`Qibla bearing ${Math.round(bearing) % 360} degrees from true north. ${turnMessage}.`}
                  >
                    <Animated.View style={[styles.compassOuterRing, { borderColor: compassBorderColor }]} />
                    <Animated.View style={[styles.compassInnerRing, {
                      backgroundColor: compassInnerColor,
                      borderColor: compassBorderColor,
                    }]} />
                    <Animated.View style={[styles.compassCardinals, {
                      transform: [{ rotate: cardinalRotation }],
                    }]}>
                      <Animated.Text style={[styles.compassCardinal, styles.compassNorth, {
                        transform: [{ rotate: cardinalCounterRotation }],
                      }]}>N</Animated.Text>
                      <Animated.Text style={[styles.compassCardinal, styles.compassEast, {
                        transform: [{ rotate: cardinalCounterRotation }],
                      }]}>E</Animated.Text>
                      <Animated.Text style={[styles.compassCardinal, styles.compassSouth, {
                        transform: [{ rotate: cardinalCounterRotation }],
                      }]}>S</Animated.Text>
                      <Animated.Text style={[styles.compassCardinal, styles.compassWest, {
                        transform: [{ rotate: cardinalCounterRotation }],
                      }]}>W</Animated.Text>
                    </Animated.View>
                    <Animated.View style={[styles.qiblaMarkerLayer, {
                      transform: [{ rotate: compassRotation }],
                    }]}>
                      <View style={styles.qiblaMarkerPosition}>
                        {qiblaAligned && (
                          <Animated.View
                            pointerEvents="none"
                            style={[styles.alignmentHalo, {
                              opacity: alignmentOpacity,
                              transform: [{ scale: alignmentScale }],
                            }]}
                          />
                        )}
                        <Animated.View style={[styles.qiblaMarker, qiblaAligned && styles.qiblaMarkerAligned, {
                          transform: [
                            { rotate: markerCounterRotation },
                            { scale: markerScale },
                          ],
                        }]}>
                          <FontAwesome6 name="kaaba" size={18} color={qiblaAligned ? '#D32F2F' : '#fff'} />
                        </Animated.View>
                      </View>
                    </Animated.View>
                    <Animated.View style={[styles.compassNeedle, {
                      transform: [{ rotate: compassRotation }],
                    }]}>
                      <View style={styles.needleShaft} />
                      <View style={styles.needleNorth} />
                    </Animated.View>
                    <View style={styles.compassPivot} />
                  </Animated.View>
                  <View style={[styles.turnReadout, qiblaAligned && styles.turnReadoutAligned]}>
                    <MaterialCommunityIcons
                      name={turnDegrees === undefined ? 'compass-outline' : Math.abs(turnDegrees) <= 2 ? 'check-circle-outline' : turnDegrees > 0 ? 'rotate-right' : 'rotate-left'}
                      size={22}
                      color={colors.accent}
                    />
                    <Text style={styles.turnValue}>{turnMessage}</Text>
                  </View>
                  <Text style={styles.bearingCaption}>
                    Qibla bearing {Math.round(bearing) % 360}° from true north
                  </Text>
                  <View style={styles.directionHint}>
                    <MaterialCommunityIcons name="information-outline" size={18} color={colors.iconMuted} />
                    <Text style={[styles.muted, styles.directionHintText]}>
                      {directionHintMessage}
                    </Text>
                  </View>
                </>
              )}
            </View>
            <View style={styles.directionLocation}>
              <View style={styles.sectionHeading}>
                <MaterialCommunityIcons name="map-marker-outline" size={16} color={colors.accent} />
                <Text style={[styles.label, styles.directionLocationLabel]}>{qiblaLocationLabel}</Text>
              </View>
              {qiblaPosition && (
                <Text style={styles.locationSource}>
                  {qiblaPosition.latitude.toFixed(5)}°, {qiblaPosition.longitude.toFixed(5)}°
                  {!physicalLocation && position ? ` · ${position.timeZoneId}` : ''}
                </Text>
              )}
              <View style={styles.directionLocationActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: physicalLocationBusy }}
                  disabled={physicalLocationBusy}
                  onPress={() => void useCurrentQiblaLocation()}
                  style={styles.directionLocationAction}
                >
                  <MaterialCommunityIcons name="crosshairs-gps" size={16} color={colors.accent} />
                  <Text style={styles.directionLocationActionText}>
                    {physicalLocationBusy ? 'Finding location…' : physicalLocation ? 'Refresh location' : 'Use current location'}
                  </Text>
                </Pressable>
                {physicalLocation && position && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setPhysicalLocation(undefined);
                      showNotice('Using the saved prayer location for Qibla.');
                    }}
                    style={styles.directionLocationAction}
                  >
                    <Text style={styles.directionLocationActionText}>Use saved location</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </>
        )}
      </Animated.ScrollView>
      )}
      {navigationVisible && (
        <View pointerEvents="box-none" style={[styles.navigationDock, { bottom: safeBottom + FLOATING_NAV_GAP }]}>
          <Animated.View
            accessibilityRole="tablist"
            onLayout={({ nativeEvent }) => setNavigationHeight(nativeEvent.layout.height)}
            style={[styles.navigation, { opacity: themeTransition }]}
          >
            {tabs.map((item) => {
              const selectionProgress = tabSelectionProgress[item];
              return (
                <Pressable
                  key={item}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === item }}
                  onPress={() => {
                    if (item === 'Settings' || (tab === 'Settings' && settingsSection)) openSettingsSection();
                    setTab(item);
                  }}
                  style={styles.tab}
                >
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.tabActiveBackground,
                      styles.selected,
                      {
                        opacity: selectionProgress,
                        transform: [{ scale: selectionProgress }],
                      },
                    ]}
                  />
                  {item === 'Prayers'
                    ? <FontAwesome6
                        name="person-praying"
                        size={22}
                        color={tab === item ? colors.accent : colors.muted}
                      />
                    : <MaterialCommunityIcons
                        name={item === 'Quran'
                          ? 'book-open-page-variant-outline'
                          : item === 'Directions'
                            ? 'compass-outline'
                            : 'cog-outline'}
                        size={22}
                        color={tab === item ? colors.accent : colors.muted}
                      />}
                  <Text style={[styles.tabLabel, tab === item && styles.selectedTabLabel]}>{item}</Text>
                </Pressable>
              );
            })}
          </Animated.View>
        </View>
      )}
      </SafeAreaView>
      {calendarVisible && tab === 'Prayers' && (
        <Modal transparent animationType="fade" onRequestClose={() => setCalendarVisible(false)}>
          <View style={styles.calendarOverlay}>
            <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => setCalendarVisible(false)} />
            <View style={[styles.card, styles.calendarCard]} accessibilityViewIsModal>
              <View style={styles.calendarHeader}>
                <Text accessibilityRole="header" style={styles.label}>Choose date</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close calendar"
                  style={styles.calendarClose} onPress={() => setCalendarVisible(false)}>
                  <MaterialCommunityIcons name="close" size={20} color={colors.accent} />
                </Pressable>
              </View>
              <ScrollView style={styles.calendarBody} showsVerticalScrollIndicator={false}>
                <View style={styles.calendarHeader}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Previous month"
                    onPress={() => setCalendarMonth(new Date(calendarYear, calendarMonthIndex - 1, 1))}
                    style={styles.monthButton}
                  >
                    <MaterialCommunityIcons name="chevron-left" size={24} color={colors.accent} />
                  </Pressable>
                  <Text style={[styles.label, styles.calendarMonthLabel]}>
                    {calendarMonth.toLocaleDateString([], { month: 'long', year: 'numeric' })}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Next month"
                    onPress={() => setCalendarMonth(new Date(calendarYear, calendarMonthIndex + 1, 1))}
                    style={styles.monthButton}
                  >
                    <MaterialCommunityIcons name="chevron-right" size={24} color={colors.accent} />
                  </Pressable>
                </View>
                <View style={styles.calendarGrid}>
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((weekday) => (
                    <Text key={weekday} style={styles.weekday}>{weekday}</Text>
                  ))}
                  {calendarCells.map((dayNumber, index) => {
                    const date = dayNumber === undefined
                      ? undefined
                      : new Date(calendarYear, calendarMonthIndex, dayNumber);
                    const selected = date !== undefined && sameDay(date, selectedDate);
                    const isToday = date !== undefined && sameDay(date, locationToday);
                    return date ? (
                      <Pressable
                        key={date.toISOString()}
                        accessibilityRole="button"
                        accessibilityLabel={date.toLocaleDateString([], { dateStyle: 'full' }) + (isToday ? ', today' : '')}
                        accessibilityState={{ selected }}
                        onPress={() => selectCalendarDate(date)}
                        style={styles.calendarDay}
                      >
                        <View style={[styles.calendarDayBadge, selected && styles.calendarDaySelected, isToday && styles.calendarDayToday]}>
                          <Text style={[styles.calendarDayText, selected && styles.calendarDayTextSelected]}>{dayNumber}</Text>
                        </View>
                      </Pressable>
                    ) : (
                      <View key={`empty-${index}`} style={styles.calendarDay} />
                    );
                  })}
                </View>
              </ScrollView>
              <Pressable accessibilityRole="button" accessibilityLabel="Return to today"
                style={styles.calendarTodayButton} onPress={() => selectCalendarDate(locationToday)}>
                <MaterialCommunityIcons accessible={false} name="calendar-today" size={17} color={colors.accent} />
                <Text style={styles.calendarTodayText}>Today</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      )}
      {!splashVisible && !!notice && (
        <View pointerEvents="box-none" style={[styles.noticeOverlay, { top: safeTop + 8 }]}>
          <View style={[styles.card, styles.noticeCard]}>
            <MaterialCommunityIcons accessible={false} name="information-outline" size={20} color={colors.accent} />
            <Text accessibilityLiveRegion="polite" style={styles.floatingNoticeText}>{notice}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Dismiss notification"
              onPress={dismissNotice} style={styles.noticeDismiss}>
              <MaterialCommunityIcons name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>
        </View>
      )}
      {splashVisible && (
        <SplashScreen
          ready={themeLoaded && azanLoaded && calculationLoaded}
          version={appConfig.expo.version}
          developer={APP_DEVELOPER}
          onFinish={() => setSplashVisible(false)}
        />
      )}
    </View>
  );
}

function MinuteStepper({ label, value, min, max, onChange, styles, accent, themeMode }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (minutes: number) => void;
  styles: ReturnType<typeof createStyles>;
  accent: string;
  themeMode: ThemeMode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const signed = min < 0;
  const displayed = signed && value > 0 ? `+${value}` : String(value);

  function parseMinutes(text: string) {
    const normalized = text.trim().replace('−', '-');
    if (!/^[+-]?\d+$/.test(normalized)) return value;
    return Math.min(max, Math.max(min, Number(normalized)));
  }

  const current = draft === null ? value : parseMinutes(draft);

  function step(delta: number) {
    const minutes = Math.min(max, Math.max(min, current + delta));
    if (draft !== null) setDraft(String(minutes));
    else if (minutes !== value) onChange(minutes);
  }

  return (
    <View style={styles.reminderStepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${label} by one minute`}
        disabled={current <= min}
        onPress={() => step(-1)}
        style={styles.stepperButton}
      >
        <MaterialCommunityIcons name="minus" size={18} color={accent} />
      </Pressable>
      <View style={styles.minuteField}>
        <TextInput
          accessibilityLabel={`${label} in minutes`}
          accessibilityHint={`Enter a whole number from ${min} to ${max}`}
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : signed ? 'numeric' : 'number-pad'}
          keyboardAppearance={themeMode}
          returnKeyType="done"
          selectTextOnFocus
          value={draft ?? displayed}
          onFocus={() => setDraft(displayed)}
          onChangeText={setDraft}
          onEndEditing={({ nativeEvent }) => {
            const minutes = parseMinutes(nativeEvent.text);
            setDraft(null);
            if (minutes !== value) onChange(minutes);
          }}
          style={styles.minuteInput}
        />
        <Text style={styles.minuteUnit}>min</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${label} by one minute`}
        disabled={current >= max}
        onPress={() => step(1)}
        style={styles.stepperButton}
      >
        <MaterialCommunityIcons name="plus" size={18} color={accent} />
      </Pressable>
    </View>
  );
}

export default function App() {
  return <SafeAreaProvider><Home /></SafeAreaProvider>;
}

function DroppingCountdown({
  value,
  rowStyle,
  viewportStyle,
  characterStyle,
  accessibilityLabel,
  accessibilityLiveRegion,
}: {
  value: string;
  rowStyle: ViewStyle;
  viewportStyle: ViewStyle;
  characterStyle: TextStyle;
  accessibilityLabel: string;
  accessibilityLiveRegion: 'polite';
}) {
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      accessibilityLiveRegion={accessibilityLiveRegion}
      style={rowStyle}
    >
      {Array.from(value).map((character, index) => (
        <DroppingCountdownCharacter
          key={index}
          character={character}
          delay={(value.length - 1 - index) * 32}
          viewportStyle={viewportStyle}
          style={characterStyle}
        />
      ))}
    </View>
  );
}

function DroppingCountdownCharacter({
  character,
  delay,
  viewportStyle,
  style,
}: {
  character: string;
  delay: number;
  viewportStyle: ViewStyle;
  style: TextStyle;
}) {
  const [displayed, setDisplayed] = useState<{ current: string; previous?: string }>({
    current: character,
  });
  const currentCharacter = useRef(character);
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (character === currentCharacter.current) return;
    const previous = currentCharacter.current;
    currentCharacter.current = character;
    setDisplayed({ current: character, previous });
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      delay,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && currentCharacter.current === character) {
        setDisplayed({ current: character });
      }
    });
    return () => animation.stop();
  }, [character, delay, progress]);

  const rollingOffset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-COUNTDOWN_DIGIT_HEIGHT, 0],
  });

  return (
    <View style={viewportStyle}>
      <Animated.View style={{ transform: [{ translateY: rollingOffset }] }}>
        <Text style={style}>{displayed.current}</Text>
        {displayed.previous !== undefined && <Text style={style}>{displayed.previous}</Text>}
      </Animated.View>
    </View>
  );
}

type AppStyleDefinition = ViewStyle & TextStyle;

const pageGradients = StyleSheet.create({
  dark: {
    backgroundColor: '#101512',
    backgroundImage: 'linear-gradient(155deg, #203E31 0%, #152820 42%, #101512 100%)',
  },
  light: {
    backgroundColor: '#F1F5EF',
    backgroundImage: 'linear-gradient(155deg, #E0EFE2 0%, #F1F5EF 46%, #F7F1E5 100%)',
  },
});

const lightStyleDefinitions: Record<string, AppStyleDefinition> = {
  appRoot: { flex: 1 },
  page: { flex: 1 },
  screenMotion: { flex: 1 },
  content: { padding: 20, paddingTop: 16, paddingBottom: 28, gap: 18, width: '100%', maxWidth: 600, alignSelf: 'center' },
  brandIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: '#17352c', fontSize: 17, fontWeight: '800' },
  brandCaption: { color: '#65796d', fontSize: 9, fontWeight: '700', letterSpacing: 1.1, marginTop: 2 },
  quranBrandHeader: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 16, gap: 8 },
  brandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  themeToggle: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#e9f3e9',
    borderWidth: 1, borderColor: '#d8e6d9', alignItems: 'center', justifyContent: 'center' },
  themeToggleDisabled: { opacity: 0.55 },
  dangerLink: { color: '#8a3b32', fontSize: 14, fontWeight: '700' },
  settingsBackButton: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#e9f3e9',
    alignItems: 'center', justifyContent: 'center' },
  settingsMenu: { paddingHorizontal: 14, paddingVertical: 2, gap: 0 },
  settingsMenuRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10 },
  settingsMenuDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e1e9e1' },
  sectionIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#e9f3e9',
    alignItems: 'center', justifyContent: 'center' },
  sectionTitleBlock: { flex: 1, gap: 3 },
  sectionDescription: { color: '#718278', fontSize: 12, lineHeight: 17 },
  settingsLocationSummary: { backgroundColor: '#f5f8f4', borderRadius: 16, padding: 13,
    gap: 8, borderWidth: 1, borderColor: '#e5ece4' },
  settingsLocationFooter: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  settingsLocationTimeZone: { flex: 1, paddingBottom: 6 },
  settingsLocationRefresh: {
    width: 28, height: 28, alignItems: 'center', justifyContent: 'center',
  },
  locationMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  locationMetaText: { color: '#718278', fontSize: 12, flexShrink: 1 },
  locationEmpty: { flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: '#f5f8f4', borderRadius: 14, padding: 13 },
  sectionDivider: { height: 1, backgroundColor: '#e8eee7', marginVertical: 2 },
  fieldSectionTitle: { color: '#344f42', fontSize: 13, fontWeight: '700' },
  inputs: { flexDirection: 'row', gap: 10 },
  inputField: { flex: 1, minWidth: 0, gap: 6 },
  inputLabel: { color: '#718278', fontSize: 12, fontWeight: '600' },
  input: { flex: 1, minWidth: 0, backgroundColor: '#f8faf7', borderWidth: 1, borderColor: '#dce6dc',
    borderRadius: 12, paddingHorizontal: 11, paddingVertical: 11, color: '#17352c', fontSize: 14 },
  citySearchSection: { gap: 8 },
  citySearchInput: { flex: 0 },
  dropdown: { backgroundColor: '#f5f8f4', borderWidth: 1, borderColor: '#dce6dc', borderRadius: 12, overflow: 'hidden' },
  dropdownOption: { minHeight: 48, padding: 12, gap: 3 },
  dropdownDivider: { borderTopWidth: 1, borderColor: '#dce6dc' },
  calculationMethodRow: {
    minHeight: 48, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  calculationMethodName: { flex: 1 },
  cityResultName: { color: '#17352c', fontSize: 14, fontWeight: '700' },
  cityResultZone: { color: '#718278', fontSize: 12 },
  clearLocationButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, backgroundColor: '#fff7f5', borderWidth: 1, borderColor: '#f0d8d2',
    paddingVertical: 12, borderRadius: 14 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: '#f1f5ef', borderRadius: 13, padding: 12 },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 18 },
  alertAccessCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 9,
    backgroundColor: '#f6f7ee', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#e8e8d8' },
  alertAccessCopy: { flex: 1, gap: 4 },
  alertAccessTitle: { color: '#344f42', fontSize: 13, fontWeight: '700' },
  alertAccessDescription: { color: '#65796d', fontSize: 12, lineHeight: 17 },
  exactAlarmButton: { alignSelf: 'flex-start', marginTop: 4, paddingVertical: 5, paddingRight: 8 },
  exactAlarmButtonText: { color: '#235341', fontSize: 12, fontWeight: '800' },
  widgetAddButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, backgroundColor: '#235341', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  widgetAddButtonText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  prayerSelector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#f7faf6', borderRadius: 16, paddingHorizontal: 4, paddingVertical: 6 },
  prayerSelectorItem: { flex: 1, minWidth: 0, minHeight: 66, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', gap: 4 },
  prayerSelectorLabel: { color: '#718278', fontSize: 11, fontWeight: '600' },
  prayerSelectorLabelSelected: { color: '#235341', fontWeight: '800' },
  azanSettingCard: { backgroundColor: '#f7faf6', borderRadius: 18, borderWidth: 1,
    borderColor: '#e3ece2', padding: 14, gap: 10 },
  azanHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  azanHeaderInfo: { flex: 1, gap: 6 },
  azanStatus: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  azanStatusOn: { backgroundColor: '#e4f1e4' },
  azanStatusOff: { backgroundColor: '#ecefeb' },
  azanStatusText: { fontSize: 11, fontWeight: '700' },
  azanStatusTextOn: { color: '#235341' },
  azanStatusTextOff: { color: '#718278' },
  presetList: { gap: 8, paddingVertical: 4 },
  preset: { width: 148, minHeight: 76, borderRadius: 13, borderWidth: 1,
    borderColor: '#b7cabc', backgroundColor: '#f5f3eb', padding: 10, gap: 4 },
  presetSelected: { borderColor: '#235341', backgroundColor: '#d9e8dc' },
  presetName: { color: '#17352c', fontSize: 14, fontWeight: '700' },
  presetDescription: { color: '#485d52', fontSize: 12, lineHeight: 16 },
  volumeHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  volumeLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  volumeValue: { color: '#235341', fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  prayerAlertSettings: { backgroundColor: '#eef4ed', borderRadius: 14, padding: 12, gap: 12 },
  reminderSettingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  reminderTimeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  reminderCopy: { flex: 1, gap: 3 },
  reminderStepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperButton: { width: 32, height: 32, borderRadius: 11, backgroundColor: '#fff',
    borderWidth: 1, borderColor: '#d8e4d8', alignItems: 'center', justifyContent: 'center' },
  minuteField: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingRight: 8,
    borderWidth: 1, borderColor: '#dce6dc', borderRadius: 11, backgroundColor: '#f8faf7' },
  minuteInput: { width: 44, paddingHorizontal: 4, paddingVertical: 6,
    color: '#17352c', fontSize: 14, fontWeight: '800', textAlign: 'center',
    fontVariant: ['tabular-nums'] },
  minuteUnit: { color: '#596c60', fontSize: 12 },
  vibrationSettingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  vibrationPatternList: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  vibrationPattern: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4, paddingVertical: 8, borderRadius: 10, borderWidth: 1,
    borderColor: '#d4e0d4', backgroundColor: '#fff' },
  vibrationPatternSelected: { backgroundColor: '#d9e8dc', borderColor: '#235341' },
  vibrationPatternText: { color: '#718278', fontSize: 11, fontWeight: '700' },
  vibrationPatternTextSelected: { color: '#235341' },
  settingsPanel: { gap: 16 },
  pageTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  prayersHijriDate: { marginStart: 'auto', flexShrink: 1, color: '#235341', fontSize: 15, fontWeight: '700' },
  noticeOverlay: { position: 'absolute', left: 12, right: 12, alignItems: 'center', zIndex: 100, elevation: 20 },
  noticeCard: { width: '100%', maxWidth: 480, flexDirection: 'row', alignItems: 'center', borderRadius: 14,
    gap: 8, paddingVertical: 6, paddingLeft: 12, paddingRight: 4, elevation: 8 },
  floatingNoticeText: { flex: 1, minWidth: 0, color: '#17352c', fontSize: 14, lineHeight: 20 },
  noticeDismiss: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#17352c', fontSize: 20, fontWeight: '700' },
  label: { color: '#17352c', fontSize: 16, fontWeight: '600' },
  muted: { color: '#596c60', fontSize: 14, lineHeight: 21 },
  locationCard: {
    backgroundColor: '#e5efe5',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 3,
    gap: 4,
    borderWidth: 1,
    borderColor: '#d8e6d9',
  },
  prayerLocationRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 8 },
  prayerLocationFlag: { fontSize: 34 },
  prayerLocationDetails: { flex: 1, gap: 2 },
  prayerLocationAccessory: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  directionLocation: {
    backgroundColor: '#e5efe5',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 4,
    gap: 3,
    borderWidth: 1,
    borderColor: '#d8e6d9',
  },
  directionLocationLabel: { flex: 1, fontSize: 13 },
  directionLocationActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  directionLocationAction: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 5 },
  directionLocationActionText: { color: '#235341', fontSize: 13, fontWeight: '700' },
  placeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  placeInfo: { flex: 1, gap: 2 },
  placeName: { color: '#17352c', fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  countryName: { color: '#596c60', fontSize: 14, fontWeight: '600' },
  countryFlag: { fontSize: 30 },
  coordinateRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  coordinates: { color: '#40594d', fontSize: 13, fontVariant: ['tabular-nums'] },
  locationTimeZone: { color: '#6a7c70', fontSize: 12 },
  locationSource: { color: '#6a7c70', fontSize: 12 },
  locationMessage: { color: '#80554b', fontSize: 13, lineHeight: 19 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#235341', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: '#e1e9e1',
    shadowColor: '#17352c',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  countdownCard: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: '#e1e9e1',
    shadowColor: '#17352c',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  countdownHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  countdownIconTile: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#e9f3e9',
    alignItems: 'center', justifyContent: 'center' },
  countdownPrayerDetails: { flex: 1, gap: 2 },
  countdownEyebrow: { color: '#235341', fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  countdownPrayerSummary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  countdownPrayerName: { color: '#17352c', fontSize: 18, fontWeight: '800' },
  countdownPrayerTime: { color: '#596c60', fontSize: 14, fontWeight: '600' },
  countdownTimerRow: { width: '100%', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 10, paddingTop: 2 },
  countdownDigitSequence: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  countdownDigitViewport: { height: COUNTDOWN_DIGIT_HEIGHT, overflow: 'hidden' },
  countdownDigits: { color: '#235341', fontSize: 36, fontWeight: '800',
    fontVariant: ['tabular-nums'], letterSpacing: -1, lineHeight: COUNTDOWN_DIGIT_HEIGHT },
  countdownRemaining: { color: '#718278', fontSize: 11, fontWeight: '800',
    letterSpacing: 1 },
  countdownProgressTrack: { height: 5, backgroundColor: '#edf1ec', borderRadius: 3, overflow: 'hidden' },
  countdownProgressFill: { height: '100%', borderRadius: 3, backgroundColor: '#235341' },
  countdownEmpty: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48 },
  prayerScheduleCard: { padding: 12, gap: 4 },
  scheduleDetails: { color: '#596c60', fontSize: 11, lineHeight: 16 },
  scheduleHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scheduleDateCopy: { flex: 1, gap: 2 },
  scheduleDate: { color: '#596c60', fontSize: 13, fontWeight: '600' },
  scheduleDateControls: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  scheduleDateButton: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#f7faf6',
    alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, gap: 12 },
  calendarOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.42)' },
  calendarCard: { width: '100%', maxWidth: 368, maxHeight: '94%', padding: 14, gap: 8 },
  calendarBody: { flexGrow: 0, flexShrink: 1 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  calendarClose: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  calendarMonthLabel: { textAlign: 'center', flexShrink: 1 },
  monthButton: { width: 40, height: 36, borderRadius: 10, backgroundColor: '#e9f3e9',
    alignItems: 'center', justifyContent: 'center' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.2857%', height: 32, color: '#485d52', fontSize: 13,
    fontWeight: '700', textAlign: 'center', textAlignVertical: 'center' },
  calendarDay: { width: '14.2857%', height: 40, alignItems: 'center', justifyContent: 'center' },
  calendarDayBadge: { minWidth: 32, minHeight: 32, paddingHorizontal: 3, borderRadius: 16, borderWidth: 1,
    borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  calendarDayToday: { borderColor: '#235341' },
  calendarDaySelected: { backgroundColor: '#235341' },
  calendarDayText: { color: '#17352c', fontSize: 15 },
  calendarDayTextSelected: { color: '#fff', fontWeight: '700' },
  calendarTodayButton: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 6,
    minHeight: 40, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#e9f3e9' },
  calendarTodayText: { color: '#235341', fontSize: 14, fontWeight: '700' },
  prayerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 42, paddingVertical: 3, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: '#edf1ec', borderRadius: 10 },
  prayerRowNext: { backgroundColor: '#e9f4e9' },
  prayerInfo: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  prayerIcon: { width: 28, height: 28, borderRadius: 9, backgroundColor: '#e9f3e9',
    alignItems: 'center', justifyContent: 'center' },
  prayerLabel: { flexShrink: 1, fontSize: 14 },
  prayerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  prayerTime: { color: '#17352c', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  prayerToggleSpace: { width: 34 },
  azanToggle: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#e2efe3',
    alignItems: 'center', justifyContent: 'center' },
  azanToggleOff: { backgroundColor: '#f0f1ed' },
  emptyState: { alignItems: 'center', gap: 12, paddingVertical: 20 },
  compass: {
    width: '100%',
    maxWidth: 300,
    aspectRatio: 1,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#d4e2d6',
    backgroundColor: '#f7faf6',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
    position: 'relative',
    overflow: 'hidden',
  },
  compassOuterRing: {
    position: 'absolute',
    width: '88%',
    height: '88%',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#e2ebe2',
  },
  compassInnerRing: {
    position: 'absolute',
    width: '66%',
    height: '66%',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#e7eee7',
    backgroundColor: '#fbfdfb',
  },
  compassCardinals: { position: 'absolute', width: '100%', height: '100%' },
  compassCardinal: {
    position: 'absolute',
    minWidth: 28,
    height: 28,
    overflow: 'hidden',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e0e9e0',
    backgroundColor: '#fff',
    color: '#416352',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    textAlignVertical: 'center',
    zIndex: 4,
  },
  compassNorth: { top: '20%', left: '50%', marginLeft: -14, color: '#fff',
    backgroundColor: '#235341', borderColor: '#235341' },
  compassEast: { right: '20%', top: '50%', marginTop: -14 },
  compassSouth: { bottom: '20%', left: '50%', marginLeft: -14 },
  compassWest: { left: '20%', top: '50%', marginTop: -14 },
  qiblaMarkerLayer: { position: 'absolute', width: '100%', height: '100%', zIndex: 3 },
  qiblaMarkerPosition: {
    position: 'absolute',
    top: '3%',
    left: '50%',
    marginLeft: -19,
    width: 38,
    height: 38,
    zIndex: 3,
  },
  alignmentHalo: {
    position: 'absolute',
    top: -6,
    left: -6,
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: '#5d9c70',
    backgroundColor: '#dceede',
  },
  qiblaMarker: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
    backgroundColor: '#235341',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#17352c',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 3,
  },
  qiblaMarkerAligned: { backgroundColor: '#f0f7f0', borderColor: '#5d9c70' },
  compassNeedle: {
    position: 'absolute',
    width: 40,
    height: 104,
    left: '50%',
    top: '50%',
    marginLeft: -20,
    marginTop: -52,
    alignItems: 'center',
    zIndex: 1,
    shadowColor: '#17352c',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 5,
    elevation: 3,
  },
  needleNorth: {
    position: 'absolute',
    top: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 14,
    borderRightWidth: 14,
    borderBottomWidth: 30,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#235341',
  },
  needleShaft: {
    position: 'absolute',
    top: 26,
    width: 6,
    height: 58,
    borderRadius: 3,
    backgroundColor: '#235341',
  },
  compassPivot: {
    position: 'absolute',
    width: 11,
    height: 11,
    left: '50%',
    top: '50%',
    marginLeft: -5.5,
    marginTop: -5.5,
    borderRadius: 6,
    backgroundColor: '#235341',
    borderWidth: 2,
    borderColor: '#fff',
    zIndex: 4,
  },
  turnReadout: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: '#e9f3e9',
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  turnReadoutAligned: { backgroundColor: '#dceede', borderWidth: 1, borderColor: '#a8cfad' },
  turnValue: { flex: 1, flexShrink: 1, color: '#17352c', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  bearingCaption: { color: '#596c60', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  directionHint: { width: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: '#f1f5ef', borderRadius: 14, padding: 12, marginTop: 4 },
  directionHintText: { flex: 1, flexShrink: 1 },
  navigationDock: { position: 'absolute', left: 14, right: 14, alignItems: 'center', zIndex: 10 },
  navigation: { width: '100%', maxWidth: 520, flexDirection: 'row', gap: 4, padding: 5,
    borderRadius: 22, borderWidth: 1, borderColor: '#e1e9e1', backgroundColor: '#fff',
    elevation: 8, shadowColor: '#17352c', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.17, shadowRadius: 12 },
  tab: { flex: 1, minHeight: 49, gap: 3, alignItems: 'center', justifyContent: 'center',
    borderRadius: 15, position: 'relative' },
  tabActiveBackground: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 15 },
  tabLabel: { color: '#718278', fontSize: 12, fontWeight: '600' },
  selected: { backgroundColor: '#e5f0e5' },
  selectedTabLabel: { color: '#235341', fontWeight: '800' },
  aboutAppHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  aboutAppCopy: { flex: 1, gap: 3 },
  aboutDetailList: {
    backgroundColor: '#f5f8f4',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#e5ece4',
    gap: 2,
  },
  aboutDetailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
  },
  aboutDetailLabel: { flexBasis: '33%', flexShrink: 1, color: '#718278', fontSize: 13, lineHeight: 18, fontWeight: '600' },
  aboutDetailValue: { flex: 1, minWidth: 0, color: '#17352c', fontSize: 13, lineHeight: 18, textAlign: 'right' },
  aboutDetailHighlight: { color: '#235341', fontSize: 14, fontWeight: '800', textAlign: 'right' },
};

const darkBackgroundColors: Record<string, string> = {
  '#f1f5ef': '#101512',
  '#fff': '#1a201c',
  '#fbfdfb': '#171e1a',
  '#f8faf7': '#171e1a',
  '#f7faf6': '#171e1a',
  '#f5f8f4': '#1b231e',
  '#e9f3e9': '#1c2b21',
  '#e8eee7': '#202923',
  '#edf1ec': '#2c3430',
  '#e4f1e4': '#1d3526',
  '#ecefeb': '#252c28',
  '#f5f3eb': '#222822',
  '#d9e8dc': '#1e3629',
  '#eef4ed': '#1a261e',
  '#f6f7ee': '#25271f',
  '#fff7f5': '#2b1d1b',
  '#e5f0e5': '#1b3024',
  '#e5efe5': '#19251e',
  '#f0f1ed': '#252c28',
  '#e9f4e9': '#1b3024',
  '#e2efe3': '#1d3526',
  '#dceede': '#1d3828',
  '#e3ede4': '#18251d',
  '#f0f7f0': '#1c3023',
  '#235341': '#246d4c',
  '#3e7059': '#2b4938',
};

const darkTextColors: Record<string, string> = {
  '#17352c': '#f4f5f4',
  '#344f42': '#e0e7e2',
  '#485d52': '#bbc6bf',
  '#40594d': '#bbc6bf',
  '#416352': '#bdc9c1',
  '#596c60': '#a1ada5',
  '#65796d': '#a1ada5',
  '#6a7c70': '#929d96',
  '#718278': '#bbc6bf',
  '#77867d': '#a1a7a3',
  '#527466': '#a1ada5',
  '#80554b': '#e69b8a',
  '#8a3b32': '#ef8374',
  '#235341': '#42c58a',
  '#e0ebe2': '#dce4de',
};

const darkBorderColors: Record<string, string> = {
  '#e5ece4': '#2d3831',
  '#e8eee7': '#2b352f',
  '#dce6dc': '#39453d',
  '#f0d8d2': '#633e39',
  '#e8e8d8': '#494534',
  '#b7cabc': '#3a4740',
  '#d8e4d8': '#354138',
  '#d4e0d4': '#354138',
  '#e3ece2': '#2e3a31',
  '#d8e6d9': '#304136',
  '#e1e9e1': '#2c3830',
  '#edf1ec': '#2c3430',
  '#d4e2d6': '#334239',
  '#e2ebe2': '#2d3931',
  '#e7eee7': '#2d3931',
  '#e0e9e0': '#344037',
  '#d5e4d7': '#304136',
  '#5d9c70': '#42c58a',
  '#a8cfad': '#3e7756',
  '#235341': '#42c58a',
  '#fff': '#39433d',
};

function createStyles(themeMode: ThemeMode) {
  if (themeMode === 'light') return StyleSheet.create(lightStyleDefinitions);

  const darkStyleDefinitions = Object.fromEntries(
    Object.entries(lightStyleDefinitions).map(([styleName, style]) => [
      styleName,
      Object.fromEntries(
        Object.entries(style).map(([property, value]) => {
          if (typeof value !== 'string' || !value.startsWith('#')) return [property, value];
          const color = value.toLowerCase();
          if (property === 'backgroundColor') {
            return [property, darkBackgroundColors[color] ?? color];
          }
          if (property === 'color') return [property, darkTextColors[color] ?? value];
          if (property === 'shadowColor') return [property, '#000000'];
          if (property.endsWith('Color')) return [property, darkBorderColors[color] ?? value];
          return [property, value];
        }),
      ),
    ]),
  ) as Record<string, AppStyleDefinition>;

  return StyleSheet.create(darkStyleDefinitions);
}
