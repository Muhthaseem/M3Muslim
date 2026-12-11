import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useFonts } from 'expo-font';
import {
  AppState, BackHandler, FlatList, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions, type ViewStyle,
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

type Place = { surah: number; ayah: number; offset?: number };
type AyahScroll = { ayah: number; offset: number; inset: number };
type ReaderEntry = Place & { scroll?: AyahScroll };
type Progress = {
  language: Language;
  showLatin: boolean;
  textSize: 'small' | 'medium' | 'large';
  bookmarks: Place[];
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
const initial: Progress = { language: 'en', showLatin: true, textSize: 'medium', bookmarks: [], completed: [] };
const textSizes = { small: 0.85, medium: 1, large: 1.25 };
const sections = ['Read', 'Learn', 'My Progress'] as const;
const darkPalette = { text: '#EFF7EE', muted: '#B2C8BC', accent: '#8CE3B6', surface: '#19352E', border: '#38594D', lessonTile: '#202923', highlight: '#355747', player: '#254A3D', playerBorder: '#63967C' };
const lightPalette: Palette = { text: '#23382D', muted: '#4E6559', accent: '#246147', surface: '#FBF5E8', border: '#D8E2D4', lessonTile: '#F1F5EF', highlight: '#C4E6CB', player: '#F8E7BE', playerBorder: '#AB905F' };
const samePlace = (first: Place, second: Place) => first.surah === second.surah && first.ayah === second.ayah;
const searchKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0670]/gu, '').toLowerCase();
const viewabilityConfig = { itemVisiblePercentThreshold: 25 };
const quranListGap = 10;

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

export default function QuranScreen({ theme, accentColor, bottomClearance = 0, header, cardColors, onNotice }: {
  theme: 'light' | 'dark'; accentColor?: string; bottomClearance?: number; header: ReactNode; cardColors: CardColors; onNotice: (message: string) => void;
}) {
  const palette = theme === 'dark' ? darkPalette : lightPalette;
  const { width, height, fontScale } = useWindowDimensions();
  const compact = Math.min(width, 680) / Math.max(fontScale, 1) < 390;
  const wide = Math.min(width, 680) / Math.max(fontScale, 1) >= 570;
  const [fontLoaded] = useFonts({ M3Quran: require('./data/AmiriQuran-Regular.ttf') });
  const [section, setSection] = useState<(typeof sections)[number]>('Read');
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
  const readerScrolls = useRef(new Map<number, AyahScroll>());

  useEffect(() => {
    void setAudioModeAsync({ interruptionMode: 'doNotMix' }).catch(() => {});
    return () => { void setAudioModeAsync({ interruptionMode: 'mixWithOthers' }).catch(() => {}); };
  }, []);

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
      else if (chosenLetter !== undefined) setChosenLetter(undefined);
      else if (viewExpanded) setViewExpanded(false);
      else return false;
      return true;
    });
    return () => subscription.remove();
  }, [panel, reader, chosenLetter, viewExpanded]);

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

  let body: ReactNode;
  if (section === 'Learn') {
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
  } else if (section === 'My Progress') {
    body = (
      <FlatList key="progress" data={progress.bookmarks} contentContainerStyle={styles.list}
        keyExtractor={(item) => `${item.surah}:${item.ayah}`}
        ListHeaderComponent={(
          <View style={styles.stack}>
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
            <View style={styles.progressLabel}>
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
              </Pressable>
            )}
            <View style={styles.progressLabel}>
              <MaterialCommunityIcons accessible={false} name="bookmark-multiple-outline" color={palette.accent} size={22} />
              <Text accessibilityRole="header" style={[styles.heading, styles.wrapText]}>Bookmarks</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.muted}>Bookmark an ayah while reading to find it here.</Text>}
        renderItem={({ item }) => <ProgressLink icon="bookmark-outline" label="Bookmarked ayah" place={item} onPress={open} styles={styles} />} />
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
        {chosenLetter === undefined && header}
        <View style={[styles.toolbar, chosenLetter === undefined && styles.quranMainToolbar]}>
          {chosenLetter !== undefined ? (
            <IconButton icon="arrow-left" label="Back to Quran"
              onPress={() => { setChosenLetter(undefined); setPanel(undefined); }}
              color={palette.accent} />
          ) : (
            <MaterialCommunityIcons accessible={false} name="book-open-page-variant-outline"
              size={22} color={accentColor ?? palette.accent} style={styles.quranTitleIcon} />
          )}
          <Text accessibilityRole="header" style={[styles.heading, chosenLetter === undefined && styles.quranTabTitle, chrome.grow]}>
            {chosenLetter !== undefined ? letters[chosenLetter][1] : 'Quran'}
          </Text>
          {chosenLetter === undefined && (
            <>
              <IconButton icon="bookmark-outline" label="Bookmarks" color={palette.accent}
                onPress={() => setSection('My Progress')} />
              <IconButton icon="magnify" label="Search surahs" color={palette.accent}
                onPress={() => {
                  setSection('Read');
                  setLibraryView('Surah');
                  setSearchOpen((value) => !value || libraryView === 'Juz');
                  setQuery('');
                }} />
            </>
          )}
          <IconButton icon="information-outline" label="Content credits" color={palette.accent}
            onPress={() => setPanel((current) => current === 'credits' ? undefined : 'credits')} />
        </View>
        {chosenLetter === undefined && (
          <View accessibilityRole="tablist" style={styles.tabs}>
            {sections.map((item) => (
              <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: section === item }}
                onPress={() => { setSection(item); setPanel(undefined); setViewExpanded(false); }} style={[styles.tab, section === item && styles.selected]}>
                <Text style={[section === item ? styles.title : styles.muted, styles.centered]}>{item}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {section === 'Read' && searchOpen && (
          <TextInput accessibilityLabel="Search surahs" placeholder="Name or surah number" placeholderTextColor={palette.muted}
            keyboardAppearance={theme} autoFocus value={query} onChangeText={setQuery} style={styles.search} />
        )}
        {section === 'Read' && (
          <View style={styles.libraryHeader} onLayout={({ nativeEvent: { layout } }) => setFilterBottom(layout.y + layout.height)}>
            <View style={styles.libraryHeaderRow}>
              <Text style={[styles.heading, chrome.grow]}>{libraryView} list</Text>
              <Pressable accessibilityRole="combobox" accessibilityLabel="Reading index"
                accessibilityState={{ expanded: viewExpanded }} accessibilityValue={{ text: libraryView }}
                onPress={() => { Keyboard.dismiss(); setPanel(undefined); setViewExpanded(true); }} style={chrome.iconButton}>
                <MaterialCommunityIcons name="filter-variant" size={23} color={palette.accent} />
              </Pressable>
            </View>
          </View>
        )}
        {ready ? body : <Text style={styles.message}>Loading Quran…</Text>}
      </View>
      {reader && (
        <View style={StyleSheet.absoluteFill}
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
          <SurahReader key={reader.surah + ':' + reader.ayah} place={reader} progress={progress}
            bottomClearance={bottomClearance}
            onRead={recordRead} onListen={recordListen} onScrollPosition={recordReaderScroll}
            onBookmark={bookmark} onOpen={open} onNotice={onNotice} palette={palette} styles={styles} />
        </View>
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

function SurahReader({ place, progress, bottomClearance, onRead, onListen, onScrollPosition, onBookmark, onOpen, onNotice, palette, styles }: {
  place: ReaderEntry; progress: Progress; bottomClearance: number; onRead: (place: Place) => void; onListen: (place: Place) => void;
  onScrollPosition: (surah: number, scroll: AyahScroll) => void;
  onBookmark: (place: Place) => void; onOpen: (place: Place) => void; palette: Palette; styles: ScreenStyles;
  onNotice: (message: string) => void;
}) {
  const chapter = chapters[place.surah - 1];
  const [playerOptionsOpen, setPlayerOptionsOpen] = useState(false);
  const [playerHeight, setPlayerHeight] = useState(0);
  const opening = openingBasmala(chapter.id, basmala);
  const verses = useMemo(() => readSurah(place.surah, progress.language), [place.surah, progress.language]);
  const list = useRef<FlatList<Verse>>(null);
  const [track, setTrack] = useState({ ayah: place.ayah, offset: place.offset ?? 0, autoplay: false, revision: 0 });
  const [word, setWord] = useState<Segment>();
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [repeat, setRepeat] = useState(false);
  const arabicText = useRef<ComponentRef<typeof Text>>(null);
  const textLayout = useRef<{ ayah: number; lines: RecitationLine[] } | undefined>(undefined);
  const initialOffset = useRef(place.scroll ? { x: 0, y: place.scroll.offset } : undefined);
  const scrollOffset = useRef(place.scroll?.offset ?? 0);
  const pendingScroll = useRef(place.scroll);
  const restoreFrame = useRef<number | undefined>(undefined);
  const cellLayouts = useRef(new Map<number, { y: number; height: number }>());
  const followRequest = useRef(0);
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
    viewport.measureInWindow((_x, viewportY, _width, height) => {
      arabicText.current?.measureInWindow((_textX, textY) => {
        if (request !== followRequest.current) return;
        const target = scrollForLine(scrollOffset.current, Math.max(0, height - playerHeight - bottomClearance - 12), textY + line.y - viewportY, line.height);
        if (target !== undefined) list.current?.scrollToOffset({ offset: target, animated: false });
      });
    });
  }

  useEffect(() => {
    revealWordLine();
    return () => { followRequest.current += 1; };
  }, [bottomClearance, playing, playerHeight, track.ayah, verses, word]);

  const reveal = useCallback((ayah: number) => {
    pendingScroll.current = undefined;
    clearTimeout(retry.current);
    retryCount.current = 0;
    list.current?.scrollToIndex({ index: ayah - 1, viewPosition: 0.12, animated: false });
  }, []);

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
        contentOffset={initialOffset.current}
        CellRendererComponent={AyahCell}
        contentContainerStyle={[styles.list, { paddingBottom: playerHeight + 24 + bottomClearance }]} viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        onScroll={(event) => saveScroll(Math.max(0, event.nativeEvent.contentOffset.y))}
        onScrollBeginDrag={() => { pendingScroll.current = undefined; }}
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
      <View pointerEvents="box-none" style={styles.playerDock}>
        <View style={styles.player} onLayout={({ nativeEvent }) => setPlayerHeight(nativeEvent.layout.height)}>
          <Recitation key={track.revision} chapter={chapter} ayah={track.ayah} offset={track.offset} autoplay={track.autoplay} onNotice={onNotice}
            repeat={repeat} rate={rate} optionsOpen={playerOptionsOpen} onOptions={() => setPlayerOptionsOpen((value) => !value)}
            onPosition={(offset) => onListen({ surah: chapter.id, ayah: track.ayah, offset })}
            onWord={setWord} onPlaying={setPlaying} onResume={() => reveal(track.ayah)}
            onPrevious={() => play(track.ayah - 1)} onNext={() => play(track.ayah + 1)} palette={palette} styles={styles} />
          {playerOptionsOpen && (
            <View style={styles.playerOptions}>
              <Pressable accessibilityRole="switch" accessibilityState={{ checked: repeat }} style={styles.playerOption}
                accessibilityLabel="Repeat ayah" onPress={() => setRepeat((current) => !current)}>
                <Text style={repeat ? styles.link : styles.muted}>{repeat ? 'Repeat ayah on' : 'Repeat ayah off'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.playerOption}
                onPress={() => setRate((current) => current === 1 ? 0.75 : current === 0.75 ? 1.25 : 1)}>
                <Text style={styles.link}>Speed {rate}×</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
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

function playbackTime(seconds: number) {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}`;
}

function Recitation({ chapter, ayah, offset, autoplay, repeat, rate, optionsOpen, onOptions, onPosition, onWord, onPlaying, onResume, onPrevious, onNext, onNotice, palette, styles }: {
  chapter: Chapter; ayah: number; offset: number; autoplay: boolean; repeat: boolean; rate: number;
  optionsOpen: boolean; onOptions: () => void;
  onPosition: (seconds: number) => void;
  onWord: (word: Segment | undefined) => void; onPlaying: (playing: boolean) => void;
  onResume: () => void; onPrevious: () => void; onNext: () => void; palette: Palette; styles: ScreenStyles;
  onNotice: (message: string) => void;
}) {
  const [requested, setRequested] = useState(autoplay);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const uri = recitationUri(chapter.id, ayah);
  const source = useMemo(() => {
    if (!requested) return null;
    try { return { uri: offlineAudioUri(chapter.id, ayah) ?? uri }; } catch { return { uri }; }
  }, [ayah, chapter.id, requested, uri]);
  const player = useAudioPlayer(source, { updateInterval: 40 });
  const status = useAudioPlayerStatus(player);
  const hasError = unavailable || !!status.error;
  useEffect(() => {
    if (hasError) onNotice('Audio could not load. Check your connection and tap Play to retry.');
  }, [hasError, onNotice]);
  const started = useRef(false);
  const finished = useRef(false);
  const lastStoredSecond = useRef(Math.floor(offset));
  const recordPosition = useRef(onPosition);
  recordPosition.current = onPosition;
  const segments = useMemo(() => wordSegments(chapter.id, ayah), [chapter.id, ayah]);
  const word = status.playing && !status.isBuffering ? activeSegment(segments, status.currentTime) : undefined;

  useEffect(() => { onWord(word); }, [onWord, word]);
  useEffect(() => { onPlaying(status.playing); }, [onPlaying, status.playing]);
  useEffect(() => { player.loop = repeat; }, [player, repeat]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && started.current) {
        player.pause();
        recordPosition.current(player.currentTime);
      }
    });
    return () => listener.remove();
  }, [player]);
  useEffect(() => {
    if (status.isLoaded) player.setPlaybackRate(rate);
  }, [player, rate, status.isLoaded]);
  useEffect(() => {
    if (!requested || !status.isLoaded || status.error || started.current || AppState.currentState !== 'active') return;
    started.current = true;
    let active = true;
    async function start() {
      if (offset > 0 && offset < player.duration) await player.seekTo(offset);
      if (!active || AppState.currentState !== 'active') return;
      recordPosition.current(player.currentTime);
      player.play();
    }
    void start().catch(() => { if (active) setUnavailable(true); });
    return () => { active = false; };
  }, [attempt, offset, player, requested, status.error, status.isLoaded]);
  useEffect(() => {
    if (!status.playing) return;
    const second = Math.floor(status.currentTime);
    if (Math.abs(second - lastStoredSecond.current) >= 5) {
      lastStoredSecond.current = second;
      recordPosition.current(second);
    }
  }, [status.currentTime, status.playing]);
  useEffect(() => {
    if (!requested || status.isLoaded) return;
    const timer = setTimeout(() => setUnavailable(true), 15_000);
    return () => clearTimeout(timer);
  }, [attempt, requested, status.isLoaded]);
  useEffect(() => {
    if (repeat || !status.didJustFinish || finished.current) return;
    finished.current = true;
    if (ayah < chapter.total_verses && AppState.currentState === 'active') onNext();
  }, [ayah, chapter.total_verses, onNext, repeat, status.didJustFinish]);

  async function toggle() {
    if (status.playing) {
      player.pause();
      lastStoredSecond.current = player.currentTime;
      recordPosition.current(lastStoredSecond.current);
      return;
    }
    setUnavailable(false);
    onResume();
    if (!requested) { setRequested(true); return; }
    if (!status.isLoaded || status.error) {
      started.current = false;
      player.replace({ uri });
      setAttempt((value) => value + 1);
      return;
    }
    if (finished.current) {
      finished.current = false;
      await player.seekTo(0);
    }
    player.play();
  }

  return (
    <>
      <View style={styles.playerRow}>
        <View style={styles.playerMeta}>
          <Text style={styles.playerTitle}>{chapter.transliteration}</Text>
          <Text style={styles.playerDetail}
            accessibilityLabel={`Ayah ${ayah} of ${chapter.total_verses}, recited by Mishary Rashid Alafasy`}>
            Ayah {ayah}/{chapter.total_verses} · Alafasy
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Playback options" accessibilityState={{ expanded: optionsOpen }}
          onPress={onOptions} style={chrome.iconButton}>
          <MaterialCommunityIcons name={optionsOpen ? 'close' : 'dots-horizontal'} color={palette.accent} size={23} />
        </Pressable>
      </View>
      {status.isLoaded && status.duration > 0 && (
        <View style={styles.playerSeekRow}>
          <Text style={styles.playerTime}>{playbackTime(Math.min(status.currentTime, status.duration))}</Text>
          <Slider style={styles.playerSlider} accessibilityLabel="Seek within ayah" minimumValue={0} maximumValue={status.duration}
            value={Math.min(status.currentTime, status.duration)} minimumTrackTintColor={palette.accent}
            maximumTrackTintColor={palette.playerBorder} thumbTintColor={palette.accent}
            onSlidingComplete={(seconds) => void player.seekTo(seconds).catch(() => setUnavailable(true))} />
          <Text style={[styles.playerTime, styles.playerDuration]}>{playbackTime(status.duration)}</Text>
        </View>
      )}
      {requested && !status.isLoaded && !hasError && (
        <Text accessibilityLiveRegion="polite" style={[styles.playerDetail, styles.centered]}>Loading recitation…</Text>
      )}
      <View style={styles.transport}>
        <IconButton icon="skip-previous" label="Previous ayah" disabled={ayah === 1} color={palette.accent} onPress={onPrevious} />
        <IconButton icon={status.playing ? 'pause-circle' : 'play-circle'} label={status.playing ? 'Pause recitation' : 'Play recitation'}
          size={34} color={palette.accent} onPress={() => void toggle().catch(() => setUnavailable(true))} />
        <IconButton icon="skip-next" label="Next ayah" disabled={ayah === chapter.total_verses} color={palette.accent} onPress={onNext} />
      </View>
    </>
  );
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
    viewMenuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6 },
    tab: { flex: 1, minWidth: 0, minHeight: 47, padding: 4, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 2, borderColor: 'transparent' },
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
    playerDock: { position: 'absolute', left: 0, right: 0, bottom: 12 + bottomClearance, alignItems: 'center' },
    player: { width: '76%', maxWidth: 290, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20,
      backgroundColor: colors.player, borderColor: colors.playerBorder, borderWidth: 1, elevation: 8,
      shadowColor: '#000', shadowOpacity: 0.24, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
    playerRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    playerMeta: { flex: 1, minWidth: 0, paddingStart: 4, paddingVertical: 4, gap: 2 },
    playerTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
    playerDetail: { color: colors.muted, fontSize: 12 },
    transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    playerSeekRow: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4 },
    playerSlider: { flex: 1, minWidth: 0, height: 34 },
    playerTime: { flexBasis: 36, flexShrink: 1, color: colors.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
    playerDuration: { textAlign: 'right' },
    playerOptions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
      columnGap: 10, paddingHorizontal: 4, borderTopWidth: 1, borderColor: colors.playerBorder },
    playerOption: { minHeight: 40, justifyContent: 'center' },
    lessonCard: { padding: cardPadding, gap: 12, borderRadius: 16, borderWidth: 1, borderColor, backgroundColor },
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
