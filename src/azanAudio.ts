import type { AzanPresetId } from './azan';

export const AZAN_AUDIO_SOURCES: Record<AzanPresetId, number> = {
  classic: require('../assets/azan_proper/Azan by Abdullah Al-Zaili Mosque Al-Furqan Jeddah(MP3_320K).mp3'),
  makkah: require('../assets/azan_proper/Beautiful Azan _ Sheikh Shaya Al-Tamimi _ Soothing Voice _ Light Upon Light(MP3_320K).mp3'),
  'fajr-special': require('../assets/azan_proper/FAJR AZAN (The Call To Prayer) _ Mishary Rashid Alafasy(MP3_320K).mp3'),
  madinah: require('../assets/azan_proper/Mohamed Tarek - Best Azan _ الأذان بصوت خاشع(MP3_320K).mp3'),
  'omar-hisham': require('../assets/azan_proper/The Adhan - Omar Hisham Al Arabi _ الأذان بصوت عمر هشام العربي _ The Call to Prayer(MP3_320K).mp3'),
};
