import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FontAwesome6, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useFonts } from 'expo-font';
import {
  Animated, AppState, BackHandler, Easing, FlatList, Keyboard, LayoutAnimation, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions, type ViewStyle,
} from 'react-native';
import {
  basmala, chapters, juz, letterAudioBoundaries, letters, readSurah, recitationUri, translations,
  timedWord, wordSegments, type Language, type Segment,
} from './content';
import { openingBasmala } from './ayahDisplay';
import { downloadedAyahs, downloadSurah, offlineAudioUri, removeDownloadedAudio } from './offlineAudio';
import { activeSegment, lineForWord, scrollForLine, type RecitationLine } from './follow';
import { letterForms, shortVowels } from './arabicLesson';
import { lessonExamples, soundComparisons, splitLessonWord } from './lessonExamples';
import { duas, duaTopics, duaSearchAliases, duaWordTimings, everydayDuaTranslations, type Dua } from './duas';
import { duaAudio } from './duaAudio';
import { type BackgroundAudioTrack, type SharedAudioController } from './playback';

type Place = { surah: number; ayah: number; offset?: number };
type AyahScroll = { ayah: number; offset: number; inset: number };
type ReaderEntry = Place & { scroll?: AyahScroll; autoplay?: boolean };
type Progress = {
  language: Language;
  showLatin: boolean;
  textSize: 'small' | 'medium' | 'large';
  bookmarks: Place[];
  favoriteDuas?: string[];
  completed: number[];
  lastRead?: Place;
  lastListened?: Place;
};
type Palette = typeof darkPalette;
type CardColors = Pick<ViewStyle, 'backgroundColor' | 'borderColor'>;
type ScreenStyles = ReturnType<typeof createStyles>;
type Chapter = (typeof chapters)[number];
type Verse = ReturnType<typeof readSurah>[number];
type AyahCellProps = ComponentProps<NonNullable<ComponentProps<typeof FlatList<Verse>>['CellRendererComponent']>>;

const storageKey = '@m3muslim/quran/v1';
const initial: Progress = { language: 'en', showLatin: true, textSize: 'medium', bookmarks: [], favoriteDuas: [], completed: [] };
const textSizes = { small: 0.85, medium: 1, large: 1.25 };
const sections = ['Quran', 'Duas', 'Learn', 'Progress'] as const;
const darkPalette = { text: '#EFF7EE', muted: '#B2C8BC', accent: '#8CE3B6', surface: '#19352E', border: '#38594D', lessonTile: '#202923', highlight: '#355747', player: '#254A3D', playerBorder: '#63967C' };
const lightPalette: Palette = { text: '#23382D', muted: '#4E6559', accent: '#246147', surface: '#F8FAF8', border: '#D8E2D4', lessonTile: '#F1F5EF', highlight: '#C4E6CB', player: '#F4F8F5', playerBorder: '#C6D8CB' };
const samePlace = (first: Place, second: Place) => first.surah === second.surah && first.ayah === second.ayah;
const searchKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0670]/gu, '').toLowerCase();
const viewabilityConfig = { itemVisiblePercentThreshold: 25 };
const quranListGap = 10;

const duaSearchText = new Map(duas.map((dua) => [dua.id, searchKey([
  dua.title, dua.subtitle, dua.context, duaSearchAliases[dua.track],
  ...dua.phrases.map((phrase) => phrase.arabic),
].filter(Boolean).join(' '))]));

const DUA_HANDS_ICON = 'dua-hands' as const;
type DuaIconName = keyof typeof MaterialCommunityIcons.glyphMap | typeof DUA_HANDS_ICON;
const sectionIcons: Readonly<Record<(typeof sections)[number], DuaIconName>> = {
  Quran: 'book-open-page-variant-outline',
  Duas: DUA_HANDS_ICON,
  Learn: 'school-outline',
  Progress: 'chart-timeline-variant',
};
const duaTopicIcons: Readonly<Record<string, DuaIconName>> = {
  'morning-and-evening': 'weather-sunset',
  'sleep-and-waking': 'bed-outline',
  'prayer-and-the-masjid': 'mosque',
  'wudu-and-purification': 'water-outline',
  'food-and-drink': 'silverware-fork-knife',
  fasting: 'moon-waning-crescent',
  'home-and-family': 'home-heart',
  travel: 'bag-suitcase-outline',
  'hajj-and-umrah': 'cube-outline',
  'weather-and-nature': 'weather-partly-cloudy',
  'distress-and-anxiety': 'heart-pulse',
  'illness-and-healing': 'medical-bag',
  'protection-and-refuge': 'shield-outline',
  'forgiveness-and-repentance': 'heart-outline',
  'provision-and-debt': 'wallet-outline',
  'knowledge-and-guidance': 'book-open-variant',
  'gatherings-and-greetings': 'account-group-outline',
  'death-and-the-deceased': 'flower-outline',
  'dhikr-and-praise': DUA_HANDS_ICON,
};

function DuaIcon({ name, size, color, style }: {
  name: DuaIconName;
  size: number;
  color: string;
  style?: ComponentProps<typeof MaterialCommunityIcons>['style'];
}) {
  if (name === DUA_HANDS_ICON) {
    return (
      <FontAwesome6
        accessible={false}
        name="hands-holding"
        size={Math.max(12, Math.round(size * 0.85))}
        color={color}
        style={style}
      />
    );
  }
  return <MaterialCommunityIcons accessible={false} name={name} size={size} color={color} style={style} />;
}

const duaTopicTitles = new Map(duaTopics.map((topic) => [topic.id, topic.title]));

function duaCardTitle(dua: Dua): string {
  return dua.title
    .replace(/\s*(?:\(|\[)?(?:Dua\s+)?\d+\s+of\s+\d+(?:\)|\])?\s*$/i, '')
    .trim();
}

function duaCardSubtitle(dua: Dua): string {
  const parts: string[] = [];
  if (dua.reference) {
    parts.push(dua.reference.trim());
  }
  parts.push('Hisn al-Muslim');
  const topicTitle = dua.tags[0] ? duaTopicTitles.get(dua.tags[0]) : undefined;
  if (topicTitle) {
    parts.push(topicTitle);
  }
  const countMatch = dua.title.match(/(\d+\s+of\s+\d+)/i) ?? dua.subtitle?.match(/(\d+\s+of\s+\d+)/i);
  if (countMatch) {
    parts.push(countMatch[1]);
  }
  return parts.join(' · ') || `${dua.phrases.length} ${dua.phrases.length === 1 ? 'phrase' : 'phrases'}`;
}

function duaIcon(dua: Dua): DuaIconName {
  const id = dua.id;
  if (id.startsWith('when-you-wake-up')) return 'weather-sunny';
  if (id.startsWith('when-entering-the-home')) return 'home-import-outline';
  if (id.startsWith('when-leaving-the-home')) return 'home-export-outline';
  if (id.startsWith('riding-in-a-vehicle')) return 'car-outline';
  if (id.startsWith('before-sleeping') || id.includes('sleep') || id.includes('nightmare')) return 'weather-night';
  if (id.includes('getting-dressed') || id.includes('new-clothes') || id.includes('undressing')) {
    return 'tshirt-crew-outline';
  }
  if (id.includes('athan') || id.includes('adhan')) return 'volume-high';
  if (id.includes('entering-the-mosque') || id.includes('leaving-the-mosque') || id.includes('going-to-the-mosque')) return 'mosque';
  if (id.includes('ruku') || id.includes('prostration') || id.includes('sujood') || id.includes('tashahhud')) return 'mosque';
  if (id.includes('ablution') || id.includes('wudu')) return 'water-outline';
  if (id.includes('restroom')) return 'door-open';
  if (id.includes('rain')) return 'weather-rainy';
  if (id.includes('thunder')) return 'weather-lightning';
  if (id.includes('wind')) return 'weather-windy';
  if (id.includes('crescent') || id.includes('moon') || id.includes('fast')) return 'moon-waning-crescent';
  if (id.includes('eating') || id.includes('food') || id.includes('meal') || id.includes('host')) return 'silverware-fork-knife';
  if (id.includes('drink') || id.includes('milk')) return 'cup-water';
  if (id.includes('morning')) return 'weather-sunset-up';
  if (id.includes('evening')) return 'weather-sunset-down';
  if (id.includes('travel') || id.includes('journey') || id.includes('returning')) return 'compass-outline';
  if (id.includes('market') || id.includes('town')) return 'storefront-outline';
  if (id.includes('sick') || id.includes('pain') || id.includes('illness')) return 'heart-plus-outline';
  if (id.includes('distress') || id.includes('anxiety') || id.includes('sorrow') || id.includes('worry')) return 'heart-pulse';
  if (id.includes('anger') || id.includes('angry')) return 'meditation';
  if (id.includes('debt') || id.includes('provision')) return 'wallet-outline';
  if (id.includes('forgive') || id.includes('repent') || id.includes('istighfar')) return 'heart-outline';
  if (id.includes('sneez')) return 'emoticon-happy-outline';
  if (id.includes('istikhara') || id.includes('guidance')) return 'compass-rose';
  if (id.includes('protect') || id.includes('refuge') || id.includes('evil') || id.includes('enemy')) return 'shield-check-outline';
  if (id.includes('dead') || id.includes('deceased') || id.includes('grave') || id.includes('condolence')) return 'flower-outline';
  if (id.includes('gathering') || id.includes('greet') || id.includes('marry') || id.includes('newlywed')) return 'account-group-outline';
  return duaTopicIcons[dua.tags[0]] ?? DUA_HANDS_ICON;
}

function duaIconColors(dua: Dua, theme: 'light' | 'dark', fallbackAccent: string): { icon: string; bg: string } {
  const tag = dua.tags[0];
  const isDark = theme === 'dark';
  if (tag === 'morning-and-evening' || tag === 'hajj-and-umrah' || dua.id.includes('sunny') || dua.id.includes('athan')) {
    return isDark
      ? { icon: '#E8BA6A', bg: '#3B321E' }
      : { icon: '#8A6A2F', bg: '#F4ECD8' };
  }
  if (tag === 'wudu-and-purification' || tag === 'weather-and-nature' || tag === 'travel') {
    return isDark
      ? { icon: '#7BC4E2', bg: '#1E3440' }
      : { icon: '#256682', bg: '#DFEFF6' };
  }
  if (tag === 'distress-and-anxiety' || tag === 'illness-and-healing' || tag === 'protection-and-refuge') {
    return isDark
      ? { icon: '#EF9A8E', bg: '#3C2320' }
      : { icon: '#8A3B32', bg: '#F7E3E0' };
  }
  if (tag === 'sleep-and-waking' || tag === 'fasting') {
    return isDark
      ? { icon: '#B5A8E8', bg: '#2A2540' }
      : { icon: '#52448A', bg: '#EAE6F7' };
  }
  return isDark
    ? { icon: fallbackAccent, bg: '#223B2F' }
    : { icon: fallbackAccent, bg: '#DDF0E2' };
}

function IconButton({ icon, label, onPress, color, disabled, size = 23 }: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  color: string;
  disabled?: boolean;
  size?: number;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      onPress={onPress} style={[chrome.iconButton, disabled && chrome.disabled]}>
      <MaterialCommunityIcons name={icon} color={color} size={size} />
    </Pressable>
  );
}

type ActiveBackgroundTrack = {
  surah?: number;
  ayah?: number;
  duaId?: string;
};

export default function QuranScreen({ theme, accentColor, bottomClearance = 0, reduceMotion, header, cardColors, onNotice, backgroundTrack, sharedAudio, openAudioTarget, onAudioTargetConsumed, onSelectedAudio }: {
  theme: 'light' | 'dark'; accentColor?: string; bottomClearance?: number; reduceMotion: boolean; header: ReactNode; cardColors: CardColors; onNotice: (message: string) => void;
  backgroundTrack?: ActiveBackgroundTrack;
  sharedAudio: SharedAudioController;
  openAudioTarget?:
    | { kind: 'surah'; surah: number; ayah: number; offset?: number; autoplay?: boolean; nonce: number }
    | { kind: 'dua'; duaId: string; offset?: number; autoplay?: boolean; nonce: number };
  onSelectedAudio: (track?: BackgroundAudioTrack) => void;
  onAudioTargetConsumed: (nonce: number) => void;
}) {
  const palette = theme === 'dark' ? darkPalette : lightPalette;
  const { width, height, fontScale } = useWindowDimensions();
  const compact = Math.min(width, 680) / Math.max(fontScale, 1) < 390;
  const wide = Math.min(width, 680) / Math.max(fontScale, 1) >= 570;
  const [fontLoaded] = useFonts({ M3Quran: require('./data/AmiriQuran-Regular.ttf') });
  const [section, setSection] = useState<(typeof sections)[number]>('Quran');
  const [reader, setReader] = useState<ReaderEntry>();
  const [progress, setProgress] = useState(initial);
  const styles = useMemo(
    () => createStyles(palette, fontLoaded ? 'M3Quran' : undefined, textSizes[progress.textSize] ?? 1, compact, wide, cardColors, bottomClearance),
    [palette, fontLoaded, progress.textSize, compact, wide, cardColors, bottomClearance],
  );
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [libraryView, setLibraryView] = useState<'Surah' | 'Juz'>('Surah');
  const [viewExpanded, setViewExpanded] = useState(false);
  const [filterBottom, setFilterBottom] = useState(0);
  const [panel, setPanel] = useState<'settings' | 'credits'>();
  const [chosenLetter, setChosenLetter] = useState<number>();
  const [chosenDua, setChosenDua] = useState<{ dua: Dua; offset?: number; autoplay?: boolean }>();
  const detailView = (section === 'Learn' && chosenLetter !== undefined)
    || (section === 'Duas' && chosenDua !== undefined);
  const readerScrolls = useRef(new Map<number, AyahScroll>());
  const previousSectionIndex = useRef(0);
  const sectionOpacity = useRef(new Animated.Value(1)).current;
  const sectionOffsetX = useRef(new Animated.Value(0)).current;
  const sectionOffsetY = useRef(new Animated.Value(0)).current;
  const readerOpacity = useRef(new Animated.Value(0)).current;
  const readerOffsetY = useRef(new Animated.Value(18)).current;
  const tabSelectionProgress = useRef({
    Quran: new Animated.Value(1),
    Duas: new Animated.Value(0),
    Learn: new Animated.Value(0),
    Progress: new Animated.Value(0),
  }).current;

  useEffect(() => {
    const nextIndex = sections.indexOf(section);
    const direction = nextIndex >= previousSectionIndex.current ? 1 : -1;
    previousSectionIndex.current = nextIndex;
    sectionOpacity.setValue(0);
    sectionOffsetX.setValue(direction * 14);
    sectionOffsetY.setValue(0);
    const transition = Animated.parallel([
      Animated.timing(sectionOpacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sectionOffsetX, {
        toValue: 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [section, sectionOpacity, sectionOffsetX, sectionOffsetY]);

  useEffect(() => {
    const transition = Animated.parallel(sections.map((item) => Animated.spring(
      tabSelectionProgress[item],
      {
        toValue: item === section ? 1 : 0,
        speed: 18,
        bounciness: 6,
        useNativeDriver: true,
      },
    )));
    transition.start();
    return () => transition.stop();
  }, [section, tabSelectionProgress]);

  useEffect(() => {
    if (chosenLetter === undefined) return;
    sectionOpacity.setValue(0);
    sectionOffsetX.setValue(18);
    const transition = Animated.parallel([
      Animated.timing(sectionOpacity, {
        toValue: 1,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sectionOffsetX, {
        toValue: 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [chosenLetter, sectionOpacity, sectionOffsetX]);

  useEffect(() => {
    if (!reader) return;
    readerOpacity.setValue(0);
    readerOffsetY.setValue(18);
    const transition = Animated.parallel([
      Animated.timing(readerOpacity, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(readerOffsetY, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [reader, readerOpacity, readerOffsetY]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then((raw) => {
      if (!active || !raw) return;
      const saved = JSON.parse(raw) as Partial<Progress>;
      setProgress({ ...initial, ...saved, language: saved.language && saved.language in translations ? saved.language : 'en' });
    }).catch(() => {
      if (active) onNotice('Saved Quran progress could not be loaded.');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [onNotice]);

  useEffect(() => {
    if (ready) void AsyncStorage.setItem(storageKey, JSON.stringify(progress)).catch(() => {
      onNotice('Quran progress could not be saved.');
    });
  }, [onNotice, progress, ready]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (panel) setPanel(undefined);
      else if (reader) setReader(undefined);
      else if (section === 'Duas' && chosenDua) setChosenDua(undefined);
      else if (section === 'Learn' && chosenLetter !== undefined) setChosenLetter(undefined);
      else if (viewExpanded) setViewExpanded(false);
      else return false;
      return true;
    });
    return () => subscription.remove();
  }, [panel, reader, section, chosenDua, chosenLetter, viewExpanded]);

  const matching = useMemo(() => {
    const search = searchKey(query.trim());
    return chapters.filter((chapter) => !search || String(chapter.id) === search ||
      searchKey(`${chapter.name} ${chapter.transliteration} ${chapter.translation}`).includes(search));
  }, [query]);

  function recordRead(place: Place) {
    setProgress((current) => current.lastRead && samePlace(current.lastRead, place)
      ? current : { ...current, lastRead: place });
  }

  function open(place: ReaderEntry) {
    if (!ready) return;
    Keyboard.dismiss();
    setReader(place);
    setPanel(undefined);
    recordRead({ surah: place.surah, ayah: place.ayah });
  }

  function openSurah(surah: number) {
    const scroll = readerScrolls.current.get(surah);
    open({ surah, ayah: scroll?.ayah ?? 1, scroll });
  }

  useEffect(() => {
    if (reader) {
      const chapter = chapters[reader.surah - 1];
      onSelectedAudio({
        title: chapter.transliteration, subtitle: 'Mishary Rashid Alafasy',
        surahName: chapter.transliteration, surah: chapter.id, ayah: reader.ayah,
        totalVerses: chapter.total_verses, currentTime: reader.offset,
      });
    } else if (section === 'Duas' && chosenDua) {
      const { dua, offset } = chosenDua;
      const icon = duaIconColors(dua, theme, palette.accent);
      onSelectedAudio({
        title: duaCardTitle(dua), subtitle: 'Muhammad Jumah', source: duaAudio[dua.track],
        duaId: dua.id, currentTime: offset, iconName: duaIcon(dua), iconColor: icon.icon, iconBg: icon.bg,
      });
    } else {
      onSelectedAudio(undefined);
    }
    return () => onSelectedAudio(undefined);
  }, [chosenDua, onSelectedAudio, palette.accent, reader, section, theme]);

  useEffect(() => {
    if (!openAudioTarget || !ready) return;
    setPanel(undefined);
    setViewExpanded(false);
    if (openAudioTarget.kind === 'surah') {
      setSection('Quran');
      setChosenDua(undefined);
      open({
        surah: openAudioTarget.surah,
        ayah: openAudioTarget.ayah,
        offset: openAudioTarget.offset,
        autoplay: openAudioTarget.autoplay,
      });
    } else {
      const targetDua = duas.find((item) => item.id === openAudioTarget.duaId);
      if (targetDua) {
        setReader(undefined);
        setSection('Duas');
        setChosenDua({
          dua: targetDua,
          offset: openAudioTarget.offset,
          autoplay: openAudioTarget.autoplay,
        });
      }
    }
    onAudioTargetConsumed(openAudioTarget.nonce);
  }, [onAudioTargetConsumed, openAudioTarget, ready]);

  const recordReaderScroll = useCallback((surah: number, scroll: AyahScroll) => {
    readerScrolls.current.set(surah, scroll);
  }, []);

  const bookmark = useCallback((place: Place) => {
    setProgress((current) => ({
      ...current,
      bookmarks: current.bookmarks.some((item) => samePlace(item, place))
        ? current.bookmarks.filter((item) => !samePlace(item, place)) : [...current.bookmarks, place],
    }));
  }, []);

  const toggleFavoriteDua = useCallback((duaId: string) => {
    setProgress((current) => {
      const existing = current.favoriteDuas ?? [];
      return {
        ...current,
        favoriteDuas: existing.includes(duaId)
          ? existing.filter((id) => id !== duaId)
          : [...existing, duaId],
      };
    });
  }, []);

  const favoriteDuaSet = useMemo(() => new Set(progress.favoriteDuas ?? []), [progress.favoriteDuas]);

  const recordListen = useCallback((lastListened: Place) => {
    setProgress((current) => current.lastListened &&
      samePlace(current.lastListened, lastListened) && current.lastListened.offset === lastListened.offset
      ? current : { ...current, lastListened });
  }, []);

  const nextLesson = letters.findIndex((_letter, index) => !progress.completed.includes(index));
  function openLesson(index: number) {
    setSection('Learn');
    setPanel(undefined);
    setChosenLetter(index);
  }

  function backFromDetail() {
    setPanel(undefined);
    if (section === 'Duas' && chosenDua) setChosenDua(undefined);
    else setChosenLetter(undefined);
  }

  let body: ReactNode;
  if (section === 'Duas') {
    body = (
      <DuaLibrary reduceMotion={reduceMotion} selected={chosenDua?.dua} selectedOffset={chosenDua?.offset} selectedAutoplay={chosenDua?.autoplay}
        onSelect={(dua) => setChosenDua({ dua })} theme={theme}
        styles={styles} palette={palette}
        backgroundTrack={backgroundTrack}
        sharedAudio={sharedAudio}
        favoriteDuas={favoriteDuaSet}
        onToggleFavorite={toggleFavoriteDua}
        />
    );
  } else if (section === 'Learn') {
    body = chosenLetter === undefined ? (
      <FlatList key="alphabet" data={letters} keyExtractor={(item) => item[0]}
        contentContainerStyle={styles.list}
        ListHeaderComponent={nextLesson >= 0 ? (
          <Pressable accessibilityRole="button" style={[styles.card, chrome.column]} onPress={() => openLesson(nextLesson)}>
            <Text style={styles.cardMuted}>{progress.completed.length ? 'Continue learning' : 'Start learning'}</Text>
            <Text style={styles.cardTitle}>{letters[nextLesson][1]} · Lesson {nextLesson + 1}</Text>
          </Pressable>
        ) : undefined}
        renderItem={({ item, index }) => (
          <Pressable accessibilityRole="button" style={styles.card} onPress={() => openLesson(index)}>
            <Text style={styles.arabicTile}>{item[0]}</Text>
            <View style={chrome.grow}>
              <Text style={styles.cardTitle}>{item[1]}</Text>
              <Text style={styles.cardMuted}>{item[2]}</Text>
            </View>
            <MaterialCommunityIcons name={progress.completed.includes(index) ? 'check-circle-outline' : 'chevron-right'}
              size={21} color={palette.accent} />
          </Pressable>
        )} />
    ) : (
      <LetterLesson key={chosenLetter} index={chosenLetter} styles={styles} palette={palette} onNotice={onNotice}
        completed={progress.completed.includes(chosenLetter)}
        onNavigate={openLesson}
        onComplete={() => setProgress((current) => current.completed.includes(chosenLetter)
          ? current : { ...current, completed: [...current.completed, chosenLetter] })} />
    );
  } else if (section === 'Progress') {
    body = (
      <FlatList key="progress" data={progress.bookmarks} contentContainerStyle={styles.list}
        keyExtractor={(item) => `${item.surah}:${item.ayah}`}
        ListHeaderComponent={(
          <View style={styles.stack}>
            <View style={[styles.progressLabel, { paddingHorizontal: 2 }]}>
              <MaterialCommunityIcons accessible={false} name="book-open-page-variant-outline" color={palette.accent} size={22} />
              <Text accessibilityRole="header" style={[styles.heading, styles.wrapText]}>Quran Reading</Text>
            </View>
            {progress.lastRead && (
              <ProgressLink icon="book-open-page-variant-outline" label="Continue reading" place={progress.lastRead}
                onPress={(place) => {
                  const scroll = readerScrolls.current.get(place.surah);
                  open(scroll ? { surah: place.surah, ayah: scroll.ayah, scroll } : place);
                }} styles={styles} />
            )}
            {progress.lastListened && (
              <ProgressLink icon="headphones" label="Continue listening" place={progress.lastListened} onPress={open} styles={styles} />
            )}
            {!progress.lastRead && !progress.lastListened && (
              <Text style={[styles.muted, { paddingHorizontal: 2, paddingVertical: 4 }]}>Start reading or listening to a surah to continue here.</Text>
            )}
            <View style={[styles.progressLabel, { marginTop: 8, paddingHorizontal: 2 }]}>
              <MaterialCommunityIcons accessible={false} name="school-outline" color={palette.accent} size={22} />
              <Text accessibilityRole="header" style={[styles.heading, styles.wrapText]}>Lessons</Text>
            </View>
            <View style={[styles.progressLabel, { paddingHorizontal: 2 }]}>
              <MaterialCommunityIcons accessible={false} name="check-circle-outline" color={palette.accent} size={20} />
              <Text style={[styles.muted, styles.wrapText]}>{progress.completed.length} of {letters.length} letters completed</Text>
            </View>
            {nextLesson >= 0 && (
              <Pressable accessibilityRole="button" style={styles.card} onPress={() => openLesson(nextLesson)}>
                <View style={styles.progressIcon}>
                  <MaterialCommunityIcons accessible={false} name="school-outline" color={palette.accent} size={22} />
                </View>
                <View style={chrome.grow}>
                  <Text style={styles.cardMuted}>Continue learning</Text>
                  <Text style={styles.cardTitle}>{letters[nextLesson][1]} · Lesson {nextLesson + 1}</Text>
                </View>
                <MaterialCommunityIcons accessible={false} name="chevron-right" size={21} color={palette.accent} />
              </Pressable>
            )}
            <View style={[styles.progressLabel, { marginTop: 8, paddingHorizontal: 2 }]}>
              <MaterialCommunityIcons accessible={false} name="bookmark-multiple-outline" color={palette.accent} size={22} />
              <Text accessibilityRole="header" style={[styles.heading, styles.wrapText]}>Bookmarks</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={<Text style={[styles.muted, { paddingHorizontal: 2, paddingVertical: 4 }]}>Bookmark an ayah while reading to find it here.</Text>}
        renderItem={({ item }) => <ProgressLink icon="bookmark-outline" label="Bookmarked ayah" place={item} onPress={open} styles={styles} />}
        ListFooterComponent={(
          <View style={[styles.stack, { marginTop: 8 }]}>
            <View style={[styles.progressLabel, { paddingHorizontal: 2 }]}>
              <MaterialCommunityIcons accessible={false} name="heart-outline" color={palette.accent} size={22} />
              <Text accessibilityRole="header" style={[styles.heading, styles.wrapText]}>Favourite duas</Text>
            </View>
            {favoriteDuaSet.size === 0 ? (
              <Text style={[styles.muted, { paddingHorizontal: 2, paddingVertical: 4 }]}>Mark a dua as favourite to find it here.</Text>
            ) : (
              duas.filter((dua) => favoriteDuaSet.has(dua.id)).map((dua) => {
                const iconStyle = duaIconColors(dua, theme, palette.accent);
                return (
                  <Pressable key={dua.id} accessibilityRole="button" style={styles.card} onPress={() => {
                    setSection('Duas');
                    setChosenDua({ dua });
                  }}>
                    <View style={[styles.progressIcon, { backgroundColor: iconStyle.bg }]}>
                      <DuaIcon name={duaIcon(dua)} size={22} color={iconStyle.icon} />
                    </View>
                    <View style={chrome.grow}>
                      <Text style={styles.cardTitle} numberOfLines={2}>{duaCardTitle(dua)}</Text>
                      <Text style={styles.cardMuted} numberOfLines={1}>{duaCardSubtitle(dua)}</Text>
                    </View>
                    <MaterialCommunityIcons accessible={false} name="chevron-right" size={21} color={palette.accent} />
                  </Pressable>
                );
              })
            )}
          </View>
        )} />
    );
  } else if (libraryView === 'Juz') {
    body = (
      <FlatList key="juz" data={juz} keyExtractor={(item) => String(item.id)} contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <ProgressLink label={`Juz ${item.id}`} place={item} onPress={open} styles={styles} />
        )} />
    );
  } else {
    body = (
      <FlatList key="surahs" data={matching} keyExtractor={(chapter) => String(chapter.id)}
        contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={styles.muted}>No surahs match your search.</Text>}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" style={styles.card} onPress={() => openSurah(item.id)}>
            <Text style={styles.chapterNumber}>{item.id}</Text>
            <View style={styles.chapterArabicColumn}>
              <Text accessibilityLanguage="ar" style={styles.chapterArabic}>{item.name}</Text>
            </View>
            <View style={chrome.grow}>
              <Text style={styles.cardTitle}>{item.transliteration}</Text>
              <Text style={styles.cardMuted}>{item.translation} · {item.total_verses} ayahs</Text>
            </View>
          </Pressable>
        )} />
    );
  }

  return (
    <View style={styles.screen}>
      <View style={[chrome.grow, reader && styles.hiddenLibrary]}
        pointerEvents={reader ? 'none' : 'auto'}
        accessibilityElementsHidden={!!reader || !!panel || viewExpanded}
        importantForAccessibility={reader || panel || viewExpanded ? 'no-hide-descendants' : 'auto'}>
        {!detailView && header}
        {detailView && (
          <View style={styles.toolbar}>
            <IconButton icon="arrow-left" label={section === 'Duas' ? 'Back to duas' : 'Back to Learn'}
              onPress={backFromDetail}
              color={palette.accent} />
            {section === 'Duas' && (
              <DuaIcon name={DUA_HANDS_ICON} size={21} color={palette.accent} style={styles.quranTitleIcon} />
            )}
            <Text accessibilityRole="header" style={[styles.heading, chrome.grow]}>
              {section === 'Duas' ? 'Duas' : letters[chosenLetter!][1]}
            </Text>
          </View>
        )}
        {!detailView && (
          <View accessibilityRole="tablist" style={styles.tabs}>
            {sections.map((item) => {
              const progressValue = tabSelectionProgress[item];
              const indicatorScale = progressValue.interpolate({
                inputRange: [0, 1],
                outputRange: [0.35, 1],
              });
              const tabScale = progressValue.interpolate({
                inputRange: [0, 1],
                outputRange: [0.96, 1],
              });
              return (
                <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: section === item }}
                  onPress={() => {
                    setSection(item);
                    setPanel(undefined);
                    setViewExpanded(false);
                    if (item !== 'Duas') setChosenDua(undefined);
                  }}
                  style={styles.tab}>
                  <Animated.View style={[styles.tabContent, { transform: [{ scale: tabScale }] }]}>
                    <DuaIcon name={sectionIcons[item]} size={15}
                      color={section === item ? palette.accent : palette.muted} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                      style={[section === item ? styles.title : styles.muted, styles.centered]}
                    >
                      {item}
                    </Text>
                  </Animated.View>
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.tabIndicator,
                      {
                        opacity: progressValue,
                        transform: [{ scaleX: indicatorScale }],
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        )}
        {section === 'Quran' && (
          <View style={styles.libraryHeader} onLayout={({ nativeEvent: { layout } }) => setFilterBottom(layout.y + layout.height)}>
            <View style={styles.libraryHeaderRow}>
              <Text style={[styles.heading, chrome.grow]}>{libraryView} list</Text>
              <IconButton icon="bookmark-outline" label="Bookmarks" color={palette.accent}
                onPress={() => setSection('Progress')} />
              <IconButton icon="magnify" label="Search surahs" color={palette.accent}
                onPress={() => {
                  setLibraryView('Surah');
                  setSearchOpen((value) => !value || libraryView === 'Juz');
                  setQuery('');
                }} />
              <Pressable accessibilityRole="combobox" accessibilityLabel="Reading index"
                accessibilityState={{ expanded: viewExpanded }} accessibilityValue={{ text: libraryView }}
                onPress={() => { Keyboard.dismiss(); setPanel(undefined); setViewExpanded(true); }} style={chrome.iconButton}>
                <MaterialCommunityIcons name="filter-variant" size={23} color={palette.accent} />
              </Pressable>
            </View>
          </View>
        )}
        {section === 'Quran' && searchOpen && (
          <TextInput accessibilityLabel="Search surahs" placeholder="Name or surah number" placeholderTextColor={palette.muted}
            keyboardAppearance={theme} autoFocus value={query} onChangeText={setQuery} style={styles.search} />
        )}
        <Animated.View
          style={[
            chrome.grow,
            {
              opacity: sectionOpacity,
              transform: [{ translateX: sectionOffsetX }, { translateY: sectionOffsetY }],
            },
          ]}
        >
          {ready ? body : <Text style={styles.message}>Loading Quran…</Text>}
        </Animated.View>
      </View>
      {reader && (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: readerOpacity,
              transform: [{ translateY: readerOffsetY }],
            },
          ]}
          accessibilityElementsHidden={!!panel}
          importantForAccessibility={panel ? 'no-hide-descendants' : 'auto'}>
          <View style={styles.toolbar}>
            <IconButton icon="arrow-left" label="Back to Quran" color={palette.accent}
              onPress={() => { setReader(undefined); setPanel(undefined); }} />
            <Text accessibilityRole="header" style={[styles.heading, chrome.grow]}>
              {chapters[reader.surah - 1].transliteration}
            </Text>
            <IconButton icon="information-outline" label="Content credits" color={palette.accent}
              onPress={() => setPanel('credits')} />
            <IconButton icon="cog-outline" label="Reader settings" color={palette.accent}
              onPress={() => setPanel('settings')} />
          </View>
          <SurahReader reduceMotion={reduceMotion} key={reader.surah + ':' + reader.ayah} place={reader} progress={progress}
            bottomClearance={bottomClearance}
            onRead={recordRead} onListen={recordListen} onScrollPosition={recordReaderScroll}
            onBookmark={bookmark} onOpen={open} onNotice={onNotice}
            backgroundTrack={backgroundTrack}
            sharedAudio={sharedAudio}
            palette={palette} styles={styles} />
        </Animated.View>
      )}

      {(panel || viewExpanded) && (
        <View style={styles.floatingOverlay} accessibilityViewIsModal>
          <Pressable accessible={false} style={StyleSheet.absoluteFill}
            onPress={() => { setPanel(undefined); setViewExpanded(false); }} />
          <View style={[styles.floatingCard, viewExpanded ? [styles.viewMenu, { top: filterBottom + 4 }] : styles.dialogCard]}>
            {viewExpanded ? (
              (['Surah', 'Juz'] as const).map((item) => (
                <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: item === libraryView }}
                  onPress={() => { setLibraryView(item); setViewExpanded(false); setQuery(''); setSearchOpen(false); }}
                  style={styles.viewMenuItem}>
                  <Text style={[styles.title, chrome.grow]}>{item}</Text>
                  {item === libraryView && <MaterialCommunityIcons name="check" size={18} color={palette.accent} />}
                </Pressable>
              ))
            ) : (
              <>
                <View style={styles.creditsHeader}>
                  <Text accessibilityRole="header" style={[styles.title, chrome.grow]}>
                    {panel === 'settings' ? 'Reader settings' : 'Content credits'}
                  </Text>
                  <IconButton icon="close" label={panel === 'settings' ? 'Close reader settings' : 'Close content credits'}
                    color={palette.accent} onPress={() => setPanel(undefined)} />
                </View>
                <ScrollView style={{ maxHeight: Math.min(360, height * 0.55) }} contentContainerStyle={styles.creditsList}>
                  {panel === 'settings' ? (
                    <View style={styles.settingsGroups}>
                      <View style={styles.settingsGroup}>
                        <Text style={styles.title}>Translation language</Text>
                        <View style={styles.choices}>
                          {(Object.keys(translations) as Language[]).map((language) => (
                            <Pressable key={language} accessibilityRole="radio" accessibilityState={{ checked: progress.language === language }}
                              onPress={() => setProgress((current) => ({ ...current, language }))}
                              style={[styles.settingChoice, progress.language === language && styles.settingSelected]}>
                              <Text style={styles.title}>{translations[language].label}</Text>
                            </Pressable>
                          ))}
                        </View>
                        <Text style={styles.muted}>{translations[progress.language].credit}</Text>
                      </View>
                      <View style={styles.settingsGroup}>
                        <Text style={styles.title}>Text size</Text>
                        <View style={styles.choices}>
                          {(Object.keys(textSizes) as Progress['textSize'][]).map((size) => (
                            <Pressable key={size} accessibilityRole="radio" accessibilityState={{ checked: progress.textSize === size }}
                              onPress={() => setProgress((current) => ({ ...current, textSize: size }))}
                              style={[styles.settingChoice, progress.textSize === size && styles.settingSelected]}>
                              <Text style={styles.title}>{size[0].toUpperCase() + size.slice(1)}</Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                      <View style={styles.settingSwitch}>
                        <Text style={[styles.title, chrome.grow]}>English transliteration</Text>
                        <Switch accessibilityLabel="English transliteration" value={progress.showLatin}
                          trackColor={{ false: palette.border, true: palette.accent }}
                          onValueChange={(showLatin) => setProgress((current) => ({ ...current, showLatin }))} />
                      </View>
                    </View>
                  ) : [
                    ['Tanzil Project · Uthmani Arabic', 'https://tanzil.net/docs/Text_License'],
                    [translations[progress.language].credit, 'https://quranenc.com/en/home/api'],
                    ['Quran JSON · generated English transliteration', 'https://quran-json.risanb.com/'],
                    ['Mishary Rashid Alafasy · Islamic Network', 'https://alquran.cloud/terms-and-conditions'],
                    ['Collin Fair · alignment data (CC BY 4.0)', 'https://github.com/cpfair/quran-align'],
                    ['Atef1975 · alphabet audio (CC BY-SA 4.0)', 'https://commons.wikimedia.org/wiki/File:Arabic_alphabets.ogg'],
                    ['Dua text and English · OpenDua, adapted from Hisn al-Muslim (CC BY 4.0)', 'https://opendua.hdfund.org/licence/data/'],
                    ['Recitation by Muhammad Jumah for OpenDua (CC BY 4.0)', 'https://opendua.hdfund.org/licence/audio/'],
                    ['Amiri Quran · SIL Open Font License', 'https://github.com/aliftype/amiri'],
                  ].map(([label, url]) => (
                    <Pressable key={label} accessibilityRole="link" style={styles.creditRow}
                      onPress={() => void Linking.openURL(url).catch(() => {})}>
                      <Text style={[styles.creditText, chrome.grow]}>{label}</Text>
                      <MaterialCommunityIcons accessible={false} name="open-in-new" color={palette.accent} size={15} />
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function ProgressLink({ icon, label, place, onPress, styles }: {
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string; place: Place; onPress: (place: Place) => void; styles: ScreenStyles;
}) {
  return (
    <Pressable accessibilityRole="button" style={styles.card} onPress={() => onPress(place)}>
      {icon && (
        <View style={styles.progressIcon}>
          <MaterialCommunityIcons accessible={false} name={icon} style={styles.readerAccent} size={22} />
        </View>
      )}
      <View style={chrome.grow}>
        <Text style={styles.cardMuted}>{label}</Text>
        <Text style={styles.cardTitle}>{chapters[place.surah - 1].transliteration} · Ayah {place.ayah}</Text>
      </View>
    </Pressable>
  );
}

function SurahReader({ place, progress, bottomClearance, reduceMotion, onRead, onListen, onScrollPosition, onBookmark, onOpen, onNotice, backgroundTrack, sharedAudio, palette, styles }: {
  place: ReaderEntry; progress: Progress; bottomClearance: number; reduceMotion: boolean; onRead: (place: Place) => void; onListen: (place: Place) => void;
  onScrollPosition: (surah: number, scroll: AyahScroll) => void;
  onBookmark: (place: Place) => void; onOpen: (place: Place) => void; palette: Palette; styles: ScreenStyles;
  onNotice: (message: string) => void;
  backgroundTrack?: ActiveBackgroundTrack;
  sharedAudio: SharedAudioController;
}) {
  const chapter = chapters[place.surah - 1];
  const opening = openingBasmala(chapter.id, basmala);
  const verses = useMemo(() => readSurah(place.surah, progress.language), [place.surah, progress.language]);
  const list = useRef<FlatList<Verse>>(null);
  const [track, setTrack] = useState({ ayah: place.ayah, offset: place.offset ?? 0, autoplay: place.autoplay ?? false, revision: 0 });
  const [word, setWord] = useState<Segment>();
  const [playing, setPlaying] = useState(false);
  const arabicText = useRef<ComponentRef<typeof Text>>(null);
  const textLayout = useRef<{ ayah: number; lines: RecitationLine[] } | undefined>(undefined);
  const initialOffset = useRef(place.scroll ? { x: 0, y: place.scroll.offset } : undefined);
  const scrollOffset = useRef(place.scroll?.offset ?? 0);
  const pendingScroll = useRef(place.scroll);
  const restoreFrame = useRef<number | undefined>(undefined);
  const cellLayouts = useRef(new Map<number, { y: number; height: number }>());
  const followRequest = useRef(0);
  const lastFollowedLine = useRef<string | undefined>(undefined);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryCount = useRef(0);
  const onViewableItemsChanged = useRef<NonNullable<ComponentProps<typeof FlatList<Verse>>['onViewableItemsChanged']>>(({ viewableItems }) => {
    if (!pendingScroll.current && viewableItems[0]) onRead({ surah: place.surah, ayah: viewableItems[0].item.id });
  }).current;

  useEffect(() => () => {
    clearTimeout(retry.current);
    if (restoreFrame.current !== undefined) cancelAnimationFrame(restoreFrame.current);
    followRequest.current += 1;
  }, []);

  const restoreScroll = useCallback(() => {
    const target = pendingScroll.current;
    if (!target || !cellLayouts.current.has(target.ayah) || restoreFrame.current !== undefined) return;
    restoreFrame.current = requestAnimationFrame(() => {
      restoreFrame.current = undefined;
      if (pendingScroll.current !== target) return;
      const cell = cellLayouts.current.get(target.ayah);
      if (!cell) return;
      // Virtualized rows above the anchor may initially have estimated heights.
      const offset = Math.max(0, cell.y + Math.min(target.inset, cell.height + quranListGap));
      pendingScroll.current = undefined;
      scrollOffset.current = offset;
      list.current?.scrollToOffset({ offset, animated: false });
    });
  }, []);

  const AyahCell = useCallback(({ item, onLayout, ...props }: AyahCellProps) => {
    const { style, children, onFocusCapture } = props;
    return (
      <View style={style} onFocusCapture={onFocusCapture} onLayout={(event) => {
        onLayout?.(event);
        const { y, height } = event.nativeEvent.layout;
        cellLayouts.current.set(item.id, { y, height });
        restoreScroll();
      }}>{children}</View>
    );
  }, [restoreScroll]);

  function saveScroll(offset: number) {
    scrollOffset.current = offset;
    if (pendingScroll.current) return;
    let anchor: { ayah: number; y: number } | undefined;
    for (const [ayah, { y, height }] of cellLayouts.current) {
      if ((ayah === 1 && offset <= y) || (y <= offset && offset < y + height + quranListGap)) {
        if (!anchor || y > anchor.y) anchor = { ayah, y };
      }
    }
    if (anchor) onScrollPosition(chapter.id, { ayah: anchor.ayah, offset, inset: offset - anchor.y });
  }

  function revealWordLine(layout = textLayout.current) {
    const request = ++followRequest.current;
    if (!playing || !word || !layout || layout.ayah !== track.ayah) return;
    const line = lineForWord(verses[track.ayah - 1].text, word[0], layout.lines);
    const viewport = list.current?.getNativeScrollRef();
    if (!line || !viewport || !arabicText.current) return;
    const lineKey = `${track.ayah}:${line.y}:${bottomClearance}`;
    if (lastFollowedLine.current === lineKey) return;
    viewport.measureInWindow((_x, viewportY, _width, height) => {
      arabicText.current?.measureInWindow((_textX, textY) => {
        if (request !== followRequest.current) return;
        const target = scrollForLine(scrollOffset.current, Math.max(0, height - bottomClearance - 12), textY + line.y - viewportY, line.height);
        lastFollowedLine.current = lineKey;
        if (target !== undefined) list.current?.scrollToOffset({ offset: target, animated: !reduceMotion });
      });
    });
  }

  useEffect(() => {
    revealWordLine();
    return () => { followRequest.current += 1; };
  }, [bottomClearance, playing, reduceMotion, track.ayah, verses, word]);

  const reveal = useCallback((ayah: number) => {
    pendingScroll.current = undefined;
    clearTimeout(retry.current);
    retryCount.current = 0;
    list.current?.scrollToIndex({ index: ayah - 1, viewPosition: 0.12, animated: !reduceMotion });
  }, [reduceMotion]);

  const syncPlayingAyah = useEffectEvent((ayah: number) => {
    if (track.ayah === ayah) return;
    setWord(undefined);
    setTrack((current) => ({ ...current, ayah, offset: 0, autoplay: false }));
    onListen({ surah: chapter.id, ayah });
    reveal(ayah);
  });
  const playingAyah = backgroundTrack?.surah === chapter.id ? backgroundTrack.ayah : undefined;
  useEffect(() => {
    if (playingAyah !== undefined) syncPlayingAyah(playingAyah);
  }, [playingAyah]);

  const play = useCallback((ayah: number) => {
    if (ayah < 1 || ayah > verses.length) return;
    setWord(undefined);
    setPlaying(false);
    setTrack((previous) => ({ ayah, offset: 0, autoplay: true, revision: previous.revision + 1 }));
    onListen({ surah: chapter.id, ayah });
    reveal(ayah);
  }, [chapter.id, onListen, reveal, verses.length]);

  const toggleBookmark = useCallback((ayah: number) => {
    onBookmark({ surah: chapter.id, ayah });
  }, [chapter.id, onBookmark]);

  const bookmarkedAyahs = useMemo(() => new Set(progress.bookmarks
    .filter((bookmark) => bookmark.surah === chapter.id).map((bookmark) => bookmark.ayah)), [chapter.id, progress.bookmarks]);

  return (
    <View style={chrome.grow}>
      <FlatList ref={list} data={verses} initialScrollIndex={place.ayah > 1 ? place.ayah - 1 : undefined}
        initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7}
        contentOffset={initialOffset.current}
        CellRendererComponent={AyahCell}
        contentContainerStyle={[styles.list, { paddingBottom: 24 + bottomClearance }]} viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        onScroll={(event) => saveScroll(Math.max(0, event.nativeEvent.contentOffset.y))}
        onScrollBeginDrag={() => {
          pendingScroll.current = undefined;
          lastFollowedLine.current = undefined;
          followRequest.current += 1;
        }}
        scrollEventThrottle={16}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
          if (retryCount.current++ < 5) {
            clearTimeout(retry.current);
            retry.current = setTimeout(() => list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.12 }), 100);
          }
        }}
        keyExtractor={(verse) => String(verse.id)}
        ListHeaderComponent={<View style={styles.chapterHeading}>
          <Text style={[styles.arabic, styles.centered]} accessibilityLanguage="ar">{chapter.name}</Text>
          <Text style={[styles.cardMuted, styles.centered]}>{chapter.translation} · {chapter.total_verses} ayahs</Text>
          {Platform.OS !== 'web' && <DownloadControls chapter={chapter} styles={styles} onNotice={onNotice} />}
          {opening && (
            <View style={styles.basmala}>
              <Text style={[styles.arabic, styles.centered]} accessibilityLanguage="ar">{opening}</Text>
            </View>
          )}
        </View>}
        ListFooterComponent={chapter.id < chapters.length ? (
          <Pressable accessibilityRole="button" onPress={() => onOpen({ surah: chapter.id + 1, ayah: 1 })} style={[styles.choice, styles.cardSurface]}>
            <Text style={styles.cardTitle}>Next surah · {chapters[chapter.id].transliteration}</Text>
          </Pressable>
        ) : undefined}
        renderItem={({ item }) => {
          const current = item.id === track.ayah;
          return (
            <AyahRow verse={item} surah={chapter.id} saved={bookmarkedAyahs.has(item.id)}
              activeWord={current ? word : undefined} playing={current && playing}
              textRef={current ? arabicText : undefined}
              onTextLayout={current ? ({ nativeEvent }) => {
                const layout = { ayah: item.id, lines: nativeEvent.lines };
                textLayout.current = layout;
                revealWordLine(layout);
              } : undefined}
              language={progress.language} showLatin={progress.showLatin}
              onPlay={play} onBookmark={toggleBookmark} accent={palette.accent} styles={styles} />
          );
        }} />
      <Recitation key={track.revision} chapter={chapter} ayah={track.ayah} offset={track.offset} autoplay={track.autoplay}
        onPosition={(offset) => onListen({ surah: chapter.id, ayah: track.ayah, offset })}
        onWord={setWord} onPlaying={setPlaying} onResume={() => reveal(track.ayah)}
        backgroundTrack={backgroundTrack} sharedAudio={sharedAudio} />
    </View>
  );
}

const AyahRow = memo(function AyahRow({ verse, surah, saved, activeWord, playing, textRef, onTextLayout,
  language, showLatin, onPlay, onBookmark, accent, styles }: {
  verse: Verse; surah: number; saved: boolean; activeWord?: Segment; playing: boolean;
  textRef?: ComponentProps<typeof Text>['ref']; onTextLayout?: ComponentProps<typeof Text>['onTextLayout'];
  language: Language; showLatin: boolean; onPlay: (ayah: number) => void; onBookmark: (ayah: number) => void;
  accent: string; styles: ScreenStyles;
}) {
  const [lineRules, setLineRules] = useState<number[]>([]);
  const handleTextLayout: NonNullable<ComponentProps<typeof Text>['onTextLayout']> = (event) => {
    const { lines } = event.nativeEvent;
    const rules = lines.slice(1).map((next, index) => {
      const previous = lines[index];
      return (previous.y + previous.height + next.y) / 2;
    });
    setLineRules((current) =>
      current.length === rules.length && current.every((top, index) => top === rules[index]) ? current : rules);
    onTextLayout?.(event);
  };
  let wordIndex = -1;
  return (
    <View style={[styles.ayah, playing && styles.activeAyah]}>
      <View style={styles.ayahHeader}>
        <Text style={[styles.cardMuted, chrome.grow]}>Ayah {surah}:{verse.id}</Text>
        <IconButton icon="play-circle-outline" label={`Play ayah ${verse.id}`} color={accent}
          onPress={() => onPlay(verse.id)} />
        <IconButton icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Remove bookmark' : 'Bookmark ayah'}
          color={accent} onPress={() => onBookmark(verse.id)} />
      </View>
      <View>
        {lineRules.map((top, index) => (
          <View key={index} pointerEvents="none" style={[styles.verseLineRule, { top }]} />
        ))}
        <Text ref={textRef} style={[styles.arabic, styles.verseArabic]}
          accessibilityLanguage="ar" accessibilityLabel={verse.text} onTextLayout={handleTextLayout}>
          {activeWord ? verse.text.split(/(\s+)/u).map((token, index) => {
            if (!token || /^\s+$/u.test(token)) return token;
            wordIndex += 1;
            return wordIndex >= activeWord[0] && wordIndex < activeWord[1]
              ? <Text key={index} style={styles.highlight}>{token}</Text> : token;
          }) : verse.text}
        </Text>
      </View>
      {showLatin && <Text style={styles.latin}>{verse.latin}</Text>}
      <Text style={styles.translation} accessibilityLanguage={language}>{verse.translation}</Text>
    </View>
  );
});

function DownloadControls({ chapter, styles, onNotice }: {
  chapter: Chapter; styles: ScreenStyles; onNotice: (message: string) => void;
}) {
  const total = chapter.total_verses;
  const [count, setCount] = useState(() => {
    try { return downloadedAyahs(chapter.id, total); } catch { return 0; }
  });
  const [running, setRunning] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function start() {
    if (controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setRunning(true);
    try {
      await downloadSurah(chapter.id, total, request.signal, setCount);
    } catch {
      if (!request.signal.aborted) onNotice('Download interrupted. Check your connection and available storage.');
    } finally {
      controller.current = null;
      setRunning(false);
    }
  }

  function remove() {
    try {
      removeDownloadedAudio(chapter.id);
      setCount(0);
    } catch {
      onNotice('The download could not be removed.');
    }
  }

  return (
    <View style={styles.download}>
      <View style={styles.choices}>
        {running ? (
          <Pressable accessibilityRole="button" onPress={() => controller.current?.abort()}>
            <Text style={[styles.link, styles.readerAccent]}>Cancel download</Text>
          </Pressable>
        ) : count < total ? (
          <Pressable accessibilityRole="button" onPress={() => void start()}>
            <Text style={[styles.link, styles.readerAccent]}>{count > 0 ? 'Resume download' : 'Download recitation'}</Text>
          </Pressable>
        ) : <Text style={styles.cardMuted}>Available offline</Text>}
        {!running && count > 0 && (
          <Pressable accessibilityRole="button" onPress={remove}><Text style={[styles.link, styles.readerAccent]}>Remove audio</Text></Pressable>
        )}
      </View>
      {count > 0 && count < total && <Text style={styles.cardMuted}>{count} of {total} ayahs downloaded</Text>}
    </View>
  );
}

function Recitation({ chapter, ayah, offset, autoplay, onPosition, onWord, onPlaying, onResume, backgroundTrack, sharedAudio }: {
  chapter: Chapter; ayah: number; offset: number; autoplay: boolean;
  backgroundTrack?: ActiveBackgroundTrack;
  sharedAudio: SharedAudioController;
  onPosition: (seconds: number) => void;
  onWord: (word: Segment | undefined) => void; onPlaying: (playing: boolean) => void;
  onResume: () => void;
}) {
  const { playTrack } = sharedAudio;
  const isCurrentAyah = backgroundTrack?.surah === chapter.id && backgroundTrack.ayah === ayah;
  const status = isCurrentAyah ? sharedAudio.status : undefined;
  const segments = useMemo(() => wordSegments(chapter.id, ayah), [chapter.id, ayah]);
  const word = status?.playing && !status.isBuffering ? activeSegment(segments, status.currentTime) : undefined;
  const started = useRef(false);
  const lastStoredSecond = useRef(Math.floor(offset));
  const recordPosition = useEffectEvent((seconds: number) => onPosition(seconds));
  const start = useEffectEvent(() => beginPlayback());

  function beginPlayback() {
    onResume();
    onPosition(offset);
    playTrack({
      title: `${chapter.transliteration} · Ayah ${ayah}`,
      subtitle: 'Quran Recitation',
      currentTime: offset,
      iconName: 'book-open-page-variant-outline',
      surah: chapter.id,
      ayah,
      totalVerses: chapter.total_verses,
      surahName: chapter.transliteration,
      rate: backgroundTrack?.surah === chapter.id ? sharedAudio.status.playbackRate : undefined,
      repeat: backgroundTrack?.surah === chapter.id && sharedAudio.status.loop === 'single',
    });
  }

  useEffect(() => {
    if (!autoplay || started.current) return;
    started.current = true;
    if (!isCurrentAyah || offset === 0) start();
  }, [autoplay, isCurrentAyah, offset]);
  useEffect(() => { onWord(word); }, [onWord, word]);
  useEffect(() => { onPlaying(status?.playing ?? false); }, [onPlaying, status?.playing]);
  useEffect(() => {
    if (!status?.playing) return;
    const second = Math.floor(status.currentTime);
    if (Math.abs(second - lastStoredSecond.current) >= 5) {
      lastStoredSecond.current = second;
      recordPosition(second);
    }
  }, [status?.currentTime, status?.playing]);

  return null;
}

type LessonClip = { id: string; source: number | { uri: string }; startMs: number; endMs: number };
type ClipStatus = 'loading' | 'playing' | 'error';

function LessonExcerpt({ clip, onStatus, onFinish }: {
  clip: LessonClip; onStatus: (status: ClipStatus) => void; onFinish: () => void;
}) {
  const player = useAudioPlayer(clip.source, { updateInterval: 25 });
  const status = useAudioPlayerStatus(player);
  const starting = useRef(false);
  const ended = useRef(false);
  const report = useEffectEvent(onStatus);
  const finish = useEffectEvent(onFinish);

  useEffect(() => {
    if (status.playing) {
      report('playing');
      return;
    }
    const timeout = setTimeout(() => {
      ended.current = true;
      player.pause();
      report('error');
    }, 12_000);
    return () => clearTimeout(timeout);
  }, [player, status.playing]);

  useEffect(() => {
    if (status.error) {
      ended.current = true;
      report('error');
      return;
    }
    if (!status.isLoaded || starting.current || ended.current) return;
    starting.current = true;
    let active = true;
    void player.seekTo(clip.startMs / 1000, 0, 0).then(() => {
      if (active && !ended.current && AppState.currentState === 'active') player.play();
    }).catch(() => { if (active) report('error'); });
    return () => { active = false; };
  }, [clip.startMs, player, status.error, status.isLoaded]);

  useEffect(() => {
    if (ended.current || !starting.current) return;
    if (status.currentTime * 1000 >= clip.endMs || status.didJustFinish) {
      ended.current = true;
      player.pause();
      finish();
    }
  }, [clip.endMs, player, status.currentTime, status.didJustFinish]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        ended.current = true;
        player.pause();
        finish();
      }
    });
    return () => subscription.remove();
  }, [player]);
  return null;
}

function LetterLesson({ index, styles, palette, completed, onComplete, onNavigate, onNotice }: {
  index: number; styles: ScreenStyles; palette: Palette; completed: boolean; onComplete: () => void;
  onNavigate: (index: number) => void;
  onNotice: (message: string) => void;
}) {
  const [glyph, name, guidance] = letters[index];
  const [clip, setClip] = useState<LessonClip & { attempt: number }>();
  const [status, setStatus] = useState<ClipStatus>('loading');
  const nextAttempt = useRef(0);
  const forms = letterForms(glyph);
  const exampleLetter = glyph === 'ا' ? 'ب' : glyph;
  const examples = lessonExamples[glyph];
  const letterActive = clip?.id === 'letter' && status !== 'error';

  function playExcerpt(sample: LessonClip) {
    if (clip?.id === sample.id && status !== 'error') {
      setClip(undefined);
      return;
    }
    setStatus('loading');
    setClip({ ...sample, attempt: ++nextAttempt.current });
  }

  function wordSource(surah: number, ayah: number) {
    const remote = recitationUri(surah, ayah);
    try { return offlineAudioUri(surah, ayah) ?? remote; } catch { return remote; }
  }

  return (
    <ScrollView contentContainerStyle={styles.list}>
      {clip && (
        <LessonExcerpt key={clip.attempt} clip={clip}
          onStatus={(next) => {
            if (nextAttempt.current !== clip.attempt) return;
            setStatus(next);
            if (next === 'error') onNotice(clip.id === 'letter'
              ? 'The letter recording could not play. Tap to retry.'
              : 'Audio could not load. Tap Play to retry.');
          }}
          onFinish={() => setClip((current) => current?.attempt === clip.attempt ? undefined : current)} />
      )}
      <View style={[styles.lessonCard, styles.lesson]}>
        <Text style={styles.muted}>Lesson {index + 1} of {letters.length}</Text>
        <Text accessibilityLanguage="ar" style={styles.lessonLetter}>{glyph}</Text>
        <Text style={styles.heading}>{name}</Text>
        <Text style={styles.translation}>{guidance}</Text>
        <Pressable accessibilityRole="button"
          accessibilityLabel={letterActive ? 'Stop letter name' : `Listen to the name of ${name}`}
          style={styles.lessonAudioAction} onPress={() => playExcerpt({
            id: 'letter',
            source: require('./data/alphabet.mp3'),
            startMs: letterAudioBoundaries[index] * 1000,
            endMs: letterAudioBoundaries[index + 1] * 1000,
          })}>
          <MaterialCommunityIcons name={letterActive ? 'stop-circle' : 'play-circle'} size={24} color={palette.accent} />
          <Text style={[styles.title, styles.wrapText]}>{letterActive ? 'Stop' : 'Listen to the letter name'}</Text>
        </Pressable>
      </View>
      <View style={styles.lessonCard}>
        <Text accessibilityRole="header" style={styles.title}>Listen and repeat</Text>
        <Text style={styles.muted}>
          {soundComparisons[glyph] ?? 'Listen for the highlighted letter. Say its sound, then repeat the whole word.'}
        </Text>
        {examples.map(([surah, ayah, position, pronunciation, meaning]) => {
          const recording = timedWord(surah, ayah, position);
          if (!recording) return null;
          const id = `${surah}:${ayah}:${position}`;
          const selected = clip?.id === id;
          const active = selected && status !== 'error';
          const parts = splitLessonWord(recording.text, glyph);
          return (
            <View key={id} style={styles.wordExample}>
              <View style={styles.ayahHeader}>
                <Text style={[styles.exampleWord, chrome.grow]} accessibilityLanguage="ar" accessibilityLabel={recording.text}>
                  {parts ? <>{parts[0]}<Text style={styles.highlight}>{parts[1]}</Text>{parts[2]}</> : recording.text}
                </Text>
                <IconButton icon={active ? 'stop-circle' : 'play-circle'}
                  label={active ? `Stop ${pronunciation}` : `Listen to ${pronunciation}`} color={palette.accent}
                  onPress={() => playExcerpt({ id, source: { uri: wordSource(surah, ayah) }, ...recording })} />
              </View>
              <Text style={styles.title}>{pronunciation} · {meaning}</Text>
              <Text style={styles.muted}>Quran {surah}:{ayah}</Text>
              {selected && status === 'loading' && (
                <Text accessibilityLiveRegion="polite" style={styles.muted}>Loading pronunciation…</Text>
              )}
            </View>
          );
        })}
        <Text style={styles.muted}>Ā, ī and ū are long vowels. ʿ marks ʿayn and ʾ marks hamzah. Listen for how a word ends when the reciter pauses.</Text>
      </View>
      <View style={styles.lessonCard}>
        <Text accessibilityRole="header" style={styles.title}>Written forms</Text>
        <View style={styles.writtenForms}>
          {forms.map((form) => (
            <View key={form.label} style={styles.formTile}>
              <Text accessibilityLanguage={form.glyph ? 'ar' : undefined}
                style={form.glyph ? styles.formGlyph : styles.muted}>
                {form.glyph ?? '—'}
              </Text>
              <Text style={[styles.muted, styles.centered]}>{form.label}</Text>
            </View>
          ))}
        </View>
        {!forms[1].glyph && (
          <Text style={styles.muted}>This letter can join on its right and leaves a break before the next letter on its left.</Text>
        )}
        {glyph === 'ا' && (
          <Text style={styles.muted}>Alif can represent a long ā. Hamzah (ء) is a glottal stop and can be written on alif, as in أ and إ.</Text>
        )}
        {glyph === 'ت' && (
          <Text style={styles.muted}>Tāʾ marbūṭah (ة) occurs at the end of a word. In connected reading it can sound like t, while at a pause it is read without the t.</Text>
        )}
      </View>
      <View style={styles.lessonCard}>
        <Text accessibilityRole="header" style={styles.title}>Practice short vowels</Text>
        {glyph === 'ا' && <Text style={styles.muted}>These examples use Bāʾ as the consonant.</Text>}
        {shortVowels.map((vowel) => (
          <View key={vowel.name} style={styles.vowelRow}>
            <Text accessibilityLanguage="ar" style={styles.formGlyph}>{exampleLetter + vowel.mark}</Text>
            <View style={chrome.grow}>
              <Text style={styles.title}>{vowel.name} · {vowel.sound}</Text>
              <Text style={styles.muted}>{vowel.location}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.lessonNavigation}>
        <IconButton icon="chevron-left" label="Previous lesson" disabled={index === 0}
          color={palette.accent} onPress={() => onNavigate(index - 1)} />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: completed }}
          disabled={completed} onPress={onComplete} style={[styles.choice, styles.cardSurface, chrome.grow]}>
          <Text style={styles.lessonCompletion}>{completed ? 'Lesson completed' : 'Mark lesson complete'}</Text>
        </Pressable>
        <IconButton icon="chevron-right" label="Next lesson" disabled={index === letters.length - 1}
          color={palette.accent} onPress={() => onNavigate(index + 1)} />
      </View>
    </ScrollView>
  );
}

function DuaLibrary({ reduceMotion, selected, selectedOffset, selectedAutoplay, onSelect, theme, styles, palette, backgroundTrack, sharedAudio, favoriteDuas, onToggleFavorite }: {
  reduceMotion: boolean;
  selected?: Dua;
  selectedOffset?: number;
  selectedAutoplay?: boolean;
  onSelect: (dua: Dua) => void;
  theme: 'dark' | 'light';
  styles: ScreenStyles;
  palette: Palette;
  backgroundTrack?: ActiveBackgroundTrack;
  sharedAudio: SharedAudioController;
  favoriteDuas: Set<string>;
  onToggleFavorite: (duaId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [topic, setTopic] = useState('');
  const [topicMenuOpen, setTopicMenuOpen] = useState(false);
  const [topicFilterBottom, setTopicFilterBottom] = useState(0);
  const detailOpacity = useRef(new Animated.Value(0)).current;
  const detailOffsetX = useRef(new Animated.Value(20)).current;
  const list = useRef<FlatList<{ type: 'header'; id: string; title: string } | { type: 'dua'; id: string; dua: Dua }>>(null);

  useEffect(() => {
    if (!selected) return;
    detailOpacity.setValue(0);
    detailOffsetX.setValue(20);
    const transition = Animated.parallel([
      Animated.timing(detailOpacity, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(detailOffsetX, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [selected, detailOpacity, detailOffsetX]);
  const activeTopicTitle = duaTopics.find((item) => item.id === topic)?.title;
  const terms = searchKey(query.trim()).split(/\s+/).filter(Boolean);
  const filtered = duas.filter((dua) => (!topic || dua.tags.includes(topic))
    && terms.every((term) => duaSearchText.get(dua.id)?.includes(term)));
  const matches = useMemo(() => {
    const favs: Dua[] = [];
    const rest: Dua[] = [];
    for (const dua of filtered) {
      if (favoriteDuas.has(dua.id)) favs.push(dua);
      else rest.push(dua);
    }
    const items: Array<{ type: 'header'; id: string; title: string } | { type: 'dua'; id: string; dua: Dua }> = [];
    if (favs.length > 0) {
      items.push({ type: 'header', id: 'header-favourites', title: 'Favourites' });
      for (const dua of favs) items.push({ type: 'dua', id: dua.id, dua });
      if (rest.length > 0) {
        items.push({ type: 'header', id: 'header-all', title: activeTopicTitle ?? 'All duas' });
        for (const dua of rest) items.push({ type: 'dua', id: dua.id, dua });
      }
    } else {
      for (const dua of filtered) items.push({ type: 'dua', id: dua.id, dua });
    }
    return items;
  }, [filtered, favoriteDuas, activeTopicTitle]);

  const handleToggleFavorite = useCallback((duaId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onToggleFavorite(duaId);
  }, [onToggleFavorite]);

  function filterByTopic(id: string) {
    setTopic(id);
    setTopicMenuOpen(false);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }

  return (
    <View style={chrome.grow}>
      <View style={[chrome.grow, selected && styles.hiddenLibrary]}
        pointerEvents={selected ? 'none' : 'auto'}
        accessibilityElementsHidden={!!selected || topicMenuOpen}
        importantForAccessibility={selected || topicMenuOpen ? 'no-hide-descendants' : 'auto'}>
        <View style={styles.libraryHeader} onLayout={({ nativeEvent: { layout } }) => setTopicFilterBottom(layout.y + layout.height)}>
          <View style={styles.libraryHeaderRow}>
            <Text style={[styles.heading, chrome.grow]} numberOfLines={1}>
              {activeTopicTitle ?? 'All duas'}
            </Text>
            <IconButton icon="magnify" label="Search duas" color={palette.accent}
              onPress={() => {
                setSearchOpen((value) => !value);
                setQuery('');
              }} />
            <Pressable accessibilityRole="combobox" accessibilityLabel="Filter duas by topic"
              accessibilityState={{ expanded: topicMenuOpen }} accessibilityValue={{ text: activeTopicTitle ?? 'All' }}
              onPress={() => { Keyboard.dismiss(); setTopicMenuOpen(true); }} style={chrome.iconButton}>
              <MaterialCommunityIcons name="filter-variant" size={23} color={palette.accent} />
            </Pressable>
          </View>
        </View>
        {searchOpen && (
          <TextInput accessibilityLabel="Search duas" placeholder="Search duas" placeholderTextColor={palette.muted}
            keyboardAppearance={theme} autoFocus value={query} onChangeText={(value) => {
              setQuery(value);
              list.current?.scrollToOffset({ offset: 0, animated: false });
            }} style={styles.search} />
        )}
        <FlatList ref={list} data={matches} keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled"
          initialNumToRender={10} maxToRenderPerBatch={10} windowSize={7}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.muted}>No duas match your search.</Text>}
          renderItem={({ item }) => {
            if (item.type === 'header') {
              return (
                <Text style={[styles.muted, { paddingHorizontal: 4, paddingTop: 6, paddingBottom: 2, fontWeight: '600', letterSpacing: 0.4 }]}>
                  {item.title}
                </Text>
              );
            }
            const dua = item.dua;
            const iconStyle = duaIconColors(dua, theme, palette.accent);
            const isFav = favoriteDuas.has(dua.id);
            return (
              <Pressable accessibilityRole="button" style={styles.card} onPress={() => {
                Keyboard.dismiss();
                onSelect(dua);
              }}>
                <View style={[styles.progressIcon, { backgroundColor: iconStyle.bg }]}>
                  <DuaIcon name={duaIcon(dua)} size={22} color={iconStyle.icon} />
                </View>
                <View style={chrome.grow}>
                  <Text style={styles.cardTitle} numberOfLines={2}>{duaCardTitle(dua)}</Text>
                  <Text style={styles.cardMuted} numberOfLines={1}>{duaCardSubtitle(dua)}</Text>
                </View>
                <IconButton icon={isFav ? 'heart' : 'heart-outline'}
                  label={isFav ? 'Remove from favourites' : 'Add to favourites'}
                  color={palette.accent} onPress={() => handleToggleFavorite(dua.id)} />
                <MaterialCommunityIcons accessible={false} name="chevron-right" size={21} color={palette.accent} />
              </Pressable>
            );
          }} />
      </View>
      {topicMenuOpen && !selected && (
        <View style={styles.floatingOverlay} accessibilityViewIsModal>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setTopicMenuOpen(false)} />
          <View style={[styles.floatingCard, styles.viewMenu, styles.duaTopicMenu, { top: topicFilterBottom + 4, maxHeight: 340 }]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              {[{ id: '', title: 'All' }, ...duaTopics].map(({ id, title }) => (
                <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: topic === id }}
                  onPress={() => filterByTopic(id)} style={styles.viewMenuItem}>
                  <DuaIcon name={duaTopicIcons[id] ?? 'view-grid-outline'} color={palette.accent} size={17} />
                  <Text style={[styles.title, chrome.grow]}>{title}</Text>
                  {topic === id && <MaterialCommunityIcons name="check" size={18} color={palette.accent} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      )}
      {selected && (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: detailOpacity,
              transform: [{ translateX: detailOffsetX }],
            },
          ]}
        >
          <DuaDetail reduceMotion={reduceMotion} key={selected.id} dua={selected} initialOffset={selectedOffset} autoplay={selectedAutoplay}
            theme={theme} styles={styles} palette={palette}
            backgroundTrack={backgroundTrack}
            sharedAudio={sharedAudio}
            isFavorite={favoriteDuas.has(selected.id)}
            onToggleFavorite={() => onToggleFavorite(selected.id)}
            />
        </Animated.View>
      )}
    </View>
  );
}

function DuaDetail({ reduceMotion, dua, initialOffset, autoplay, theme, styles, palette, backgroundTrack, sharedAudio, isFavorite, onToggleFavorite }: {
  reduceMotion: boolean;
  dua: Dua;
  initialOffset?: number;
  autoplay?: boolean;
  theme: 'dark' | 'light';
  styles: ScreenStyles;
  palette: Palette;
  backgroundTrack?: ActiveBackgroundTrack;
  sharedAudio: SharedAudioController;
  isFavorite: boolean;
  onToggleFavorite: () => void;
}) {
  const iconStyle = duaIconColors(dua, theme, palette.accent);
  const isSharedDuaActive = backgroundTrack?.duaId === dua.id;
  const { playTrack } = sharedAudio;
  const status = isSharedDuaActive ? sharedAudio.status : undefined;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const viewport = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  const lastFollowedLine = useRef<string | undefined>(undefined);
  const arabicNodes = useRef(new Map<number, ComponentRef<typeof Text>>());
  const arabicLines = useRef(new Map<number, RecitationLine[]>());
  const extraTranslations = everydayDuaTranslations[dua.track];
  const phrases = useMemo(() => {
    let firstWord = 0;
    return dua.phrases.map((phrase) => {
      const tokens = phrase.arabic.trim().split(/(\s+)/u);
      const range = { firstWord, tokens };
      firstWord += (tokens.length + 1) / 2;
      return range;
    });
  }, [dua.phrases]);
  const timings = duaWordTimings[dua.id];
  const word = status?.playing && !status.isBuffering && timings
    ? activeSegment(timings, status.currentTime)
    : undefined;

  useEffect(() => {
    if (!word) return;
    const index = phrases.findIndex((phrase, i) => phrase.firstWord <= word[0]
      && (phrases[i + 1]?.firstWord ?? Infinity) > word[0]);
    const text = arabicNodes.current.get(index);
    const lines = arabicLines.current.get(index);
    const scrollViewport = viewport.current;
    if (!text || !scrollViewport || !lines) return;
    const line = lineForWord(dua.phrases[index].arabic.trim(), word[0] - phrases[index].firstWord, lines);
    if (!line) return;
    const lineKey = `${index}:${line.y}:${styles.list.paddingBottom}`;
    if (lastFollowedLine.current === lineKey) return;
    let active = true;
    scrollViewport.measureInWindow((_x, viewportY, _width, height) => {
      text.measureInWindow((_textX, textY) => {
        if (!active) return;
        const target = scrollForLine(offset.current, height - styles.list.paddingBottom,
          textY + line.y - viewportY, line.height);
        lastFollowedLine.current = lineKey;
        if (target !== undefined) scroll.current?.scrollTo({ y: target, animated: !reduceMotion });
      });
    });
    return () => { active = false; };
  }, [dua.phrases, phrases, reduceMotion, styles.list.paddingBottom, word]);

  function beginDua() {
    playTrack({
      title: duaCardTitle(dua),
      subtitle: duaCardSubtitle(dua),
      source: duaAudio[dua.track],
      currentTime: initialOffset,
      iconName: duaIcon(dua),
      iconColor: iconStyle.icon,
      iconBg: iconStyle.bg,
      duaId: dua.id,
    });
  }

  const begin = useEffectEvent(() => beginDua());
  const duaAutoplayStarted = useRef(false);
  useEffect(() => {
    if (!autoplay || duaAutoplayStarted.current) return;
    duaAutoplayStarted.current = true;
    if (!isSharedDuaActive) begin();
  }, [autoplay, isSharedDuaActive]);
  return (
    <View ref={viewport} collapsable={false} style={chrome.grow}>
    <ScrollView ref={scroll} scrollEventThrottle={16}
      onScrollBeginDrag={() => { lastFollowedLine.current = undefined; }}
      onScroll={({ nativeEvent }) => { offset.current = nativeEvent.contentOffset.y; }}
      contentContainerStyle={styles.list}>
      <View style={styles.lessonCard}>
        <View style={styles.duaHeading}>
          <View style={[styles.progressIcon, { backgroundColor: iconStyle.bg }]}>
            <DuaIcon name={duaIcon(dua)} color={iconStyle.icon} size={22} />
          </View>
          <Text accessibilityRole="header" style={[styles.heading, chrome.grow]}>{duaCardTitle(dua)}</Text>
          <IconButton icon={isFavorite ? 'heart' : 'heart-outline'}
            label={isFavorite ? 'Remove from favourites' : 'Add to favourites'}
            color={palette.accent} onPress={onToggleFavorite} />
        </View>
        {dua.subtitle && <Text style={styles.title}>{dua.subtitle}</Text>}
        {dua.context && dua.context !== dua.subtitle && <Text style={styles.muted}>{dua.context}</Text>}
        {dua.phrases.map((phrase, index) => (
          <View key={index} style={styles.duaPhrase}>
            {phrase.times !== undefined && <Text style={styles.muted}>Repeat {phrase.times} times</Text>}
            <Text accessibilityLanguage="ar" accessibilityLabel={phrase.arabic} style={[styles.arabic, styles.duaArabic]}
              ref={(node) => {
                if (node) arabicNodes.current.set(index, node);
                else arabicNodes.current.delete(index);
              }}
              onTextLayout={({ nativeEvent }) => { arabicLines.current.set(index, nativeEvent.lines); }}>
              {phrases[index].tokens.map((token, tokenIndex) => tokenIndex % 2 === 0
                && word?.[0] === phrases[index].firstWord + tokenIndex / 2
                ? <Text key={tokenIndex} style={styles.highlight}>{token}</Text>
                : token)}
            </Text>
            <Text style={styles.latin}>{phrase.transliteration}</Text>
            <Text style={styles.translation}>{phrase.translation}</Text>
          </View>
        ))}
        {extraTranslations && (
          <View style={styles.duaPhrase}>
            <Text accessibilityLanguage="ta-LK" style={styles.latin}>{extraTranslations.ta}</Text>
            <Text accessibilityLanguage="si-LK" style={styles.latin}>{extraTranslations.si}</Text>
          </View>
        )}
        <Text style={styles.cardMuted}>{duaCardSubtitle(dua)}</Text>
      </View>
    </ScrollView>
    </View>
  );
}

const chrome = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, minHeight: 0 },
  column: { flexDirection: 'column', alignItems: 'flex-start' },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
});

function createStyles(colors: Palette, arabicFont: string | undefined, textScale: number, compact: boolean, wide: boolean,
  { backgroundColor, borderColor }: CardColors, bottomClearance: number) {
  const gutter = compact ? 12 : wide ? 24 : 16;
  const cardPadding = compact ? 12 : 16;
  return StyleSheet.create({
    screen: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
    hiddenLibrary: { opacity: 0 },
    toolbar: { minHeight: 56, paddingHorizontal: gutter, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 2 },
    quranMainToolbar: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 2, minHeight: 56 },
    heading: { color: colors.text, fontSize: compact ? 20 : 23, fontWeight: '700' },
    quranTabTitle: { fontSize: 20 },
    quranTitleIcon: { marginEnd: 6 },
    centered: { textAlign: 'center' },
    wrapText: { flexShrink: 1 },
    tabs: { flexDirection: 'row', marginHorizontal: gutter, borderBottomWidth: 1, borderColor: colors.border },
    libraryHeader: { paddingHorizontal: gutter, paddingTop: 8, gap: 4 },
    libraryHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    viewMenu: { position: 'absolute', right: gutter, minWidth: 140, maxWidth: '75%', padding: 4 },
    duaTopicMenu: { minWidth: 240, maxWidth: '88%' },
    viewMenuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6 },
    tab: { flex: 1, minWidth: 0, minHeight: 47, padding: 4, justifyContent: 'center', alignItems: 'center', position: 'relative' },
    tabContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
    tabIndicator: { position: 'absolute', left: 6, right: 6, bottom: 0, height: 2.5, borderRadius: 2, backgroundColor: colors.accent },
    selected: { borderColor: colors.accent },
    list: { paddingHorizontal: gutter, paddingTop: 12, paddingBottom: 16 + bottomClearance, gap: quranListGap },
    stack: { gap: 10 },
    card: { minHeight: 78, borderRadius: 16, borderWidth: 1, borderColor, backgroundColor,
      padding: cardPadding, gap: compact ? 8 : 12, flexDirection: 'row', alignItems: 'center' },
    cardTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
    cardMuted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
    progressIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.highlight,
      alignItems: 'center', justifyContent: 'center' },
    progressLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    chapterNumber: { minWidth: 34, color: colors.accent, textAlign: 'center', fontSize: 14, fontWeight: '700' },
    chapterArabicColumn: { flexBasis: compact ? '28%' : '25%', minWidth: 0 },
    chapterArabic: { color: colors.text, fontFamily: arabicFont, fontSize: compact ? 22 : 25, lineHeight: 38,
      textAlign: 'center', writingDirection: 'rtl' },
    arabicTile: { flexShrink: 1, minWidth: 35, maxWidth: '37%', color: colors.text, fontFamily: arabicFont, fontSize: 25,
      textAlign: 'right', writingDirection: 'rtl' },
    title: { color: colors.text, fontSize: 15, fontWeight: '700' },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
    search: { marginHorizontal: gutter, marginTop: 8, borderWidth: 1, borderColor: colors.border, color: colors.text,
      backgroundColor: colors.surface, padding: 12, borderRadius: 12 },
    floatingOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', padding: 20, zIndex: 20 },
    floatingCard: { borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
      elevation: 8, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
    dialogCard: { width: '100%', maxWidth: 400, paddingHorizontal: 14, paddingBottom: 8 },
    settingsGroups: { paddingVertical: 8, gap: 16 },
    settingsGroup: { gap: 8 },
    settingChoice: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 4, justifyContent: 'center',
      borderRadius: 10, borderWidth: 1, borderColor: colors.border },
    settingSelected: { borderColor: colors.accent, backgroundColor: colors.highlight },
    settingSwitch: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderColor: colors.border },
    creditsHeader: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border },
    creditsList: { paddingVertical: 4 },
    creditRow: { minHeight: 44, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8 },
    creditText: { color: colors.text, fontSize: 12, lineHeight: 17 },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 4, justifyContent: 'center', borderRadius: 10,
      borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    link: { color: colors.accent, fontSize: 13, fontWeight: '700', paddingVertical: 4 },
    message: { color: colors.muted, margin: gutter },
    cardSurface: { backgroundColor, borderColor },
    chapterHeading: { alignItems: 'center', backgroundColor, borderRadius: 16, padding: cardPadding, gap: 4,
      borderWidth: 1, borderColor },
    basmala: { alignSelf: 'stretch', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderColor },
    download: { alignItems: 'center', marginTop: 4, gap: 4 },
    ayah: { borderRadius: 16, backgroundColor, borderWidth: 1, borderColor, padding: cardPadding, gap: 8 },
    activeAyah: { borderColor: colors.accent },
    ayahHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    arabic: { fontFamily: arabicFont, fontSize: 31 * textScale, lineHeight: 55 * textScale,
      textAlign: 'right', writingDirection: 'rtl', color: colors.text },
    // Amiri Quran has tall stacked marks, with vertical bounds close to 2.7 em.
    verseArabic: { lineHeight: 86 * textScale, includeFontPadding: true },
    verseLineRule: { position: 'absolute', left: 6, right: 6, height: StyleSheet.hairlineWidth,
      backgroundColor: colors.muted, opacity: 0.22 },
    latin: { fontSize: 16 * textScale, lineHeight: 24 * textScale, color: colors.muted },
    translation: { fontSize: 17 * textScale, lineHeight: 26 * textScale, color: colors.text },
    readerAccent: { color: colors.accent },
    highlight: { backgroundColor: colors.highlight, color: colors.text },
    lessonCard: { padding: cardPadding, gap: 12, borderRadius: 16, borderWidth: 1, borderColor, backgroundColor },
    duaTopics: { gap: 8, paddingEnd: 4 },
    duaTopic: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    duaHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    duaPhrase: { gap: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor },
    duaArabic: { lineHeight: 64 * textScale, includeFontPadding: true },
    lesson: { alignItems: 'center' },
    lessonLetter: { color: colors.text, fontFamily: arabicFont, fontSize: 76 },
    lessonAudioAction: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 10,
      borderRadius: 10, backgroundColor: colors.lessonTile },
    wordExample: { padding: 10, gap: 2, borderWidth: 1, borderColor, borderRadius: 12, backgroundColor: colors.lessonTile },
    exampleWord: { color: colors.text, fontFamily: arabicFont, fontSize: 36, lineHeight: 58,
      textAlign: 'right', writingDirection: 'rtl' },
    writtenForms: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    formTile: { flexGrow: 1, flexBasis: wide ? '21%' : '44%', minHeight: 78, alignItems: 'center', justifyContent: 'center',
      padding: 6, borderRadius: 10, borderWidth: 1, borderColor, backgroundColor: colors.lessonTile },
    formGlyph: { minWidth: 44, textAlign: 'center', writingDirection: 'rtl', color: colors.text,
      fontFamily: arabicFont, fontSize: 30, lineHeight: 50 },
    vowelRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    lessonNavigation: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    lessonCompletion: { color: colors.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  });
}
