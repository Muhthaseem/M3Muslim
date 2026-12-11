import { displayAyah } from './ayahDisplay';

type Chapter = {
  id: number;
  name: string;
  transliteration: string;
  translation: string;
  total_verses: number;
};

type VerseFile<T> = { id: number; verses: ({ id: number } & T)[] }[];
export type Segment = [firstWord: number, nextWord: number, startMs: number, endMs: number];

export const chapters: Chapter[] = require('./data/chapters.json');
export const juz: { id: number; surah: number; ayah: number }[] = require('./data/juz.json');
export const translations = {
  en: { label: 'English', credit: 'Rowwad Translation Center · QuranEnc 1.0.19' },
  ta: { label: 'தமிழ்', credit: 'Abdulhamid Baqawi · QuranEnc 1.0.1' },
  si: { label: 'සිංහල', credit: 'Rowwad Translation Center · QuranEnc 1.0.6' },
};
export type Language = keyof typeof translations;

const arabic: VerseFile<{ text: string }> = require('./data/arabic.json');
export const basmala = arabic[0].verses[0].text;

export function readSurah(id: number, language: Language) {
  const latin: VerseFile<{ transliteration: string }> = require('./data/transliteration.json');
  const translated: VerseFile<{ translation: string }> = language === 'ta'
    ? require('./data/ta-baqavi.json')
    : language === 'si' ? require('./data/si-mahir.json') : require('./data/en-rwwad.json');
  return arabic[id - 1].verses.map((verse, index) => ({
    ...verse,
    text: displayAyah(id, verse.id, verse.text, basmala),
    latin: latin[id - 1].verses[index].transliteration,
    translation: translated[id - 1].verses[index].translation,
  }));
}

export function recitationUri(surah: number, ayah: number) {
  const preceding = chapters.slice(0, surah - 1).reduce((sum, chapter) => sum + chapter.total_verses, 0);
  return `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${preceding + ayah}.mp3`;
}

export function wordSegments(surah: number, ayah: number): Segment[] {
  const timings: Record<string, Segment[]> = require('./data/alafasy.json');
  return timings[`${surah}:${ayah}`] ?? [];
}

export function timedWord(surah: number, ayah: number, position: number) {
  const verse = arabic[surah - 1]?.verses[ayah - 1];
  if (!verse) return undefined;
  const text = displayAyah(surah, ayah, verse.text, basmala).trim().split(/\s+/u)[position - 1];
  const timing = wordSegments(surah, ayah).find(([first, next]) => first === position - 1 && next === position);
  return text && timing ? { text, startMs: timing[2], endMs: timing[3] } : undefined;
}

export const letters = [
  ['ا', 'Alif', 'Holds the long ā sound or carries a hamzah.'],
  ['ب', 'Bāʾ', 'Close both lips, as in “bat”.'],
  ['ت', 'Tāʾ', 'Touch the tongue just behind the upper teeth.'],
  ['ث', 'Thāʾ', 'Use the unvoiced “th” in “thin”.'],
  ['ج', 'Jīm', 'Use the “j” in “jam” in standard pronunciation.'],
  ['ح', 'Ḥāʾ', 'Breathe through a gently narrowed throat.'],
  ['خ', 'Khāʾ', 'Make a rough “kh” sound at the back of the mouth.'],
  ['د', 'Dāl', 'Use a voiced “d” with the tongue near the upper teeth.'],
  ['ذ', 'Dhāl', 'Use the voiced “th” in “this”.'],
  ['ر', 'Rāʾ', 'Tap the tongue against the ridge behind the upper teeth.'],
  ['ز', 'Zāy', 'Use the voiced “z” in “zoo”.'],
  ['س', 'Sīn', 'Use the thin “s” in “see”.'],
  ['ش', 'Shīn', 'Use the “sh” in “ship”.'],
  ['ص', 'Ṣād', 'Make an emphatic “s” with the back of the tongue raised.'],
  ['ض', 'Ḍād', 'Use the side of the tongue against the upper molars.'],
  ['ط', 'Ṭāʾ', 'Make an emphatic “t” with the back of the tongue raised.'],
  ['ظ', 'Ẓāʾ', 'Make an emphatic, voiced “th” as in “this”.'],
  ['ع', 'ʿAyn', 'Make a voiced sound from the throat.'],
  ['غ', 'Ghayn', 'Use a voiced counterpart to khāʾ near the back of the mouth.'],
  ['ف', 'Fāʾ', 'Touch the lower lip against the upper teeth.'],
  ['ق', 'Qāf', 'Make a stop with the back of the tongue farther back than kāf.'],
  ['ك', 'Kāf', 'Use the “k” in “kite”.'],
  ['ل', 'Lām', 'Touch the tongue ridge, as in “light”.'],
  ['م', 'Mīm', 'Close both lips and let the sound pass through the nose.'],
  ['ن', 'Nūn', 'Use the “n” in “name”.'],
  ['ه', 'Hāʾ', 'Breathe lightly as in “hat”.'],
  ['و', 'Wāw', 'Round the lips for “w” or the long ū sound.'],
  ['ي', 'Yāʾ', 'Use the “y” in “yes” or the long ī sound.'],
] as const;

// Excerpt boundaries in the Atef1975 alphabet recording, placed in gaps between letters.
export const letterAudioBoundaries = [
  0.85, 1.57, 2.28, 2.95, 3.77, 4.54, 5.30, 6.10, 6.85, 7.35, 8.20,
  8.82, 9.53, 10.32, 11.08, 11.82, 12.31, 13.21, 13.84, 14.55, 15.11,
  15.73, 16.42, 17.05, 17.65, 18.27, 18.78, 19.29, 19.85,
] as const;
