package com.m3muslim.prayeralarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import androidx.core.app.NotificationCompat

internal object AlarmNotifications {
  const val PRAYER_REMINDERS_CHANNEL = "prayer-reminders"
  const val AZAN_PLAYBACK_CHANNEL = "azan-playback"

  fun createChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    manager.createNotificationChannel(channel(PRAYER_REMINDERS_CHANNEL, "Prayer reminders", NotificationManager.IMPORTANCE_DEFAULT))
    manager.createNotificationChannel(channel(AZAN_PLAYBACK_CHANNEL, "Azan playback", NotificationManager.IMPORTANCE_LOW))
  }

  fun showReminder(context: Context, notificationId: Int, title: String, body: String) {
    createChannels(context)
    val notification = NotificationCompat.Builder(context, PRAYER_REMINDERS_CHANNEL)
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(contentIntent(context, notificationId))
      .setAutoCancel(true)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .build()
    manager(context).notify(notificationId, notification)
  }

  fun playbackNotification(context: Context, notificationId: Int, prayer: String): Notification {
    val stopIntent = PendingIntent.getService(
      context,
      notificationId,
      Intent(context, PrayerPlaybackService::class.java).setAction(PrayerPlaybackService.ACTION_STOP_PLAYBACK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    return NotificationCompat.Builder(context, AZAN_PLAYBACK_CHANNEL)
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle("$prayer prayer time")
      .setContentText("Azan is playing")
      .setContentIntent(contentIntent(context, notificationId))
      .addAction(android.R.drawable.ic_media_pause, "Stop", stopIntent)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .build()
  }

  private fun channel(id: String, name: String, importance: Int): NotificationChannel {
    return NotificationChannel(id, name, importance).apply {
      description = name
      setSound(
        null,
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      enableVibration(false)
      setShowBadge(false)
    }
  }

  private fun contentIntent(context: Context, requestCode: Int): PendingIntent? {
    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(
      context,
      requestCode,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun manager(context: Context): NotificationManager =
    context.getSystemService(NotificationManager::class.java)
      ?: error("Android notification service is unavailable.")
}
