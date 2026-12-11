import { Directory, File, Paths } from 'expo-file-system';
import { recitationUri } from './content';

function audioDirectory(surah: number) {
  return new Directory(Paths.document, 'quran-alafasy-128-v1', String(surah));
}

export function offlineAudioUri(surah: number, ayah: number) {
  const file = new File(audioDirectory(surah), `${ayah}.mp3`);
  return file.exists && file.size > 0 ? file.uri : undefined;
}

export function downloadedAyahs(surah: number, count: number) {
  const directory = audioDirectory(surah);
  if (!directory.exists) return 0;
  const valid = new Set(Array.from({ length: count }, (_, index) => `${index + 1}.mp3`));
  return directory.list().filter((item) => item instanceof File && valid.has(item.name) && item.size > 0).length;
}

export function removeDownloadedAudio(surah: number) {
  const directory = audioDirectory(surah);
  if (directory.exists) directory.delete();
}

export async function downloadSurah(
  surah: number,
  count: number,
  signal: AbortSignal,
  onProgress: (completed: number) => void,
) {
  const directory = audioDirectory(surah);
  directory.create({ idempotent: true, intermediates: true });
  let completed = downloadedAyahs(surah, count);
  for (let ayah = 1; ayah <= count; ayah += 1) {
    if (signal.aborted) return;
    if (offlineAudioUri(surah, ayah)) continue;
    const staging = new File(directory, `${ayah}.part`);
    const target = new File(directory, `${ayah}.mp3`);
    try {
      const downloaded = await File.downloadFileAsync(recitationUri(surah, ayah), staging, { signal, idempotent: true });
      if (signal.aborted) return;
      if (!downloaded.size) throw new Error('Downloaded audio is empty.');
      if (target.exists) target.delete();
      await downloaded.move(target);
      completed += 1;
      onProgress(completed);
    } finally {
      if (staging.exists) staging.delete();
    }
  }
}
