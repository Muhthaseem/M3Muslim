package com.m3muslim.prayeralarm

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToInt

class PrayerWeatherWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    updateAll(context)
    PrayerClockWeatherWidgetProvider.scheduleRefresh(context)
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    updateAll(context)
  }

  override fun onDisabled(context: Context) {
    PrayerWeatherJobService.cancel(context)
    PrayerClockWeatherWidgetProvider.cancelRefreshIfUnused(context)
  }

  companion object {
    private fun component(context: Context) = ComponentName(context, PrayerWeatherWidgetProvider::class.java)

    internal fun hasWidgets(context: Context) =
      AppWidgetManager.getInstance(context).getAppWidgetIds(component(context)).isNotEmpty()

    fun requestPin(context: Context): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
      val manager = AppWidgetManager.getInstance(context)
      return manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(component(context), null, null)
    }

    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(component(context))
      if (ids.isEmpty()) return

      val data = PrayerTimesWidgetProvider.readData(context)
      val point = PrayerWeatherJobService.point(data)
      val zone = TimeZone.getTimeZone(data?.optString("timeZoneId").orEmpty().ifBlank { TimeZone.getDefault().id })
      val now = System.currentTimeMillis()
      val dateKey = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = zone }.format(Date(now))
      val date = SimpleDateFormat("MMM d", Locale.getDefault()).apply { timeZone = zone }.format(Date(now))
      val hijri = HijriDateFormat.format(now, zone, compact = true)
      val prayers = PrayerTimesWidgetProvider.findDaySchedule(data, dateKey)?.optJSONArray("prayers")
      val nextPrayer = PrayerTimesWidgetProvider.findNextPrayer(data, now)
      val location = data?.optString("locationLabel").orEmpty().ifBlank { "Set your location" }
      val weather = PrayerWeatherJobService.cached(context, point)
      val age = now - (weather?.optLong("updatedAt") ?: 0L)
      val temperature = weather?.optDouble("temperature")?.takeIf { it.isFinite() && age in 0 until 6 * 60 * 60 * 1000L }
      val condition = if (temperature != null && weather != null) condition(weather.optInt("code"), weather.optBoolean("isDay"))
        else "—" to "Weather unavailable"
      val source = PendingIntent.getActivity(context, 9385,
        Intent(Intent.ACTION_VIEW, Uri.parse("https://open-meteo.com/")),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

      ids.forEach { id ->
        val views = RemoteViews(context.packageName, R.layout.prayer_weather_clock_widget)
        views.setTextViewText(R.id.widget_date, date)
        views.setTextViewText(R.id.widget_hijri, hijri)
        views.setTextViewText(R.id.widget_location, location)
        views.setString(R.id.widget_live_clock, "setTimeZone", zone.id)
        views.setTextViewText(R.id.widget_temperature, temperature?.let { "${it.roundToInt()}°C" } ?: "—")
        views.setTextViewText(R.id.widget_weather_icon, condition.first)
        views.setContentDescription(R.id.widget_weather_icon, condition.second)
        views.setTextViewText(R.id.widget_weather_source,
          if (temperature != null && age >= 90 * 60 * 1000L) "Cached · Open-Meteo" else "Open-Meteo")
        views.setOnClickPendingIntent(R.id.widget_weather_source, source)
        views.setOnClickPendingIntent(R.id.widget_root, PrayerTimesWidgetProvider.openAppIntent(context, id))
        PrayerClockWeatherWidgetProvider.setPrayerTimes(context, views, prayers, nextPrayer, now, zone)
        manager.updateAppWidget(id, views)
      }
      if (point != null) PrayerWeatherJobService.scheduleIfNeeded(context, point, weather, now)
      else PrayerWeatherJobService.cancel(context)
    }

    private fun condition(code: Int, day: Boolean): Pair<String, String> = when (code) {
      0 -> (if (day) "☀️" else "🌙") to "Clear"
      1, 2 -> (if (day) "🌤️" else "☁️") to "Partly cloudy"
      3 -> "☁️" to "Overcast"
      45, 48 -> "🌫️" to "Fog"
      51, 53, 55, 56, 57 -> "🌦️" to "Drizzle"
      61, 63, 65, 66, 67, 80, 81, 82 -> "🌧️" to "Rain"
      71, 73, 75, 77, 85, 86 -> "🌨️" to "Snow"
      95, 96, 99 -> "⛈️" to "Thunderstorms"
      else -> "—" to "Condition unavailable"
    }
  }
}
