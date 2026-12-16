package com.m3muslim.prayeralarm

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

open class PrayerTimesWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    updateAll(context)
    PrayerClockWeatherWidgetProvider.scheduleRefresh(context)
  }

  override fun onEnabled(context: Context) {
    PrayerClockWeatherWidgetProvider.scheduleRefresh(context)
    updateAll(context)
  }

  override fun onDisabled(context: Context) {
    PrayerClockWeatherWidgetProvider.cancelRefreshIfUnused(context)
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: android.os.Bundle
  ) {
    updateAll(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == ACTION_REFRESH ||
      intent.action == Intent.ACTION_TIME_CHANGED ||
      intent.action == Intent.ACTION_TIMEZONE_CHANGED ||
      intent.action == Intent.ACTION_DATE_CHANGED
    ) {
      updateAll(context)
    }
  }

  companion object {
    const val ACTION_REFRESH = "com.m3muslim.prayeralarm.REFRESH_WIDGETS"
    private const val PREFS = "m3muslim_prayer_widget"
    private const val KEY_DATA = "widget_data"
    private const val PIN_REQUESTED_KEY = "prayer_curve_pin_request_sent"

    fun storeAndUpdate(context: Context, serializedData: String) {
      val data = JSONObject(serializedData)
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_DATA, data.toString())
        .apply()
      updateAll(context)
      PrayerClockWeatherWidgetProvider.updateAll(context)
      PrayerWeatherWidgetProvider.updateAll(context)
    }

    fun requestPin(context: Context, automatic: Boolean): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
      val manager = AppWidgetManager.getInstance(context)
      if (!manager.isRequestPinAppWidgetSupported) return false
      val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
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

    internal fun readData(context: Context): JSONObject? {
      val dataString = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .getString(KEY_DATA, null)
      return try {
        dataString?.let(::JSONObject)
      } catch (_: org.json.JSONException) {
        null
      }
    }

    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val component = ComponentName(context, PrayerTimesWidgetProvider::class.java)
      val ids = manager.getAppWidgetIds(component)
      val liveIds = manager.getAppWidgetIds(ComponentName(context, PrayerLiveClockWidgetProvider::class.java))
      val scheduleIds = manager.getAppWidgetIds(ComponentName(context, PrayerScheduleWidgetProvider::class.java))
      if (ids.isEmpty() && liveIds.isEmpty() && scheduleIds.isEmpty()) return

      val data = readData(context)
      val now = System.currentTimeMillis()
      val upcoming = findNextPrayer(data, now)
      val timeZone = TimeZone.getTimeZone(
        data?.optString("timeZoneId").orEmpty().ifBlank { TimeZone.getDefault().id }
      )
      val todayKey = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        this.timeZone = timeZone
      }.format(Date(now))
      val today = findDaySchedule(data, todayKey)
      if (scheduleIds.isNotEmpty()) {
        PrayerScheduleWidgetProvider.updateWidgets(context, manager, scheduleIds, today, timeZone, upcoming)
      }
      if (ids.isEmpty() && liveIds.isEmpty()) return
      val date = SimpleDateFormat("MMM d", Locale.getDefault()).apply {
        this.timeZone = timeZone
      }.format(Date(now))
      val hijriDate = HijriDateFormat.format(now, timeZone, compact = true)
      val location = data?.optString("locationLabel").orEmpty()
        .ifBlank { "Set your location" }
      val countdown = upcoming?.let { formatRemaining(it.second - now) }.orEmpty()
      val prayerName = upcoming?.let { "Next · ${it.first}" } ?: "Prayer Day Curve"
      val prayerTime = upcoming?.second?.let { formatPrayerTime(it, timeZone) }.orEmpty()
      ids.forEach { id ->
        val height = PrayerTimelineChart.heightForWidget(manager.getAppWidgetOptions(id), besideClock = false)
        val timeline = PrayerTimelineChart.render(today, now, upcoming, timeZone, height)
        val views = RemoteViews(context.packageName, R.layout.prayer_times_widget_graph)
        views.setTextViewText(R.id.widget_date, date)
        views.setTextViewText(R.id.widget_hijri, hijriDate)
        views.setTextViewText(R.id.widget_location, location)
        views.setTextViewText(R.id.widget_prayer_name, prayerName)
        views.setTextViewText(R.id.widget_prayer_time, prayerTime)
        views.setTextViewText(R.id.widget_current_time, "Now · ${formatPrayerTime(now, timeZone)}")
        views.setTextViewText(R.id.widget_countdown, countdown)
        views.setViewVisibility(R.id.widget_current_time, if (timeline == null) android.view.View.GONE else android.view.View.VISIBLE)
        views.setViewVisibility(R.id.widget_timeline, if (timeline == null) android.view.View.GONE else android.view.View.VISIBLE)
        views.setViewVisibility(R.id.widget_chart_empty, if (timeline == null) android.view.View.VISIBLE else android.view.View.GONE)
        views.setTextViewText(R.id.widget_chart_empty, if (today == null && upcoming == null) {
          "Open M3 Muslim to load prayer times"
        } else {
          "Today's curve is unavailable"
        })
        if (timeline != null) {
          views.setImageViewBitmap(R.id.widget_timeline, timeline)
          views.setContentDescription(R.id.widget_timeline, "Prayer-day curve with sunrise and prayer markers. Current time ${formatPrayerTime(now, timeZone)}.")
        }
        views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, id))
        manager.updateAppWidget(id, views)
      }

      if (liveIds.isNotEmpty()) {
        PrayerLiveClockWidgetProvider.updateWidgets(
          context, manager, liveIds, today, now, upcoming, timeZone, date, hijriDate, location, prayerTime
        )
      }
    }

    internal fun findNextPrayer(data: JSONObject?, now: Long): Pair<String, Long>? {
      val upcoming = data?.optJSONArray("upcoming") ?: return null
      var next: Pair<String, Long>? = null
      for (index in 0 until upcoming.length()) {
        val prayer = upcoming.optJSONObject(index) ?: continue
        val timestamp = prayer.optLong("triggerAt")
        if (timestamp > now && (next == null || timestamp < next.second)) {
          next = prayer.optString("key") to timestamp
        }
      }
      return next
    }

    internal fun findDaySchedule(data: JSONObject?, dateKey: String): JSONObject? {
      val schedules = data?.optJSONArray("days") ?: return null
      return (0 until schedules.length())
        .mapNotNull(schedules::optJSONObject)
        .firstOrNull { it.optString("dateKey") == dateKey }
    }

    internal fun formatRemaining(milliseconds: Long): String {
      if (milliseconds <= 0L) return "Due now"
      val minutes = (milliseconds + 59_999L) / 60_000L
      val hours = minutes / 60
      val remainingMinutes = minutes % 60
      return when {
        hours > 0 && remainingMinutes > 0 -> "${hours}h ${remainingMinutes}m left"
        hours > 0 -> "${hours}h left"
        else -> "${remainingMinutes}m left"
      }
    }

    internal fun formatPrayerTime(timestamp: Long, timeZone: TimeZone): String =
      SimpleDateFormat("h:mm a", Locale.getDefault()).apply {
        this.timeZone = timeZone
      }.format(Date(timestamp))

    internal fun openAppIntent(context: Context, widgetId: Int): PendingIntent {
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: Intent()
      return PendingIntent.getActivity(
        context,
        widgetId,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }
  }
}
