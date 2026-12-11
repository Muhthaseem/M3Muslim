export function openingBasmala(surah: number, basmala: string) {
  if (surah === 1 || surah === 9) return undefined;

  // Tanzil includes a shaddah on the opening bāʾ in surahs 95 and 97.
  return surah === 95 || surah === 97 ? basmala.replace('ِ', 'ِّ') : basmala;
}

export function displayAyah(surah: number, ayah: number, text: string, basmala: string) {
  if (ayah !== 1) return text;
  const opening = openingBasmala(surah, basmala);
  return opening && text.startsWith(opening + ' ') ? text.slice(opening.length + 1) : text;
}
