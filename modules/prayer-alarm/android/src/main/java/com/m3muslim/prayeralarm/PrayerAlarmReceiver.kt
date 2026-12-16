package com.m3muslim.prayeralarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.content.ContextCompat

class PrayerAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra("id").orEmpty()
    val event = PrayerAlarmScheduler.consumeEvent(context, id)
    if (event == null) {
      PrayerAlarmScheduler.restoreSchedule(context)
      return
    }
    val triggerAt = event.optLong("triggerAt")
    val now = System.currentTimeMillis()
    if (now - triggerAt > MAX_LATENESS_MILLIS) {
      PrayerTimesWidgetProvider.updateAll(context)
      PrayerClockWeatherWidgetProvider.updateAll(context)
      return
    }

    val notificationId = notificationId(id)
    val prayer = event.optString("prayer")
    when (event.optString("type")) {
      "reminder" -> {
        val posted = AlarmNotifications.showReminder(context, notificationId, event.optString("title"), event.optString("body"))
        if (posted) {
          if (event.optDouble("volume", 0.6) > 0.0) {
            PrayerAudio.vibrateIfInVibrateMode(context, longArrayOf(0, 180))
          }
          val pending = goAsync()
          val playback = PrayerAudio.playReminder(
            context,
            event.optString("soundResource"),
            event.optDouble("volume", 0.6).toFloat(),
            pending::finish
          )
          if (playback == null) pending.finish()
        }
      }
      "prayer" -> {
        if (!PrayerAudio.allowsSound(context)) {
          AlarmNotifications.showReminder(context, notificationId, event.optString("title"), "It is time for $prayer prayer.")
          if (event.optBoolean("vibrationEnabled")) {
            PrayerAudio.vibrateIfInVibrateMode(context, event.optJSONArray("vibrationPattern").toLongArray() ?: longArrayOf())
          }
          PrayerTimesWidgetProvider.updateAll(context)
          PrayerClockWeatherWidgetProvider.updateAll(context)
          return
        }
        val serviceIntent = Intent(context, PrayerPlaybackService::class.java).apply {
          putExtra("id", id)
          putExtra("type", "prayer")
          putExtra("title", event.optString("title"))
          putExtra("body", event.optString("body"))
          putExtra("soundResource", event.optString("soundResource"))
          putExtra("volume", event.optDouble("volume", 1.0).toFloat())
          putExtra("vibrationEnabled", event.optBoolean("vibrationEnabled"))
          putExtra("vibrationPattern", event.optJSONArray("vibrationPattern").toLongArray())
          putExtra("notificationId", notificationId)
          putExtra("prayer", prayer)
          putExtra(PrayerAlarmActivity.EXTRA_TRIGGER_AT, triggerAt)
          putExtra(PrayerAlarmActivity.EXTRA_TIME_ZONE_ID, event.optString("timeZoneId"))
          putExtra(PrayerAlarmActivity.EXTRA_LOCATION_LABEL, event.optString("locationLabel"))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          ContextCompat.startForegroundService(context, serviceIntent)
        } else {
          context.startService(serviceIntent)
        }
      }
      else -> android.util.Log.w(TAG, "Ignoring unknown prayer alarm type: ${event.optString("type")}")
    }
    PrayerTimesWidgetProvider.updateAll(context)
    PrayerClockWeatherWidgetProvider.updateAll(context)
  }

  companion object {
    private const val TAG = "M3MuslimPrayerAlarm"
    private const val MAX_LATENESS_MILLIS = 15 * 60 * 1000L

    fun notificationId(id: String): Int = (id.hashCode() and Int.MAX_VALUE).coerceAtLeast(1)

    private fun org.json.JSONArray?.toLongArray(): LongArray? {
      if (this == null) return null
      return LongArray(length()) { index -> optLong(index) }
    }
  }
}
