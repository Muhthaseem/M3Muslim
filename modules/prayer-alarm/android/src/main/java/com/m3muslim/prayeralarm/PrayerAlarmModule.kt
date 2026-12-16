package com.m3muslim.prayeralarm

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues
import java.util.TimeZone

class PrayerAlarmModule : Module() {
  private var stopReminderPreview: (() -> Unit)? = null

  private val context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("M3MuslimPrayerAlarm")

    Function("allowsPrayerSound") {
      PrayerAudio.allowsSound(context)
    }

    @Suppress("DEPRECATION")
    Function("hasRecitationPlaybackService") {
      val component = ComponentName(context, "expo.modules.audio.service.AudioControlsService")
      try {
        val service = context.packageManager.getServiceInfo(component, 0)
        service.enabled && (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
          service.foregroundServiceType and ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK != 0)
      } catch (_: PackageManager.NameNotFoundException) {
        false
      }
    }

    AsyncFunction("previewReminderTone") { tone: String, volume: Double ->
      stopReminderPreview?.invoke()
      stopReminderPreview = PrayerAudio.playReminder(context, tone, volume.toFloat())
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopReminderTonePreview") {
      stopReminderPreview?.invoke()
      stopReminderPreview = null
    }.runOnQueue(Queues.MAIN)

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

    Function("requestPrayerLiveClockWidgetPin") {
      PrayerLiveClockWidgetProvider.requestPin(context)
    }

    Function("requestPrayerWeatherWidgetPin") {
      PrayerWeatherWidgetProvider.requestPin(context)
    }

    Function("requestPrayerScheduleWidgetPin") {
      PrayerScheduleWidgetProvider.requestPin(context)
    }

    Function("formatHijriDate") { timestamp: Double, zoneId: String ->
      val zone = if (zoneId.isEmpty()) TimeZone.getDefault() else TimeZone.getTimeZone(zoneId)
      HijriDateFormat.format(timestamp.toLong(), zone)
    }

    Function("canUseFullScreenIntent") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() ?: true
      } else {
        true
      }
    }

    Function("requestFullScreenIntentAccess") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        return@Function false
      }
      val intent = Intent(
        Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
        Uri.parse("package:${context.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    }

    Function("canOpenAlarmOverApps") {
      Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || Settings.canDrawOverlays(context)
    }

    Function("requestAlarmOverAppsAccess") {
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${context.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    }
  }
}
