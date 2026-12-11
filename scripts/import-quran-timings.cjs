const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { displayAyah } = require('../src/quran/ayahDisplay.ts');

const directory = path.join(__dirname, '../src/quran/data');
const arabic = require('../src/quran/data/arabic.json');
const input = process.argv[2];
assert.ok(input, 'Pass Alafasy_128kbps.json from the quran-align release');
const upstream = JSON.parse(fs.readFileSync(input, 'utf8'));
const references = new Map(upstream.map((row) => [`${row.surah}:${row.ayah}`, row.segments]));
const basmala = arabic[0].verses[0].text;
const output = {};

for (const { id: surah, verses } of arabic) {
  for (const { id: ayah, text } of verses) {
    const reference = `${surah}:${ayah}`;
    const count = displayAyah(surah, ayah, text, basmala).trim().split(/\s+/u).length;
    const segments = references.get(reference);
    assert.ok(segments?.length, `Missing timing data for ${reference}`);
    // Indices in these rows diverge after the first word in the current Tanzil edition.
    const candidates = segments.at(-1)[1] > count ? segments.slice(0, 1) : segments;
    let previousWord = 0;
    let previousEnd = 0;
    output[reference] = candidates.filter(([first, next, start, end]) => {
      if (first < previousWord || next <= first || next > count || start < previousEnd || end <= start) return false;
      previousWord = next;
      previousEnd = end;
      return true;
    });
    assert.ok(output[reference].length, `No usable timing data for ${reference}`);
  }
}

fs.writeFileSync(path.join(directory, 'alafasy.json'), JSON.stringify(output) + '\n');
