const assert = require('node:assert/strict');
const { activeSegment, lineForWord, scrollForLine } = require('../src/quran/follow.ts');
const { letterForms, shortVowels } = require('../src/quran/arabicLesson.ts');
const { lessonExamples, splitLessonWord } = require('../src/quran/lessonExamples.ts');
const { displayAyah, openingBasmala } = require('../src/quran/ayahDisplay.ts');

const catalogue = require('../src/quran/data/chapters.json');
const arabic = require('../src/quran/data/arabic.json');
const timings = require('../src/quran/data/alafasy.json');
const juz = require('../src/quran/data/juz.json');
const sources = [
  ['Arabic', 'text', arabic],
  ['Transliteration', 'transliteration', require('../src/quran/data/transliteration.json')],
  ['English', 'translation', require('../src/quran/data/en-rwwad.json')],
  ['Tamil', 'translation', require('../src/quran/data/ta-baqavi.json')],
  ['Sinhala', 'translation', require('../src/quran/data/si-mahir.json')],
];

assert.equal(catalogue.length, 114);
assert.equal(catalogue.reduce((total, chapter) => total + chapter.total_verses, 0), 6236);
for (const [name, field, chapters] of sources) {
  assert.equal(chapters.length, catalogue.length, name);
  chapters.forEach((chapter, index) => {
    assert.equal(chapter.id, index + 1, name);
    assert.equal(chapter.verses.length, catalogue[index].total_verses, `${name} ${chapter.id}`);
    chapter.verses.forEach((verse, verseIndex) => {
      assert.equal(verse.id, verseIndex + 1, `${name} ${chapter.id}`);
      assert.ok(verse[field]?.trim(), `${name} ${chapter.id}:${verse.id} is empty`);
    });
  });
}

assert.equal(juz.length, 30);
juz.forEach(({ id, surah, ayah }, index) => {
  assert.equal(id, index + 1);
  assert.equal(arabic[surah - 1]?.verses[ayah - 1]?.id, ayah);
  if (index > 0) {
    const previous = juz[index - 1];
    assert.ok(surah > previous.surah || (surah === previous.surah && ayah > previous.ayah));
  }
});

const openingText = arabic[0].verses[0].text;
const partlyTimed = [];
assert.equal(Object.keys(timings).length, 6236);
for (const [reference, segments] of Object.entries(timings)) {
  const [surah, ayah] = reference.split(':').map(Number);
  const verse = arabic[surah - 1]?.verses[ayah - 1];
  assert.equal(verse?.id, ayah);
  const count = displayAyah(surah, ayah, verse.text, openingText).trim().split(/\s+/u).length;
  assert.ok(segments.length, reference);
  let previousWord = 0;
  let previousEnd = 0;
  let timedWords = 0;
  for (const [first, next, start, end] of segments) {
    assert.ok([first, next, start, end].every(Number.isInteger), reference);
    assert.ok(first >= previousWord && next > first && next <= count && start >= previousEnd && end > start, reference);
    timedWords += next - first;
    previousWord = next;
    previousEnd = end;
  }
  if (timedWords < count) partlyTimed.push(reference);
}
assert.equal(Object.keys(timings).filter((key) => key.startsWith('1:')).length, 7);
assert.equal(partlyTimed.length, 30);
for (const { id, verses } of arabic) {
  const opening = openingBasmala(id, openingText);
  assert.equal(Boolean(opening), id !== 1 && id !== 9);
  for (const { id: ayah, text } of verses) {
    const displayed = displayAyah(id, ayah, text, openingText);
    if (opening && ayah === 1) {
      assert.equal(opening + ' ' + displayed, text, `Surah ${id} displays Ayah 1 separately`);
      assert.ok(displayed.length);
      assert.ok(timings[`${id}:1`].length, `Opening ayah ${id}:1 has timings`);
    } else {
      assert.equal(displayed, text, `Unchanged ayah ${id}:${ayah}`);
    }
  }
}
assert.ok(displayAyah(27, 30, arabic[26].verses[29].text, openingText).endsWith(openingText));
const words = openingText.split(' ');
const wrapped = [
  { text: words.slice(0, 2).join(' '), y: 0, height: 55 },
  { text: words.slice(2).join(' '), y: 55, height: 55 },
];
const exampleSegments = [[0, 1, 50, 100], [1, 3, 110, 200], [4, 5, 210, 300]];
assert.equal(activeSegment(exampleSegments, 0.03), undefined);
assert.equal(activeSegment(exampleSegments, 0.105), exampleSegments[0]);
assert.equal(activeSegment(exampleSegments, 0.11), exampleSegments[1]);
assert.equal(activeSegment(exampleSegments, 0.205), undefined);
assert.equal(activeSegment(exampleSegments, 0.31), undefined);
assert.equal(lineForWord(openingText, 0, wrapped), wrapped[0]);
assert.equal(lineForWord(openingText, 2, wrapped), wrapped[1]);
assert.equal(lineForWord(openingText, 4, wrapped), undefined);
assert.equal(lineForWord(openingText, 0, wrapped.slice(0, 1)), undefined);
assert.equal(lineForWord(openingText, 0, [...wrapped].reverse()), undefined);
const bidiWrapped = [{ ...wrapped[0], text: '\u200f' + wrapped[0].text }, wrapped[1]];
assert.equal(lineForWord(openingText, 1, bidiWrapped), bidiWrapped[0]);
assert.equal(scrollForLine(200, 400, 160, 55), undefined);
assert.equal(scrollForLine(200, 400, 350, 55), 223);
assert.equal(scrollForLine(200, 400, -15, 55), 167);
assert.deepEqual(letterForms('ب').map(({ glyph }) => glyph), ['ب', 'بـ', 'ـبـ', 'ـب']);
for (const letter of 'ادذرزو') {
  assert.deepEqual(letterForms(letter).map(({ glyph }) => glyph), [letter, undefined, undefined, `ـ${letter}`]);
}
assert.deepEqual(shortVowels.map(({ mark }) => 'ب' + mark), ['بَ', 'بِ', 'بُ']);
const alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
assert.equal(Object.keys(lessonExamples).join(''), alphabet);
for (const [letter, examples] of Object.entries(lessonExamples)) {
  assert.equal(examples.length, 2, letter);
  assert.notDeepEqual(examples[0].slice(0, 3), examples[1].slice(0, 3), letter);
  for (const [surah, ayah, word, pronunciation, meaning] of examples) {
    const reference = `${surah}:${ayah}`;
    const text = arabic[surah - 1].verses[ayah - 1].text.trim().split(/\s+/u)[word - 1];
    const parts = splitLessonWord(text, letter);
    assert.ok(parts, `${reference} word ${word} should contain ${letter}`);
    assert.equal(parts.join(''), text, reference);
    const segment = timings[reference]?.find(([first, next]) => first === word - 1 && next === word);
    assert.ok(segment, `${reference} word ${word} needs individual audio timing`);
    assert.ok(pronunciation.trim() && meaning.trim(), reference);
  }
}
console.log(`Verified 114 surahs, 6,236 ayahs per edition, 30 juz boundaries, ${Object.keys(timings).length} timed ayahs, and 56 timed lesson words.`);
