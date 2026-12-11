export type WordExample = readonly [surah: number, ayah: number, word: number, pronunciation: string, meaning: string];

// Word positions are one-based and refer to the original Uthmani ayah.
export const lessonExamples: Record<string, readonly [WordExample, WordExample]> = {
  ا: [[84, 25, 7, 'ʾajrun', 'Reward'], [83, 13, 5, 'qāla', 'He said']],
  ب: [[79, 30, 2, 'baʿda', 'After'], [86, 7, 3, 'bayni', 'Between']],
  ت: [[79, 12, 2, 'tilka', 'That'], [88, 11, 2, 'tasmaʿu', 'You hear']],
  ث: [[88, 26, 1, 'thumma', 'Then'], [101, 6, 3, 'thaqulat', 'Became heavy']],
  ج: [[104, 2, 2, 'jamaʿa', 'He gathered'], [98, 8, 4, 'jannātu', 'Gardens']],
  ح: [[113, 5, 5, 'ḥasad', 'He envied'], [79, 15, 3, 'ḥadīthu', 'Account or story']],
  خ: [[79, 40, 3, 'khāfa', 'He feared'], [82, 7, 2, 'khalaqaka', 'Created you']],
  د: [[110, 2, 5, 'dīni', 'Religion'], [109, 6, 2, 'dīnukum', 'Your religion']],
  ذ: [[79, 26, 3, 'dhālika', 'That'], [94, 4, 3, 'dhikrak', 'Your mention']],
  ر: [[81, 29, 7, 'rabbu', 'Lord of'], [79, 28, 1, 'rafaʿa', 'He raised']],
  ز: [[73, 4, 2, 'zid', 'Add'], [7, 32, 4, 'zīnata', 'Adornment']],
  س: [[97, 5, 1, 'salāmun', 'Peace'], [79, 35, 5, 'saʿā', 'He strove']],
  ش: [[113, 3, 2, 'sharri', 'Evil'], [97, 3, 6, 'shahr', 'Month']],
  ص: [[96, 10, 3, 'ṣallā', 'He prayed'], [114, 5, 4, 'ṣudūri', 'Chests']],
  ض: [[79, 46, 9, 'ḍuḥāhā', 'Its morning'], [4, 116, 18, 'ḍalla', 'He went astray']],
  ط: [[88, 6, 3, 'ṭaʿāmun', 'Food'], [105, 3, 3, 'ṭayran', 'Birds']],
  ظ: [[84, 14, 2, 'ẓanna', 'He thought'], [94, 3, 3, 'ẓahrak', 'Your back']],
  ع: [[96, 4, 2, 'ʿallama', 'He taught'], [88, 5, 3, 'ʿaynin', 'A spring']],
  غ: [[82, 6, 4, 'gharraka', 'Deceived you'], [113, 3, 3, 'ghāsiqin', 'Darkening night']],
  ف: [[86, 13, 3, 'faṣl', 'Decisive judgment'], [89, 6, 4, 'faʿala', 'He did']],
  ق: [[87, 3, 2, 'qaddara', 'He determined'], [84, 21, 2, 'quriʾa', 'Is recited']],
  ك: [[83, 18, 3, 'kitāba', 'Record'], [88, 19, 3, 'kayfa', 'How']],
  ل: [[94, 4, 2, 'laka', 'For you'], [79, 46, 4, 'lam', 'Did not']],
  م: [[94, 6, 2, 'maʿa', 'With'], [85, 9, 3, 'mulku', 'Dominion']],
  ن: [[104, 6, 1, 'nāru', 'Fire'], [81, 10, 3, 'nushirat', 'Were spread open']],
  ه: [[81, 24, 2, 'huwa', 'He or it'], [87, 18, 2, 'hādhā', 'This']],
  و: [[83, 10, 1, 'waylun', 'Woe'], [85, 7, 1, 'wahum', 'And they']],
  ي: [[78, 18, 1, 'yawma', 'The day when'], [112, 3, 2, 'yalid', 'Beget']],
};

export const soundComparisons: Record<string, string> = {
  ا: 'Compare the brief stop in ʾajrun with the long ā inside qāla.',
  ت: 'Compare ت with ط. Keep the back of the tongue relaxed for ت.',
  ث: 'Both ث and ذ use a similar tongue position. Keep your voice off for ث.',
  ح: 'Compare ح with ه. Narrow the throat gently for ح, and use a light breath for ه.',
  خ: 'Compare خ with غ. Keep your voice off for خ.',
  ذ: 'Compare ذ with ث. Feel your voice vibrate for ذ.',
  س: 'Compare س with ص. Keep the tongue flatter for س.',
  ص: 'Start from the hiss of س and raise the back of your tongue for ص.',
  ض: 'Compare ض with د. Feel the side of the tongue against the upper molars for ض.',
  ط: 'Compare ط with ت. Raise the back of your tongue for ط.',
  ظ: 'Compare ظ with ذ. Keep the voiced “th” sound and raise the back of your tongue for ظ.',
  ع: 'Listen for the voiced sound made partway down the throat.',
  غ: 'Compare غ with خ, adding your voice for غ.',
  ق: 'Compare ق with ك. Make the closure farther back for ق.',
  ك: 'Compare ك with ق. Move the closure slightly forward for ك.',
  ه: 'Compare ه with ح. Use a light breath for ه.',
};

export function splitLessonWord(text: string, letter: string) {
  const match = letter === 'ا' ? /[اأإآٱ]\p{M}*/u.exec(text) : new RegExp(letter + '\\p{M}*', 'u').exec(text);
  if (!match) return undefined;
  const start = match.index;
  return [text.slice(0, start), match[0], text.slice(start + match[0].length)] as const;
}
