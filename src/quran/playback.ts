import type { AudioPlaylist, AudioPlaylistStatus, AudioSource, AudioStatus } from 'expo-audio';
import { recitationUri } from './content';
import { offlineAudioUri } from './offlineAudio';

export type BackgroundAudioTrack = {
  title: string;
  subtitle: string;
  source?: AudioSource;
  currentTime?: number;
  iconName?: string;
  iconColor?: string;
  iconBg?: string;
  surah?: number;
  ayah?: number;
  totalVerses?: number;
  surahName?: string;
  duaId?: string;
  rate?: number;
  repeat?: boolean;
};

export type SharedAudioStatus = AudioPlaylistStatus & Partial<Pick<AudioStatus, 'error'>>;

export type SharedAudioController = {
  status: SharedAudioStatus;
  playTrack: (track: BackgroundAudioTrack) => void;
};

export function playbackSources(track: BackgroundAudioTrack | null): AudioSource[] {
  if (!track) return [];
  if (track.surah === undefined || track.totalVerses === undefined) return track.source ? [track.source] : [];
  const { surah, totalVerses, surahName } = track;
  return Array.from({ length: totalVerses }, (_, index) => {
    const ayah = index + 1;
    const online = recitationUri(surah, ayah);
    let uri = online;
    try {
      uri = offlineAudioUri(surah, ayah) ?? online;
    } catch {
      // Streaming stays available if the local cache cannot be read.
    }
    return { uri, name: `${surahName ?? 'Surah'} · Ayah ${ayah}` };
  });
}

export function setRecitationRate(player: AudioPlaylist, rate: number) {
  // Expo's native playlist exposes a playbackRate setter.
  (player as { playbackRate: number }).playbackRate = rate;
}
