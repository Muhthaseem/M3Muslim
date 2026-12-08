package com.m3muslim.prayeralarm

import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import android.content.pm.ServiceInfo

class PrayerPlaybackService : Service() {
  private var mediaPlayer: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var notificationId = 1
  private var prayer = ""
  private var completed = false
  private var playbackGeneration = 0
  private var audioFocusRequested = false
  private var audioManager: AudioManager? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent == null) {
      stopSelf(startId)
      return START_NOT_STICKY
    }
    if (intent.action == ACTION_STOP_PLAYBACK) {
      stopPlayback(startId)
      return START_NOT_STICKY
    }

    playbackGeneration += 1
    val generation = playbackGeneration
    AlarmNotifications.createChannels(this)
    completed = false
    stopVibration()
    mediaPlayer?.release()
    mediaPlayer = null
    abandonAudioFocus()
    notificationId = intent.getIntExtra(
      "notificationId",
      PrayerAlarmReceiver.notificationId(intent.getStringExtra("id").orEmpty())
    )
    prayer = intent.getStringExtra("prayer").orEmpty()
    startPlaybackNotification()
    startVibration(intent)
    startAzan(intent, startId, generation)
    return START_NOT_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    playbackGeneration += 1
    completed = true
    stopVibration()
    mediaPlayer?.release()
    mediaPlayer = null
    abandonAudioFocus()
    super.onDestroy()
  }

  private fun startPlaybackNotification() {
    val notification = AlarmNotifications.playbackNotification(this, notificationId, prayer)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        notificationId,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      )
    } else {
      startForeground(notificationId, notification)
    }
  }

  private fun startAzan(intent: Intent, startId: Int, generation: Int) {
    val manager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    audioManager = manager
    @Suppress("DEPRECATION")
    val focus = manager.requestAudioFocus(
      null,
      AudioManager.STREAM_ALARM,
      AudioManager.AUDIOFOCUS_GAIN
    )
    if (focus != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
      finishPlayback(startId, generation)
      return
    }
    audioFocusRequested = true

    val resourceName = intent.getStringExtra("soundResource").orEmpty()
    val resourceId = resources.getIdentifier(resourceName, "raw", packageName)
    if (resourceId == 0) {
      finishPlayback(startId, generation)
      return
    }

    try {
      val player = MediaPlayer()
      mediaPlayer = player
      player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
      player.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      val volume = intent.getFloatExtra("volume", 1f).coerceIn(0f, 1f)
      player.setVolume(volume, volume)
      player.setOnCompletionListener { finishPlayback(startId, generation) }
      player.setOnErrorListener { _, _, _ ->
        finishPlayback(startId, generation)
        true
      }
      player.setOnPreparedListener {
        if (generation == playbackGeneration && !completed) it.start()
      }
      val descriptor = resources.openRawResourceFd(resourceId)
      descriptor.use {
        player.setDataSource(it.fileDescriptor, it.startOffset, it.length)
      }
      player.prepareAsync()
    } catch (error: Exception) {
      android.util.Log.e("M3MuslimPrayerAlarm", "Could not start Azan playback.", error)
      finishPlayback(startId, generation)
    }
  }

  private fun startVibration(intent: Intent) {
    if (!intent.getBooleanExtra("vibrationEnabled", false)) return
    val pattern = intent.getLongArrayExtra("vibrationPattern") ?: return
    if (pattern.size < 2) return
    val deviceVibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
    vibrator = deviceVibrator
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      deviceVibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
    } else {
      @Suppress("DEPRECATION")
      deviceVibrator.vibrate(pattern, 0)
    }
  }

  @Synchronized
  private fun finishPlayback(startId: Int, generation: Int) {
    if (completed || generation != playbackGeneration) return
    completed = true
    stopVibration()
    mediaPlayer?.release()
    mediaPlayer = null
    abandonAudioFocus()
    stopForeground(true)
    stopSelf(startId)
  }

  @Synchronized
  private fun stopPlayback(startId: Int) {
    playbackGeneration += 1
    completed = true
    stopVibration()
    mediaPlayer?.release()
    mediaPlayer = null
    abandonAudioFocus()
    stopForeground(true)
    stopSelf(startId)
  }

  private fun stopVibration() {
    vibrator?.cancel()
    vibrator = null
  }

  @Suppress("DEPRECATION")
  private fun abandonAudioFocus() {
    if (!audioFocusRequested) return
    audioManager?.abandonAudioFocus(null)
    audioFocusRequested = false
    audioManager = null
  }

  companion object {
    const val ACTION_STOP_PLAYBACK = "com.m3muslim.prayeralarm.STOP_PLAYBACK"
  }
}
