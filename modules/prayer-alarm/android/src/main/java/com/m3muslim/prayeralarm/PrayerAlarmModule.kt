package com.m3muslim.prayeralarm

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PrayerAlarmModule : Module() {
  private val context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("M3MuslimPrayerAlarm")

    Function("ensureNotificationChannels") {
      AlarmNotifications.createChannels(context)
    }

    AsyncFunction("replaceSchedule") { schedule: String ->
      PrayerAlarmScheduler.replaceSchedule(context, schedule)
    }

    AsyncFunction("updatePrayerWidget") { data: String ->
      PrayerTimesWidgetProvider.storeAndUpdate(context, data)
    }

    Function("requestWidgetPin") { automatic: Boolean ->
      PrayerTimesWidgetProvider.requestPin(context, automatic)
    }

    Function("requestPrayerCountdownWidgetPin") { automatic: Boolean ->
      PrayerClockWeatherWidgetProvider.requestPin(context, automatic)
    }
  }
}
