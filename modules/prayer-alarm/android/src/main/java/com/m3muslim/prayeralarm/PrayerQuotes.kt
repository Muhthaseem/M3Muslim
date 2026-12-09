package com.m3muslim.prayeralarm

import java.util.Locale
import kotlin.math.abs

internal data class PrayerQuote(
  val category: String,
  val text: String,
  val source: String,
)

internal object PrayerQuotes {
  private val generalQuotes = listOf(
    PrayerQuote(
      category = "QURAN",
      text = "“Indeed, prayer prohibits immorality and wrongdoing, and the remembrance of Allah is greater.”",
      source = "Surah Al-Ankabut · 29:45",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“Indeed, I am Allah. There is no deity except Me, so worship Me and establish prayer for My remembrance.”",
      source = "Surah Taha · 20:14",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“Guard strictly the prayers, especially the middle prayer, and stand before Allah with devotion.”",
      source = "Surah Al-Baqarah · 2:238",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“Indeed, prayer has been decreed upon the believers a decree of specified times.”",
      source = "Surah An-Nisa · 4:103",
    ),
    PrayerQuote(
      category = "QURAN",
      text = "“And seek help through patience and prayer; and indeed, it is difficult except for the humbly submissive.”",
      source = "Surah Al-Baqarah · 2:45",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“The closest that a servant comes to his Lord is when he is prostrating, so make abundant supplication.”",
      source = "Sahih Muslim · 482",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“The first matter that the servant will be brought to account for on the Day of Judgment is the prayer.”",
      source = "Jami at-Tirmidhi · 413",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“Between a person and disbelief is abandoning the prayer.”",
      source = "Sahih Muslim · 82",
    ),
    PrayerQuote(
      category = "HADITH",
      text = "“The five daily prayers and from one Friday to the next are an expiation for whatever sins come in between, so long as major sins are avoided.”",
      source = "Sahih Muslim · 233",
    ),
  )

  private val coolPrayersQuote = PrayerQuote(
    category = "HADITH",
    text = "“Whoever prays the two cool prayers (Fajr and Asr) will enter Paradise.”",
    source = "Sahih al-Bukhari · 574",
  )

  private val fajrSunnahQuote = PrayerQuote(
    category = "HADITH",
    text = "“The two rak'ahs of Fajr are better than the world and everything in it.”",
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
