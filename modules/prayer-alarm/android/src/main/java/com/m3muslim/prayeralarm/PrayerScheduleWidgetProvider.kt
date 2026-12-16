package com.m3muslim.prayeralarm

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.TimeZone

class PrayerScheduleWidgetProvider : PrayerTimesWidgetProvider() {
  companion object {
    fun requestPin(context: Context): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
      val manager = AppWidgetManager.getInstance(context)
      return manager.isRequestPinAppWidgetSupported &&
        manager.requestPinAppWidget(ComponentName(context, PrayerScheduleWidgetProvider::class.java), null, null)
    }

    fun updateWidgets(
      context: Context,
      manager: AppWidgetManager,
      ids: IntArray,
      today: JSONObject?,
      timeZone: TimeZone,
      nextPrayer: Pair<String, Long>?
    ) {
      val prayers = today?.optJSONArray("prayers")
      val times = (0 until (prayers?.length() ?: 0))
        .mapNotNull { prayers?.optJSONObject(it) }
        .associate { it.optString("key") to it.optLong("triggerAt") }
      val names = listOf("Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha")
      val hasSchedule = names.any { times.getOrDefault(it, 0L) != 0L }
      val views = RemoteViews(context.packageName, R.layout.prayer_schedule_widget)
      views.setViewVisibility(R.id.widget_schedule_empty, if (hasSchedule) View.GONE else View.VISIBLE)
      views.setViewVisibility(R.id.widget_schedule_rows, if (hasSchedule) View.VISIBLE else View.GONE)
      views.removeAllViews(R.id.widget_schedule_rows)
      if (hasSchedule) {
        names.forEach { name ->
          val row = RemoteViews(context.packageName, R.layout.prayer_schedule_widget_row)
          val time = times[name]?.takeIf { it != 0L }
          if (nextPrayer?.first == name && nextPrayer.second == time) {
            row.setInt(R.id.widget_schedule_row, "setBackgroundResource", R.drawable.prayer_schedule_next_row)
            row.setTextColor(R.id.widget_schedule_name, context.getColor(R.color.prayer_widget_mint))
            row.setTextColor(R.id.widget_schedule_time, context.getColor(R.color.prayer_widget_mint))
          }
          row.setTextViewText(R.id.widget_schedule_name, name)
          row.setTextViewText(R.id.widget_schedule_time, time?.let {
            PrayerTimesWidgetProvider.formatPrayerTime(it, timeZone)
          } ?: "—")
          views.addView(R.id.widget_schedule_rows, row)
        }
      }
      views.setOnClickPendingIntent(R.id.widget_root, PrayerTimesWidgetProvider.openAppIntent(context, ids.first()))
      manager.updateAppWidget(ids, views)
    }
  }
}
