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
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class PrayerClockWeatherWidgetProvider : AppWidgetProvider() {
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
    cancelRefreshIfUnused(context)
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
      PrayerTimesWidgetProvider.updateAll(context)
    }
  }

  companion object {
    private const val PREFERENCES = "m3muslim_prayer_widget"
    private const val DATA_KEY = "widget_data"
    private const val PIN_REQUESTED_KEY = "clock_weather_pin_request_sent"
    private const val REFRESH_REQUEST_CODE = 9382
    private const val ACTION_REFRESH = "com.m3muslim.prayeralarm.REFRESH_PRAYER_COUNTDOWN_WIDGET"
    private const val REFRESH_INTERVAL_MILLIS = 60_000L

    fun requestPin(context: Context, automatic: Boolean): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false

      val manager = AppWidgetManager.getInstance(context)
      if (!manager.isRequestPinAppWidgetSupported) return false

      val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
      if (automatic && preferences.getBoolean(PIN_REQUESTED_KEY, false)) return false

      val provider = ComponentName(context, PrayerClockWeatherWidgetProvider::class.java)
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
      val component = ComponentName(context, PrayerClockWeatherWidgetProvider::class.java)
      val ids = manager.getAppWidgetIds(component)
      if (ids.isEmpty()) return

      val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
      val data = try {
        JSONObject(preferences.getString(DATA_KEY, "{}") ?: "{}")
      } catch (_: org.json.JSONException) {
        JSONObject()
      }
      val timeZone = TimeZone.getTimeZone(
        data.optString("timeZoneId").ifBlank { TimeZone.getDefault().id }
      )
      val now = System.currentTimeMillis()
      val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        this.timeZone = timeZone
      }.format(Date(now))
      val daySchedule = PrayerTimesWidgetProvider.findDaySchedule(data, today)
      val prayers = daySchedule?.optJSONArray("prayers")
      val nextPrayer = PrayerTimesWidgetProvider.findNextPrayer(data, now)
      val progress = currentPrayerProgress(data, now)
      val date = SimpleDateFormat("MMM d", Locale.getDefault()).apply {
        this.timeZone = timeZone
      }.format(Date(now))
      val hijriDate = formatHijriDate(now, timeZone)
      val location = data.optString("locationLabel").ifBlank { "Set your location" }
      val nextPrayerText = nextPrayer?.let {
        "${PrayerTimesWidgetProvider.formatRemaining(it.second - now)} until ${it.first}"
      } ?: "Open M3 Muslim for prayer times"

      ids.forEach { id ->
        val views = RemoteViews(context.packageName, R.layout.prayer_times_widget)
        views.setTextViewText(R.id.widget_date, date)
        views.setTextViewText(R.id.widget_hijri, hijriDate)
        views.setTextViewText(R.id.widget_location, location)
        views.setTextViewText(R.id.widget_next_prayer, nextPrayerText)
        views.setImageViewResource(R.id.widget_prayer_icon, prayerIcon(nextPrayer?.first))
        views.setImageViewBitmap(R.id.widget_progress, PrayerProgressIndicator.render(progress))
        setPrayerTime(views, prayers, "Fajr", R.id.fajr_label, R.id.fajr_time, nextPrayer?.first)
        setPrayerTime(views, prayers, "Sunrise", R.id.sunrise_label, R.id.sunrise_time, nextPrayer?.first)
        setPrayerTime(views, prayers, "Dhuhr", R.id.dhuhr_label, R.id.dhuhr_time, nextPrayer?.first)
        setPrayerTime(views, prayers, "Asr", R.id.asr_label, R.id.asr_time, nextPrayer?.first)
        setPrayerTime(views, prayers, "Maghrib", R.id.maghrib_label, R.id.maghrib_time, nextPrayer?.first)
        setPrayerTime(views, prayers, "Isha", R.id.isha_label, R.id.isha_time, nextPrayer?.first)
        views.setOnClickPendingIntent(
          R.id.widget_root,
          PrayerTimesWidgetProvider.openAppIntent(context, id + 10_000)
        )
        manager.updateAppWidget(id, views)
      }
    }

    fun scheduleRefresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val hasWidgets =
        manager.getAppWidgetIds(ComponentName(context, PrayerTimesWidgetProvider::class.java)).isNotEmpty() ||
          manager.getAppWidgetIds(ComponentName(context, PrayerClockWeatherWidgetProvider::class.java)).isNotEmpty()
      if (!hasWidgets) return
      val alarmManager = context.getSystemService(AlarmManager::class.java) ?: return
      alarmManager.setInexactRepeating(
        AlarmManager.RTC,
        System.currentTimeMillis() + REFRESH_INTERVAL_MILLIS,
        REFRESH_INTERVAL_MILLIS,
        refreshIntent(context)
      )
    }

    fun cancelRefreshIfUnused(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val hasWidgets =
        manager.getAppWidgetIds(ComponentName(context, PrayerTimesWidgetProvider::class.java)).isNotEmpty() ||
          manager.getAppWidgetIds(ComponentName(context, PrayerClockWeatherWidgetProvider::class.java)).isNotEmpty()
      if (hasWidgets) return
      context.getSystemService(AlarmManager::class.java)?.cancel(refreshIntent(context))
    }

    private fun refreshIntent(context: Context): PendingIntent {
      val intent = Intent(context, PrayerClockWeatherWidgetProvider::class.java).apply {
        action = ACTION_REFRESH
      }
      return PendingIntent.getBroadcast(
        context,
        REFRESH_REQUEST_CODE,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    private fun currentPrayerProgress(data: JSONObject, now: Long): Float {
      val days = data.optJSONArray("days") ?: return 0f
      val prayerKeys = setOf("Fajr", "Dhuhr", "Asr", "Maghrib", "Isha")
      val events = buildList {
        for (dayIndex in 0 until days.length()) {
          val prayers = days.optJSONObject(dayIndex)?.optJSONArray("prayers") ?: continue
          for (prayerIndex in 0 until prayers.length()) {
            val prayer = prayers.optJSONObject(prayerIndex) ?: continue
            if (prayer.optString("key") in prayerKeys) {
              val timestamp = prayer.optLong("triggerAt")
              if (timestamp > 0L) add(timestamp)
            }
          }
        }
      }.sorted()
      val previous = events.lastOrNull { it <= now } ?: return 0f
      val next = events.firstOrNull { it > now } ?: return 1f
      return ((now - previous).toFloat() / (next - previous).coerceAtLeast(1L))
        .coerceIn(0f, 1f)
    }

    private fun setPrayerTime(
      views: RemoteViews,
      prayers: JSONArray?,
      prayer: String,
      labelId: Int,
      timeId: Int,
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
      val isNext = nextPrayer.equals(prayer, ignoreCase = true)
      val color = Color.parseColor(if (isNext) "#42C58A" else "#A1A7A3")
      views.setTextViewText(labelId, label)
      views.setTextColor(labelId, color)
      views.setTextViewText(timeId, time)
      views.setTextColor(timeId, if (isNext) Color.WHITE else color)
    }

    private fun prayerIcon(prayer: String?): Int = when (prayer?.lowercase(Locale.ROOT)) {
      "fajr" -> R.drawable.ic_prayer_widget_chart_fajr
      "dhuhr" -> R.drawable.ic_prayer_widget_chart_dhuhr
      "asr" -> R.drawable.ic_prayer_widget_chart_asr
      "maghrib" -> R.drawable.ic_prayer_widget_chart_maghrib
      "isha" -> R.drawable.ic_prayer_widget_chart_isha
      else -> R.drawable.ic_prayer_widget_sun
    }

    private fun formatHijriDate(timestamp: Long, timeZone: TimeZone): String {
      val calendar = IslamicCalendar().apply {
        this.timeZone = android.icu.util.TimeZone.getTimeZone(timeZone.id)
        timeInMillis = timestamp
      }
      return IcuSimpleDateFormat("d MMM", Locale.getDefault()).apply {
        this.calendar = calendar
      }.format(Date(timestamp))
    }
  }
}
