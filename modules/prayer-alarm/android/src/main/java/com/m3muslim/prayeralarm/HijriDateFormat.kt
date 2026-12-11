package com.m3muslim.prayeralarm

import android.icu.util.Calendar
import android.icu.util.IslamicCalendar
import java.util.TimeZone

internal object HijriDateFormat {
  private val months = listOf(
    "Muharram", "Safar", "Rabi al-Awwal", "Rabi al-Thani",
    "Jumada al-Ula", "Jumada al-Akhirah", "Rajab", "Shaban",
    "Ramadan", "Shawwal", "Dhul Qadah", "Dhul Hijjah"
  )

  private val shortMonths = listOf(
    "Muh", "Saf", "Rab I", "Rab II", "Jum I", "Jum II",
    "Rajab", "Shaban", "Ram", "Shaw", "Dhu Q", "Dhu H"
  )

  fun format(timestamp: Long, zone: TimeZone, compact: Boolean = false): String {
    val calendar = IslamicCalendar().apply {
      timeZone = android.icu.util.TimeZone.getTimeZone(zone.id)
      timeInMillis = timestamp
    }
    val month = (if (compact) shortMonths else months)[calendar.get(Calendar.MONTH)]
    val suffix = if (compact) "" else " AH"
    return "${calendar.get(Calendar.DAY_OF_MONTH)} $month ${calendar.get(Calendar.YEAR)}$suffix"
  }
}
