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
import android.os.SystemClock
import android.text.format.DateFormat
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToInt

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
    schedulePrayerBoundary(context, null)
    cancelRefreshIfUnused(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (
      intent.action == ACTION_REFRESH ||
      intent.action == ACTION_PRAYER_BOUNDARY ||
      intent.action == Intent.ACTION_TIME_CHANGED ||
      intent.action == Intent.ACTION_TIMEZONE_CHANGED ||
      intent.action == Intent.ACTION_DATE_CHANGED
    ) {
      updateAll(context)
      if (intent.action != ACTION_PRAYER_BOUNDARY) {
        PrayerTimesWidgetProvider.updateAll(context)
        PrayerWeatherWidgetProvider.updateAll(context)
      }
    }
  }

  companion object {
    private const val PREFERENCES = "m3muslim_prayer_widget"
    private const val DATA_KEY = "widget_data"
    private const val PIN_REQUESTED_KEY = "clock_weather_pin_request_sent"
    private const val REFRESH_REQUEST_CODE = 9382
    private const val ACTION_REFRESH = "com.m3muslim.prayeralarm.REFRESH_PRAYER_COUNTDOWN_WIDGET"
    private const val ACTION_PRAYER_BOUNDARY = "com.m3muslim.prayeralarm.UPDATE_COUNTDOWN_AT_PRAYER"
    private const val PRAYER_BOUNDARY_REQUEST_CODE = 9383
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
      val progress = prayerDayProgress(prayers, now)
      val date = SimpleDateFormat("MMM d", Locale.getDefault()).apply {
        this.timeZone = timeZone
      }.format(Date(now))
      val hijriDate = HijriDateFormat.format(now, timeZone, compact = true)
      val location = data.optString("locationLabel").ifBlank { "Set your location" }
      val nextName = nextPrayer?.first
      val countdownBase = nextPrayer?.let { SystemClock.elapsedRealtime() + (it.second - now) }

      ids.forEach { id ->
        val views = RemoteViews(context.packageName, R.layout.prayer_times_widget)
        val height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
        views.setViewVisibility(R.id.widget_countdown_header, if (height >= 84) View.VISIBLE else View.GONE)
        views.setViewVisibility(R.id.widget_progress, if (height in 1..45) View.GONE else View.VISIBLE)
        views.setTextViewText(R.id.widget_date, date)
        views.setTextViewText(R.id.widget_hijri, hijriDate)
        views.setTextViewText(R.id.widget_location, location)
        views.setImageViewResource(R.id.widget_prayer_icon, if (nextName == "Fajr" || nextName == "Isha")
          R.drawable.ic_prayer_widget_moon else R.drawable.ic_prayer_widget_sun)
        views.setViewVisibility(R.id.widget_countdown, if (countdownBase == null) View.GONE else View.VISIBLE)
        views.setViewVisibility(R.id.widget_next_prayer, if (countdownBase == null) View.VISIBLE else View.GONE)
        views.setTextViewText(R.id.widget_next_prayer, context.getString(R.string.prayer_clock_widget_empty))
        views.setChronometerCountDown(R.id.widget_countdown, true)
        views.setChronometer(R.id.widget_countdown, countdownBase ?: SystemClock.elapsedRealtime(),
          nextName?.let { "%s until $it" }, countdownBase != null)
        views.setProgressBar(R.id.widget_progress, 1000, (progress * 1000).roundToInt(), false)
        setPrayerTimes(context, views, prayers, nextPrayer, now, timeZone)
        views.setOnClickPendingIntent(
          R.id.widget_root,
          PrayerTimesWidgetProvider.openAppIntent(context, id + 10_000)
        )
        manager.updateAppWidget(id, views)
      }
      schedulePrayerBoundary(context, nextPrayer?.second)
    }

    fun scheduleRefresh(context: Context) {
      if (!hasWidgets(context)) return
      val alarmManager = context.getSystemService(AlarmManager::class.java) ?: return
      alarmManager.setInexactRepeating(
        AlarmManager.RTC,
        System.currentTimeMillis() + REFRESH_INTERVAL_MILLIS,
        REFRESH_INTERVAL_MILLIS,
        refreshIntent(context)
      )
    }

    fun cancelRefreshIfUnused(context: Context) {
      if (hasWidgets(context)) return
      context.getSystemService(AlarmManager::class.java)?.cancel(refreshIntent(context))
    }

    private fun hasWidgets(context: Context): Boolean {
      val manager = AppWidgetManager.getInstance(context)
      return listOf(PrayerTimesWidgetProvider::class.java, PrayerClockWeatherWidgetProvider::class.java,
        PrayerLiveClockWidgetProvider::class.java, PrayerWeatherWidgetProvider::class.java,
        PrayerScheduleWidgetProvider::class.java)
        .any { manager.getAppWidgetIds(ComponentName(context, it)).isNotEmpty() }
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

    private fun schedulePrayerBoundary(context: Context, nextTime: Long?) {
      val manager = context.getSystemService(AlarmManager::class.java) ?: return
      val intent = Intent(context, PrayerClockWeatherWidgetProvider::class.java).setAction(ACTION_PRAYER_BOUNDARY)
      val pending = PendingIntent.getBroadcast(context, PRAYER_BOUNDARY_REQUEST_CODE, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      if (nextTime == null) {
        manager.cancel(pending)
        return
      }
      try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
          manager.setExact(AlarmManager.RTC, nextTime, pending)
        } else manager.set(AlarmManager.RTC, nextTime, pending)
      } catch (_: SecurityException) {
        manager.set(AlarmManager.RTC, nextTime, pending)
      }
    }

    private fun prayerTimestamp(prayers: JSONArray?, name: String): Long =
      (0 until (prayers?.length() ?: 0))
        .mapNotNull { prayers?.optJSONObject(it) }.firstOrNull { it.optString("key") == name }
        ?.optLong("triggerAt") ?: 0L

    private fun prayerDayProgress(prayers: JSONArray?, now: Long): Float {
      val first = prayerTimestamp(prayers, "Fajr")
      val last = prayerTimestamp(prayers, "Isha")
      if (first <= 0 || last <= first) return 0f
      return ((now - first).toFloat() / (last - first)).coerceIn(0f, 1f)
    }

    internal fun setPrayerTimes(
      context: Context,
      views: RemoteViews,
      prayers: JSONArray?,
      nextPrayer: Pair<String, Long>?,
      now: Long,
      timeZone: TimeZone
    ) {
      val format = SimpleDateFormat(if (DateFormat.is24HourFormat(context)) "HH:mm" else "h:mm", Locale.getDefault()).apply {
        this.timeZone = timeZone
      }
      setPrayerTime(context, views, prayers, "Fajr", R.id.fajr_label, R.id.fajr_time, nextPrayer, now, format)
      setPrayerTime(context, views, prayers, "Sunrise", R.id.sunrise_label, R.id.sunrise_time, nextPrayer, now, format)
      setPrayerTime(context, views, prayers, "Dhuhr", R.id.dhuhr_label, R.id.dhuhr_time, nextPrayer, now, format)
      setPrayerTime(context, views, prayers, "Asr", R.id.asr_label, R.id.asr_time, nextPrayer, now, format)
      setPrayerTime(context, views, prayers, "Maghrib", R.id.maghrib_label, R.id.maghrib_time, nextPrayer, now, format)
      setPrayerTime(context, views, prayers, "Isha", R.id.isha_label, R.id.isha_time, nextPrayer, now, format)
    }

    private fun setPrayerTime(
      context: Context,
      views: RemoteViews,
      prayers: JSONArray?,
      prayer: String,
      labelId: Int,
      timeId: Int,
      nextPrayer: Pair<String, Long>?,
      now: Long,
      timeFormat: SimpleDateFormat
    ) {
      val timestamp = prayerTimestamp(prayers, prayer)
      val isNext = nextPrayer?.first == prayer && nextPrayer.second == timestamp
      val color = when {
        isNext -> context.getColor(R.color.prayer_widget_mint)
        timestamp in 1 until now -> Color.rgb(150, 165, 157)
        else -> context.getColor(R.color.prayer_widget_secondary)
      }
      views.setTextColor(labelId, color)
      views.setTextViewText(timeId, if (timestamp > 0L) timeFormat.format(Date(timestamp)) else "—")
      views.setTextColor(timeId, if (isNext || timestamp in 1 until now) color else Color.WHITE)
      views.setContentDescription(timeId, if (timestamp > 0L) {
        "$prayer ${PrayerTimesWidgetProvider.formatPrayerTime(timestamp, timeFormat.timeZone)}"
      } else "$prayer unavailable")
    }
  }
}
