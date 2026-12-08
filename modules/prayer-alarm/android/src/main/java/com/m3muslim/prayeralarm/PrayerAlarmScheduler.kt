package com.m3muslim.prayeralarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

internal object PrayerAlarmScheduler {
  private const val PREFERENCES = "m3muslim_prayer_alarms"
  private const val SCHEDULE_KEY = "schedule"

  fun replaceSchedule(context: Context, serializedSchedule: String) {
    val incoming = JSONArray(serializedSchedule)
    val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val previous = JSONArray(preferences.getString(SCHEDULE_KEY, "[]"))
    for (index in 0 until previous.length()) {
      cancel(context, previous.optJSONObject(index)?.optString("id").orEmpty())
    }

    val future = JSONArray()
    val now = System.currentTimeMillis()
    for (index in 0 until incoming.length()) {
      val event = incoming.optJSONObject(index) ?: continue
      if (event.optLong("triggerAt") <= now) continue
      future.put(event)
    }

    check(preferences.edit().putString(SCHEDULE_KEY, future.toString()).commit()) {
      "Could not persist the prayer alarm schedule."
    }
    scheduleAll(context, future)
  }

  fun restoreSchedule(context: Context) {
    val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val stored = JSONArray(preferences.getString(SCHEDULE_KEY, "[]"))
    val future = JSONArray()
    val now = System.currentTimeMillis()
    for (index in 0 until stored.length()) {
      val event = stored.optJSONObject(index) ?: continue
      if (event.optLong("triggerAt") > now) {
        future.put(event)
      } else {
        cancel(context, event.optString("id"))
      }
    }
    check(preferences.edit().putString(SCHEDULE_KEY, future.toString()).commit()) {
      "Could not persist the restored prayer alarm schedule."
    }
    scheduleAll(context, future)
  }

  fun consumeEvent(context: Context, id: String): JSONObject? {
    if (id.isBlank()) return null
    val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val stored = JSONArray(preferences.getString(SCHEDULE_KEY, "[]"))
    val remaining = JSONArray()
    var match: JSONObject? = null
    for (index in 0 until stored.length()) {
      val event = stored.optJSONObject(index) ?: continue
      if (event.optString("id") == id) {
        match = event
      } else {
        remaining.put(event)
      }
    }
    if (match == null) return null
    if (match.optLong("triggerAt") > System.currentTimeMillis()) return null
    check(preferences.edit().putString(SCHEDULE_KEY, remaining.toString()).commit()) {
      "Could not persist the consumed prayer alarm schedule."
    }
    return match
  }

  private fun scheduleAll(context: Context, schedule: JSONArray) {
    val alarmManager = context.getSystemService(AlarmManager::class.java)
      ?: error("Android alarm service is unavailable.")
    val now = System.currentTimeMillis()
    for (index in 0 until schedule.length()) {
      val event = schedule.optJSONObject(index) ?: continue
      val triggerAt = event.optLong("triggerAt")
      if (triggerAt <= now) continue
      val pendingIntent = pendingIntent(context, event, PendingIntent.FLAG_UPDATE_CURRENT) ?: continue
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
      } else {
        alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
      }
    }
  }

  private fun cancel(context: Context, id: String) {
    if (id.isBlank()) return
    val event = JSONObject().put("id", id)
    val pendingIntent = pendingIntent(context, event, PendingIntent.FLAG_NO_CREATE) ?: return
    context.getSystemService(AlarmManager::class.java)?.cancel(pendingIntent)
    pendingIntent.cancel()
  }

  private fun pendingIntent(context: Context, event: JSONObject, flag: Int): PendingIntent? {
    val id = event.optString("id")
    if (id.isBlank()) return null
    val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
      action = "${context.packageName}.PRAYER_ALARM.$id"
      data = Uri.parse("m3muslim://prayer-alarm/${Uri.encode(id)}")
      putExtra("id", id)
      putExtra("type", event.optString("type"))
      putExtra("prayer", event.optString("prayer"))
      putExtra("title", event.optString("title"))
      putExtra("body", event.optString("body"))
      putExtra("soundResource", event.optString("soundResource"))
      putExtra("volume", event.optDouble("volume", 1.0).toFloat())
      putExtra("vibrationEnabled", event.optBoolean("vibrationEnabled"))
      putExtra("vibrationPattern", event.optJSONArray("vibrationPattern").toLongArray())
    }
    val flags = flag or PendingIntent.FLAG_IMMUTABLE
    return PendingIntent.getBroadcast(context, 0, intent, flags)
  }

  private fun JSONArray?.toLongArray(): LongArray? {
    if (this == null) return null
    return LongArray(length()) { index -> optLong(index) }
  }
}
