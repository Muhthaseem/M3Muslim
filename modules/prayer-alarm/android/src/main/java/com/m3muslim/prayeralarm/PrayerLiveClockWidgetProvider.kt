package com.m3muslim.prayeralarm

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.TimeZone

class PrayerLiveClockWidgetProvider : PrayerTimesWidgetProvider() {
  companion object {
    fun requestPin(context: Context): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
      val manager = AppWidgetManager.getInstance(context)
      return manager.isRequestPinAppWidgetSupported &&
        manager.requestPinAppWidget(ComponentName(context, PrayerLiveClockWidgetProvider::class.java), null, null)
    }

    internal fun updateWidgets(
      context: Context,
      manager: AppWidgetManager,
      ids: IntArray,
      today: JSONObject?,
      now: Long,
      upcoming: Pair<String, Long>?,
      timeZone: TimeZone,
      date: String,
      hijriDate: String,
      location: String,
      prayerTime: String
    ) {
      ids.forEach { id ->
        val height = PrayerTimelineChart.heightForWidget(manager.getAppWidgetOptions(id), besideClock = true)
        val chart = PrayerTimelineChart.render(today, now, upcoming, timeZone, height, withAzanTimes = true)
        val views = RemoteViews(context.packageName, R.layout.prayer_live_clock_widget)
        views.setTextViewText(R.id.widget_date, date)
        views.setTextViewText(R.id.widget_hijri, hijriDate)
        views.setTextViewText(R.id.widget_location, location)
        views.setTextViewText(R.id.widget_prayer_name, upcoming?.first ?: "Prayer Clock")
        views.setTextViewText(R.id.widget_prayer_time, prayerTime)
        views.setViewVisibility(R.id.widget_prayer_time, if (prayerTime.isEmpty()) View.GONE else View.VISIBLE)
        views.setString(R.id.widget_live_clock, "setTimeZone", timeZone.id)
        views.setViewVisibility(R.id.widget_timeline, if (chart == null) View.GONE else View.VISIBLE)
        views.setViewVisibility(R.id.widget_chart_empty, if (chart == null) View.VISIBLE else View.GONE)
        if (chart != null) {
          views.setImageViewBitmap(R.id.widget_timeline, chart)
          val prayers = today?.optJSONArray("prayers")
          val description = (0 until (prayers?.length() ?: 0)).mapNotNull { index ->
            val prayer = prayers?.optJSONObject(index) ?: return@mapNotNull null
            val name = prayer.optString("key")
            val time = prayer.optLong("triggerAt")
            if (name == "Sunrise" || time <= 0) null
            else "$name ${PrayerTimesWidgetProvider.formatPrayerTime(time, timeZone)}"
          }.joinToString(", ")
          views.setContentDescription(R.id.widget_timeline, "Azan times. $description")
        }
        views.setOnClickPendingIntent(R.id.widget_root, PrayerTimesWidgetProvider.openAppIntent(context, id))
        manager.updateAppWidget(id, views)
      }
    }
  }
}
