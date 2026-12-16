package com.m3muslim.prayeralarm

import java.util.Locale
import kotlin.math.abs

internal data class PrayerQuote(
  val category: String,
  val text: String,
  val tamil: String,
  val sinhala: String,
  val source: String,
)

internal object PrayerQuotes {
  private val generalQuotes = listOf(
    PrayerQuote(
      category = "QURAN",
      text = "“Indeed, prayer prohibits immorality and wrongdoing, and the remembrance of Allah is greater.”",
      tamil = "நிச்சயமாகத் தொழுகை மானக்கேடான செயல்களையும் தீமையையும் தடுக்கிறது. அல்லாஹ்வை நினைவுகூர்வது அதைவிடப் பெரியது.",
      sinhala = "සැබැවින්ම සලාතය අශෝභන ක්‍රියාවලින් හා වැරදි ක්‍රියාවලින් වළක්වයි. අල්ලාහ් සිහි කිරීම ඊට වඩා උතුම්ය.",
      source = "Surah Al-Ankabut · 29:45",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“Indeed, I am Allah. There is no deity except Me, so worship Me and establish prayer for My remembrance.”",
      tamil = "நிச்சயமாக நானே அல்லாஹ். என்னைத் தவிர வணக்கத்திற்குரிய இறைவன் வேறு யாருமில்லை. எனவே என்னையே வணங்குவீராக. என்னை நினைவுகூர்வதற்காகத் தொழுகையை நிலைநாட்டுவீராக.",
      sinhala = "සැබැවින්ම මම අල්ලාහ් වෙමි. මා හැර නැමදුමට සුදුසු වෙනත් දෙවියෙක් නැත. එබැවින් මටම නමදින්න. මා සිහි කිරීම සඳහා සලාතය ඉටු කරන්න.",
      source = "Surah Taha · 20:14",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“Guard strictly the prayers, especially the middle prayer, and stand before Allah with devotion.”",
      tamil = "தொழுகைகளை, குறிப்பாக நடுத்தொழுகையை, பேணுங்கள். அல்லாஹ்வின் முன்னிலையில் பணிவுடன் நில்லுங்கள்.",
      sinhala = "සලාත් රැකගන්න. විශේෂයෙන් මැද සලාතය රැකගන්න. අල්ලාහ් ඉදිරියේ භක්තියෙන් සිටගන්න.",
      source = "Surah Al-Baqarah · 2:238",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“Indeed, prayer has been decreed upon the believers a decree of specified times.”",
      tamil = "நிச்சயமாகத் தொழுகை இறைநம்பிக்கையாளர்களுக்கு நிர்ணயிக்கப்பட்ட நேரங்களில் கடமையாக்கப்பட்டுள்ளது.",
      sinhala = "සැබැවින්ම සලාතය නියමිත වේලාවන්හි ඉටු කිරීම විශ්වාසවන්තයන්ට අනිවාර්ය කර ඇත.",
      source = "Surah An-Nisa · 4:103",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“And seek help through patience and prayer; and indeed, it is difficult except for the humbly submissive.”",
      tamil = "பொறுமையையும் தொழுகையையும் கொண்டு உதவி தேடுங்கள். பணிவுடையோரைத் தவிர மற்றவர்களுக்கு அது கடினமானதாகும்.",
      sinhala = "ඉවසීමෙන් හා සලාතයෙන් උපකාර පතන්න. යටහත් පහත් අයට හැර අන් අයට එය දුෂ්කරය.",
      source = "Surah Al-Baqarah · 2:45",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“The closest that a servant comes to his Lord is when he is prostrating, so make abundant supplication.”",
      tamil = "ஓர் அடியார் தம் இறைவனுக்கு மிக நெருக்கமாக இருப்பது ஸுஜூதில் இருக்கும்போதுதான். எனவே அதிகமாகத் துஆ செய்யுங்கள்.",
      sinhala = "ගැත්තා තම පරමාධිපතිට වඩාත් සමීප වන්නේ සුජූද් කරන විටය. එබැවින් බහුලව දුආ කරන්න.",
      source = "Sahih Muslim · 482",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“The first matter that the servant will be brought to account for on the Day of Judgment is the prayer.”",
      tamil = "மறுமை நாளில் ஓர் அடியாரிடம் முதலில் கணக்குக் கேட்கப்படுவது தொழுகையைப் பற்றியே.",
      sinhala = "විනිශ්චය දිනයේදී ගැත්තාගෙන් මුලින්ම ගණන් විමසනු ලබන්නේ සලාතය පිළිබඳවය.",
      source = "Jami at-Tirmidhi · 413",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“Between a person and disbelief is abandoning the prayer.”",
      tamil = "ஒருவருக்கும் இறைமறுப்புக்கும் இடையில் இருப்பது தொழுகையைக் கைவிடுவதாகும்.",
      sinhala = "මිනිසෙකු හා දේව ප්‍රතික්ෂේපය අතර ඇත්තේ සලාතය අත්හැරීමයි.",
      source = "Sahih Muslim · 82",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“The five daily prayers and from one Friday to the next are an expiation for whatever sins come in between, so long as major sins are avoided.”",
      tamil = "பெரும் பாவங்களைத் தவிர்த்தால், தினசரி ஐந்து தொழுகைகளும் ஒரு ஜும்ஆவிலிருந்து அடுத்த ஜும்ஆ வரையிலும் இடையில் நிகழும் பாவங்களுக்குப் பரிகாரமாக அமைகின்றன.",
      sinhala = "මහා පාපවලින් වැළකී සිටින තාක්, දෛනික සලාත් පහ සහ එක් ජුමුආ සලාතයක සිට ඊළඟ ජුමුආ සලාතය දක්වා වූ කාලය අතරතුර සිදුවන පාපවලට ප්‍රායශ්චිත්ත වේ.",
      source = "Sahih Muslim · 233",
    ),
  )

  private val coolPrayersQuote = PrayerQuote(
    category = "HADITH",
    text = "“Whoever prays the two cool prayers (Fajr and Asr) will enter Paradise.”",
    tamil = "குளிர்ச்சியான இரு நேரத் தொழுகைகளான ஃபஜ்ரையும் அஸரையும் தொழுபவர் சொர்க்கத்தில் நுழைவார்.",
    sinhala = "සිසිල් වේලාවන්හි සලාත් දෙක වන ෆජ්ර් හා අස්ර් ඉටු කරන්නා ස්වර්ගයට පිවිසෙයි.",
    source = "Sahih al-Bukhari · 574",
  )

  private val fajrSunnahQuote = PrayerQuote(
    category = "HADITH",
    text = "“The two rak'ahs of Fajr are better than the world and everything in it.”",
    tamil = "ஃபஜ்ரின் இரண்டு ரக்அத்கள் இவ்வுலகத்தையும் அதிலுள்ள அனைத்தையும் விடச் சிறந்தவை.",
    sinhala = "ෆජ්ර් සලාතයේ රකඅත් දෙක මෙලොවටත් එහි ඇති සියල්ලටත් වඩා උතුම්ය.",
    source = "Sahih Muslim · 725",
  )

  fun forPrayer(prayer: String, seed: Long): PrayerQuote {
    val normalized = prayer.lowercase(Locale.ROOT)
    val pool = when (normalized) {
      "fajr" -> listOf(fajrSunnahQuote, coolPrayersQuote) + generalQuotes
      "asr" -> listOf(coolPrayersQuote) + generalQuotes
      else -> generalQuotes
    }
    val minuteBucket = abs(seed / 60_000L)
    val index = ((minuteBucket + normalized.hashCode().toLong()) and Long.MAX_VALUE) % pool.size
    return pool[index.toInt()]
  }
}
