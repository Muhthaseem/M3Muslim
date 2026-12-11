package com.m3muslim.prayeralarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class PrayerBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (
      intent.action == Intent.ACTION_BOOT_COMPLETED ||
      intent.action == Intent.ACTION_MY_PACKAGE_REPLACED ||
      intent.action == Intent.ACTION_TIME_CHANGED ||
      intent.action == Intent.ACTION_DATE_CHANGED ||
      intent.action == Intent.ACTION_TIMEZONE_CHANGED ||
      intent.action == "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"
    ) {
      AlarmNotifications.createChannels(context)
      PrayerAlarmScheduler.restoreSchedule(context)
      PrayerTimesWidgetProvider.updateAll(context)
      PrayerClockWeatherWidgetProvider.scheduleRefresh(context)
      PrayerClockWeatherWidgetProvider.updateAll(context)
      PrayerWeatherWidgetProvider.updateAll(context)
    }
  }
}
