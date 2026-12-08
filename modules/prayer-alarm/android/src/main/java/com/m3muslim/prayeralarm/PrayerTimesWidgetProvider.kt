package com.m3muslim.prayeralarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.widget.RemoteViews
import android.icu.text.SimpleDateFormat as IcuSimpleDateFormat
import android.icu.util.IslamicCalendar
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class PrayerTimesWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    updateAll(context)
    scheduleRefresh(context)
  }

  override fun onEnabled(context: Context) {
    scheduleRefresh(context)
    updateAll(context)
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: android.os.Bundle
  ) {
    super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
    updateAll(context)
  }

  override fun onDisabled(context: Context) {
    val alarmManager = context.getSystemService(AlarmManager::class.java)
    alarmManager?.cancel(refreshIntent(context))
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (
      intent.action == ACTION_REFRESH ||
      intent.action == Intent.ACTION_TIME_CHANGED ||
      intent.action == Intent.ACTION_TIMEZONE_CHANGED ||
      intent.action == Intent.ACTION_DATE_CHANGED
    ) {
      updateAll(context)
    }
  }

  companion object {
    private const val PREFERENCES = "m3muslim_prayer_widget"
    private const val DATA_KEY = "widget_data"
    private const val PIN_REQUESTED_KEY = "pin_request_sent"
    private const val REFRESH_REQUEST_CODE = 9381
    private const val ACTION_REFRESH = "com.m3muslim.prayeralarm.REFRESH_WIDGET"
    private const val REFRESH_INTERVAL_MILLIS = 60_000L

    fun storeAndUpdate(context: Context, serializedData: String) {
      val data = JSONObject(serializedData)
      check(
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
          .edit()
          .putString(DATA_KEY, data.toString())
          .commit()
      ) { "Could not save prayer widget data." }
      updateAll(context)
    }

    fun requestPin(context: Context, automatic: Boolean): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false

      val manager = AppWidgetManager.getInstance(context)
      if (!manager.isRequestPinAppWidgetSupported) return false

      val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
      if (automatic && preferences.getBoolean(PIN_REQUESTED_KEY, false)) return false

      val provider = ComponentName(context, PrayerTimesWidgetProvider::class.java)
      if (manager.getAppWidgetIds(provider).isNotEmpty()) {
        if (automatic) preferences.edit().putBoolean(PIN_REQUESTED_KEY, true).apply()
        return false
      }

      val requested = manager.requestPinAppWidget(provider, null, null)
      if (requested && automatic) {
        preferences.edit().putBoolean(PIN_REQUESTED_KEY, true).apply()
      }
      return requested
    }

    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val provider = ComponentName(context, PrayerTimesWidgetProvider::class.java)
      val ids = manager.getAppWidgetIds(provider)
      if (ids.isEmpty()) return

      val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
      val data = JSONObject(preferences.getString(DATA_KEY, "{}") ?: "{}")
      val timeZone = TimeZone.getTimeZone(
        data.optString("timeZoneId").ifBlank { TimeZone.getDefault().id }
      )
      val now = System.currentTimeMillis()
      val upcoming = findNextPrayer(data, now)
      val previousAt = findPreviousPrayerAt(data, now)
      val progress = if (upcoming == null || previousAt == null || upcoming.second <= previousAt) {
        0
      } else {
        (((now - previousAt).toDouble() / (upcoming.second - previousAt)) * 1000)
          .toInt()
          .coerceIn(0, 1000)
      }
      val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        this.timeZone = timeZone
      }.format(Date(now))
      val todaySchedule = findDaySchedule(data, today)

      ids.forEach { id ->
        val options = manager.getAppWidgetOptions(id)
        val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
        val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
        val compact = width in 1 until 220
        val graph = !compact && height >= 220
        val medium = !compact && !graph && height >= 160
        val layout = when {
          compact -> R.layout.prayer_times_widget_small
          graph -> R.layout.prayer_times_widget_graph
          medium -> R.layout.prayer_times_widget_medium
          else -> R.layout.prayer_times_widget
        }
        val views = RemoteViews(context.packageName, layout)
        views.setTextViewText(
          R.id.widget_date,
          SimpleDateFormat("MMM d", Locale.getDefault()).apply {
            this.timeZone = timeZone
          }.format(Date(now))
        )
        views.setTextViewText(R.id.widget_hijri, formatHijriDate(now, timeZone))
        if (!compact) {
          views.setTextViewText(
            R.id.widget_location,
            data.optString("locationLabel").ifBlank { "Open M3 Muslim to add location" }
          )
        }
        views.setImageViewResource(
          R.id.widget_prayer_icon,
          if (upcoming?.first == "Isha") R.drawable.ic_prayer_widget_moon
          else R.drawable.ic_prayer_widget_sun
        )
        if (graph) {
          views.setImageViewResource(R.id.widget_timeline, chartResource(upcoming?.first))
        }
        views.setProgressBar(R.id.widget_progress, 1000, progress, false)

        if (compact || medium || graph) {
          views.setTextViewText(R.id.widget_prayer_name, upcoming?.first ?: "Prayer times")
          views.setTextViewText(
            R.id.widget_prayer_time,
            upcoming?.second?.let { formatPrayerTime(it, timeZone) } ?: "Set your location"
          )
          views.setTextViewText(
            R.id.widget_countdown,
            upcoming?.second?.let {
              if (compact) formatClockDuration(it - now) else formatRemaining(it - now)
            } ?: "Open M3 Muslim"
          )
        } else {
          views.setTextViewText(
            R.id.widget_next_prayer,
            if (upcoming == null) "Open M3 Muslim to update prayer times"
            else "${formatClockDuration(upcoming.second - now)} left until ${upcoming.first}"
          )
        }

        val prayers = todaySchedule?.optJSONArray("prayers")
        val showTimes = !compact
        setPrayerTime(
          views, prayers, "Fajr", R.id.fajr_label,
          if (showTimes) R.id.fajr_time else null, upcoming?.first
        )
        setPrayerTime(
          views, prayers, "Sunrise", R.id.sunrise_label,
          if (showTimes) R.id.sunrise_time else null, upcoming?.first
        )
        setPrayerTime(
          views, prayers, "Dhuhr", R.id.dhuhr_label,
          if (showTimes) R.id.dhuhr_time else null, upcoming?.first
        )
        setPrayerTime(
          views, prayers, "Asr", R.id.asr_label,
          if (showTimes) R.id.asr_time else null, upcoming?.first
        )
        setPrayerTime(
          views, prayers, "Maghrib", R.id.maghrib_label,
          if (showTimes) R.id.maghrib_time else null, upcoming?.first
        )
        setPrayerTime(
          views, prayers, "Isha", R.id.isha_label,
          if (showTimes) R.id.isha_time else null, upcoming?.first
        )

        context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launchIntent ->
          val openApp = PendingIntent.getActivity(
            context,
            id,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
          )
          views.setOnClickPendingIntent(R.id.widget_root, openApp)
        }

        manager.updateAppWidget(id, views)
      }
    }

    fun scheduleRefresh(context: Context) {
      val component = ComponentName(context, PrayerTimesWidgetProvider::class.java)
      if (AppWidgetManager.getInstance(context).getAppWidgetIds(component).isEmpty()) return
      val alarmManager = context.getSystemService(AlarmManager::class.java) ?: return
      alarmManager.setInexactRepeating(
        AlarmManager.RTC,
        System.currentTimeMillis() + REFRESH_INTERVAL_MILLIS,
        REFRESH_INTERVAL_MILLIS,
        refreshIntent(context)
      )
    }

    private fun refreshIntent(context: Context): PendingIntent {
      val intent = Intent(context, PrayerTimesWidgetProvider::class.java).apply {
        action = ACTION_REFRESH
      }
      return PendingIntent.getBroadcast(
        context,
        REFRESH_REQUEST_CODE,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    private fun findNextPrayer(data: JSONObject, now: Long): Pair<String, Long>? {
      val events = data.optJSONArray("upcoming") ?: return null
      var next: Pair<String, Long>? = null
      for (index in 0 until events.length()) {
        val event = events.optJSONObject(index) ?: continue
        val triggerAt = event.optLong("triggerAt")
        if (triggerAt > now && (next == null || triggerAt < next.second)) {
          next = event.optString("key") to triggerAt
        }
      }
      return next
    }

    private fun findPreviousPrayerAt(data: JSONObject, now: Long): Long? {
      val events = data.optJSONArray("upcoming") ?: return null
      var previous: Long? = null
      for (index in 0 until events.length()) {
        val triggerAt = events.optJSONObject(index)?.optLong("triggerAt") ?: continue
        if (triggerAt <= now && (previous == null || triggerAt > previous)) {
          previous = triggerAt
        }
      }
      return previous
    }

    private fun findDaySchedule(data: JSONObject, dateKey: String): JSONObject? {
      val days = data.optJSONArray("days") ?: return null
      for (index in 0 until days.length()) {
        val day = days.optJSONObject(index) ?: continue
        if (day.optString("dateKey") == dateKey) return day
      }
      return null
    }

    private fun setPrayerTime(
      views: RemoteViews,
      prayers: org.json.JSONArray?,
      prayer: String,
      labelId: Int,
      timeId: Int?,
      nextPrayer: String?
    ) {
      var time = "--"
      var label = prayer.take(3).uppercase(Locale.ROOT)
      if (prayers != null) {
        for (index in 0 until prayers.length()) {
          val item = prayers.optJSONObject(index) ?: continue
          if (item.optString("key") == prayer) {
            time = item.optString("time", "--")
            label = item.optString("label", label)
            break
          }
        }
      }

      val highlighted = nextPrayer == prayer
      val color = Color.parseColor(if (highlighted) "#42C58A" else "#A1A7A3")
      views.setTextViewText(labelId, label)
      views.setTextColor(labelId, color)
      if (timeId != null) {
        views.setTextViewText(timeId, time)
        views.setTextColor(timeId, if (highlighted) Color.WHITE else color)
      }
    }

    private fun formatRemaining(millis: Long): String {
      val totalMinutes = (millis.coerceAtLeast(0) + 59_999) / 60_000
      val hours = totalMinutes / 60
      val minutes = totalMinutes % 60
      return if (hours > 0) "${hours} hr, ${minutes} min" else "${minutes} min"
    }

    private fun formatClockDuration(millis: Long): String {
      val totalSeconds = (millis.coerceAtLeast(0) + 999) / 1000
      val hours = totalSeconds / 3600
      val minutes = totalSeconds / 60 % 60
      val seconds = totalSeconds % 60
      return String.format(Locale.ROOT, "%d:%02d:%02d", hours, minutes, seconds)
    }

    private fun formatPrayerTime(timestamp: Long, timeZone: TimeZone): String =
      SimpleDateFormat("h:mm a", Locale.getDefault()).apply {
        this.timeZone = timeZone
      }.format(Date(timestamp))

    private fun chartResource(prayer: String?): Int = when (prayer) {
      "Fajr" -> R.drawable.ic_prayer_widget_chart_fajr
      "Dhuhr" -> R.drawable.ic_prayer_widget_chart_dhuhr
      "Asr" -> R.drawable.ic_prayer_widget_chart_asr
      "Maghrib" -> R.drawable.ic_prayer_widget_chart_maghrib
      "Isha" -> R.drawable.ic_prayer_widget_chart_isha
      else -> R.drawable.ic_prayer_widget_chart
    }

    private fun formatHijriDate(timestamp: Long, timeZone: TimeZone): String {
      val date = Date(timestamp)
      val calendar = IslamicCalendar().apply {
        this.timeZone = android.icu.util.TimeZone.getTimeZone(timeZone.id)
        timeInMillis = timestamp
      }
      return IcuSimpleDateFormat("d MMM", Locale.getDefault()).apply {
        this.calendar = calendar
      }.format(date)
    }
  }
}
