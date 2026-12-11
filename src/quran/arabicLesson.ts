const rightJoiningLetters = new Set(['ا', 'د', 'ذ', 'ر', 'ز', 'و']);
const tatweel = '\u0640';

export function letterForms(letter: string) {
  const joinsBothWays = !rightJoiningLetters.has(letter);
  return [
    { label: 'Isolated', glyph: letter },
    { label: 'Initial', glyph: joinsBothWays ? letter + tatweel : undefined },
    { label: 'Medial', glyph: joinsBothWays ? tatweel + letter + tatweel : undefined },
    { label: 'Final', glyph: tatweel + letter },
  ];
}

export const shortVowels = [
  { name: 'Fatḥah', mark: '\u064e', sound: 'Short a', location: 'A small stroke above the letter.' },
  { name: 'Kasrah', mark: '\u0650', sound: 'Short i', location: 'A small stroke below the letter.' },
  { name: 'Ḍammah', mark: '\u064f', sound: 'Short u', location: 'A small curve above the letter.' },
] as const;
