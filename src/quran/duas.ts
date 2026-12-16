import type { Segment } from './content';

export const duaWordTimings: Readonly<Record<string, Segment[]>> = require('./data/dua-word-timings.json');

type DuaPhrase = {
  arabic: string;
  transliteration: string;
  translation: string;
  times?: number;
};

export type Dua = {
  id: string;
  track: string;
  title: string;
  subtitle?: string;
  context?: string;
  tags: string[];
  reference: string;
  phrases: DuaPhrase[];
};

export const { entries: duas, tags: duaTopics }: {
  entries: Dua[];
  tags: { id: string; title: string }[];
} = require('./data/duas.json');

export const duaSearchAliases: Readonly<Record<string, string>> = {
  'OD-001': 'wake up waking morning',
  'OD-010': 'entering bathroom toilet',
  'OD-011': 'leaving bathroom toilet',
  'OD-016': 'leaving house going out',
  'OD-017': 'leaving house going out',
  'OD-018': 'entering house coming home',
  'OD-206': 'driving car getting in a vehicle riding transport',
  'OD-207-1': 'journey road trip traveling travelling',
};

export const everydayDuaTranslations: Readonly<Record<string, { ta: string; si: string }>> = require('./data/dua-translations.json');
