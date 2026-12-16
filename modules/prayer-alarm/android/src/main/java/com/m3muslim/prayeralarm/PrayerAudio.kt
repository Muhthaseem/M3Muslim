package com.m3muslim.prayeralarm

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Handler
import android.os.Build
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log

internal object PrayerAudio {
  fun allowsSound(context: Context): Boolean =
    context.getSystemService(AudioManager::class.java)?.ringerMode == AudioManager.RINGER_MODE_NORMAL &&
      allowsAlerts(context)

  fun allowsAlerts(context: Context): Boolean =
    context.getSystemService(NotificationManager::class.java)?.currentInterruptionFilter ==
      NotificationManager.INTERRUPTION_FILTER_ALL

  @Suppress("DEPRECATION")
  fun vibrateIfInVibrateMode(context: Context, pattern: LongArray) {
    if (!allowsAlerts(context) || pattern.size < 2 ||
      context.getSystemService(AudioManager::class.java)?.ringerMode != AudioManager.RINGER_MODE_VIBRATE
    ) return
    val vibrator = context.getSystemService(Vibrator::class.java) ?: return
    val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1), attributes)
    } else {
      vibrator.vibrate(pattern, -1, attributes)
    }
  }

  fun playReminder(
    context: Context,
    tone: String,
    volume: Float,
    onFinish: () -> Unit = {}
  ): (() -> Unit)? {
    val resource = when (tone) {
      "reminder_chime" -> R.raw.reminder_chime
      "reminder_bells" -> R.raw.reminder_bells
      "reminder_pulse" -> R.raw.reminder_pulse
      "reminder_marimba" -> R.raw.reminder_marimba
      "reminder_harp" -> R.raw.reminder_harp
      "reminder_ascending" -> R.raw.reminder_ascending
      else -> return null
    }
    if (volume <= 0f || !allowsSound(context) || PrayerPlaybackService.isPlaying) return null

    val attributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val handler = Handler(Looper.getMainLooper())
    val player = MediaPlayer()
    val deadline = SystemClock.elapsedRealtime() + 6000L
    var released = false
    lateinit var check: Runnable

    fun finish() {
      if (released) return
      released = true
      handler.removeCallbacks(check)
      player.release()
      onFinish()
    }

    check = Runnable {
      if (SystemClock.elapsedRealtime() >= deadline || !allowsSound(context) || PrayerPlaybackService.isPlaying) {
        finish()
      } else {
        handler.postDelayed(check, 200L)
      }
    }

    try {
      player.setWakeMode(context, PowerManager.PARTIAL_WAKE_LOCK)
      player.setAudioAttributes(attributes)
      val gain = volume.coerceIn(0f, 1f)
      player.setVolume(gain, gain)
      player.setOnCompletionListener { finish() }
      player.setOnErrorListener { _, _, _ ->
        finish()
        true
      }
      player.setOnPreparedListener {
        if (allowsSound(context) && !PrayerPlaybackService.isPlaying) it.start() else finish()
      }
      context.resources.openRawResourceFd(resource).use {
        player.setDataSource(it.fileDescriptor, it.startOffset, it.length)
      }
      player.prepareAsync()
      handler.postDelayed(check, 200L)
    } catch (error: Exception) {
      Log.w("M3MuslimPrayerAlarm", "Could not play reminder tone.", error)
      finish()
    }
    return ::finish
  }
}
