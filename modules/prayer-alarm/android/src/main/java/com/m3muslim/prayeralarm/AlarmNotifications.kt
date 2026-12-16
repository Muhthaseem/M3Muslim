package com.m3muslim.prayeralarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.media.AudioAttributes
import android.os.Build
import androidx.core.app.NotificationCompat

internal object AlarmNotifications {
  const val PRAYER_REMINDERS_CHANNEL = "prayer-reminders"
  const val AZAN_PLAYBACK_CHANNEL = "azan-alarm-alert"
  private const val LEGACY_AZAN_PLAYBACK_CHANNEL = "azan-playback"
  private const val APP_ICON_ACCENT_COLOR = 0xFF195134.toInt()
  private const val LARGE_ICON_SIZE_PX = 128

  fun createChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    manager.deleteNotificationChannel(LEGACY_AZAN_PLAYBACK_CHANNEL)
    manager.createNotificationChannel(channel(PRAYER_REMINDERS_CHANNEL, "Prayer reminders", NotificationManager.IMPORTANCE_DEFAULT))
    manager.createNotificationChannel(channel(AZAN_PLAYBACK_CHANNEL, "Azan alarm", NotificationManager.IMPORTANCE_HIGH))
  }

  fun showReminder(context: Context, notificationId: Int, title: String, body: String): Boolean {
    createChannels(context)
    val manager = manager(context)
    if (!manager.areNotificationsEnabled()) return false
    val channel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.getNotificationChannel(PRAYER_REMINDERS_CHANNEL)
    } else null
    if (channel?.importance == NotificationManager.IMPORTANCE_NONE) return false
    val notification = NotificationCompat.Builder(context, PRAYER_REMINDERS_CHANNEL)
      .setSmallIcon(R.drawable.ic_notification_app)
      .setColor(APP_ICON_ACCENT_COLOR)
      .setLargeIcon(appIconBitmap(context))
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(contentIntent(context, notificationId))
      .setAutoCancel(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .build()
    manager.notify(notificationId, notification)
    return channel == null || channel.importance >= NotificationManager.IMPORTANCE_DEFAULT
  }

  fun playbackNotification(
    context: Context,
    notificationId: Int,
    prayer: String,
    triggerAt: Long,
    timeZoneId: String?,
    locationLabel: String?,
  ): Notification {
    val stopIntent = PendingIntent.getService(
      context,
      notificationId,
      Intent(context, PrayerPlaybackService::class.java).setAction(PrayerPlaybackService.ACTION_STOP_PLAYBACK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val alarmPendingIntent = PendingIntent.getActivity(
      context,
      notificationId + 20_000,
      PrayerAlarmActivity.createIntent(context, prayer, triggerAt, timeZoneId, locationLabel),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    return NotificationCompat.Builder(context, AZAN_PLAYBACK_CHANNEL)
      .setSmallIcon(R.drawable.ic_notification_app)
      .setColor(APP_ICON_ACCENT_COLOR)
      .setLargeIcon(appIconBitmap(context))
      .setContentTitle("$prayer prayer time")
      .setContentText("Azan is playing")
      .setContentIntent(alarmPendingIntent)
      .setFullScreenIntent(alarmPendingIntent, true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .addAction(android.R.drawable.ic_menu_view, "Open alarm", alarmPendingIntent)
      .addAction(android.R.drawable.ic_media_pause, "Stop", stopIntent)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .build()
  }

  private fun appIconBitmap(context: Context): Bitmap? {
    val drawable = try {
      context.packageManager.getApplicationIcon(context.applicationInfo)
    } catch (_: Exception) {
      return null
    }
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
      return drawable.bitmap
    }
    val width = drawable.intrinsicWidth.takeIf { it > 0 } ?: LARGE_ICON_SIZE_PX
    val height = drawable.intrinsicHeight.takeIf { it > 0 } ?: LARGE_ICON_SIZE_PX
    val size = maxOf(width, height).coerceAtMost(LARGE_ICON_SIZE_PX)
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, canvas.width, canvas.height)
    drawable.draw(canvas)
    return bitmap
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
