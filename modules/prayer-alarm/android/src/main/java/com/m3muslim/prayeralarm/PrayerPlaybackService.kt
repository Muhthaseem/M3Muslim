package com.m3muslim.prayeralarm

import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.KeyEvent
import androidx.core.content.ContextCompat

class PrayerPlaybackService : Service() {
  private var mediaPlayer: MediaPlayer? = null
  private var mediaSession: MediaSession? = null
  private var vibrator: Vibrator? = null
  private var notificationId = 1
  private var prayer = ""
  private var triggerAt = 0L
  private var timeZoneId: String? = null
  private var locationLabel: String? = null
  private var completed = false
  private var playbackGeneration = 0
  private var latestStartId = 0
  private var audioFocusRequested = false
  private var audioManager: AudioManager? = null
  private var hardwareButtonReceiverRegistered = false
  private var initialRingerMode: Int? = null
  private var ignoreScreenOnUntilElapsedMs = 0L

  private val hardwareButtonReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (completed) return
      when (intent.action) {
        Intent.ACTION_SCREEN_OFF,
        ACTION_VOLUME_CHANGED,
        ACTION_STREAM_MUTE_CHANGED -> stopPlayback(latestStartId)
        Intent.ACTION_SCREEN_ON -> {
          if (SystemClock.elapsedRealtime() < ignoreScreenOnUntilElapsedMs) {
            return
          }
          stopPlayback(latestStartId)
        }
        AudioManager.RINGER_MODE_CHANGED_ACTION -> {
          if (isInitialStickyBroadcast) return
          val currentMode = (getSystemService(Context.AUDIO_SERVICE) as? AudioManager)?.ringerMode
          if (initialRingerMode != null && currentMode != null && currentMode != initialRingerMode) {
            stopPlayback(latestStartId)
          }
        }
      }
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent == null) {
      stopSelf(startId)
      return START_NOT_STICKY
    }
    if (intent.action == ACTION_STOP_PLAYBACK) {
      stopPlayback(startId)
      return START_NOT_STICKY
    }

    latestStartId = startId
    playbackGeneration += 1
    val generation = playbackGeneration
    AlarmNotifications.createChannels(this)
    completed = false
    cleanupPlaybackResources()
    notificationId = intent.getIntExtra(
      "notificationId",
      PrayerAlarmReceiver.notificationId(intent.getStringExtra("id").orEmpty())
    )
    prayer = intent.getStringExtra("prayer").orEmpty()
    triggerAt = intent.getLongExtra(PrayerAlarmActivity.EXTRA_TRIGGER_AT, 0L)
      .takeIf { it > 0L }
      ?: System.currentTimeMillis()
    timeZoneId = intent.getStringExtra(PrayerAlarmActivity.EXTRA_TIME_ZONE_ID)
    locationLabel = intent.getStringExtra(PrayerAlarmActivity.EXTRA_LOCATION_LABEL)

    val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
    val wasScreenInteractive = powerManager?.isInteractive ?: true
    val fullScreenAllowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() ?: true
    } else {
      true
    }
    ignoreScreenOnUntilElapsedMs = if (!wasScreenInteractive && fullScreenAllowed) {
      SystemClock.elapsedRealtime() + ALARM_SCREEN_WAKE_GRACE_MS
    } else {
      0L
    }

    isPlaying = true
    registerHardwareButtonReceiver()
    startMediaSession()
    startPlaybackNotification()
    launchAlarmScreen()
    startVibration(intent)
    startAzan(intent, startId, generation)
    return START_NOT_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    playbackGeneration += 1
    completed = true
    cleanupPlaybackResources()
    super.onDestroy()
  }

  private fun registerHardwareButtonReceiver() {
    if (hardwareButtonReceiverRegistered) return
    initialRingerMode = (getSystemService(Context.AUDIO_SERVICE) as? AudioManager)?.ringerMode
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_SCREEN_ON)
      addAction(ACTION_VOLUME_CHANGED)
      addAction(ACTION_STREAM_MUTE_CHANGED)
      addAction(AudioManager.RINGER_MODE_CHANGED_ACTION)
    }
    ContextCompat.registerReceiver(
      this,
      hardwareButtonReceiver,
      filter,
      ContextCompat.RECEIVER_NOT_EXPORTED
    )
    hardwareButtonReceiverRegistered = true
  }

  private fun unregisterHardwareButtonReceiver() {
    if (!hardwareButtonReceiverRegistered) return
    try {
      unregisterReceiver(hardwareButtonReceiver)
    } catch (_: IllegalArgumentException) {
      // Receiver was already unregistered.
    }
    hardwareButtonReceiverRegistered = false
    initialRingerMode = null
  }

  private fun startMediaSession() {
    releaseMediaSession()
    val session = MediaSession(this, MEDIA_SESSION_TAG)
    session.setCallback(object : MediaSession.Callback() {
      override fun onStop() {
        stopPlayback(latestStartId)
      }

      override fun onPause() {
        stopPlayback(latestStartId)
      }

      override fun onMediaButtonEvent(mediaButtonIntent: Intent): Boolean {
        val keyEvent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          mediaButtonIntent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
        } else {
          @Suppress("DEPRECATION")
          mediaButtonIntent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
        }
        if (keyEvent?.action == KeyEvent.ACTION_DOWN) {
          stopPlayback(latestStartId)
          return true
        }
        return super.onMediaButtonEvent(mediaButtonIntent)
      }
    })
    session.setPlaybackState(
      PlaybackState.Builder()
        .setActions(
          PlaybackState.ACTION_STOP or
            PlaybackState.ACTION_PAUSE or
            PlaybackState.ACTION_PLAY_PAUSE
        )
        .setState(PlaybackState.STATE_PLAYING, 0L, 1f)
        .build()
    )
    session.isActive = true
    mediaSession = session
  }

  private fun releaseMediaSession() {
    mediaSession?.let { session ->
      session.isActive = false
      session.release()
    }
    mediaSession = null
  }

  private fun startPlaybackNotification() {
    val notification = AlarmNotifications.playbackNotification(
      this,
      notificationId,
      prayer,
      triggerAt,
      timeZoneId,
      locationLabel
    )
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

  private fun launchAlarmScreen() {
    try {
      startActivity(
        PrayerAlarmActivity.createIntent(
          this,
          prayer,
          triggerAt,
          timeZoneId,
          locationLabel
        )
      )
    } catch (_: Exception) {
      // Background activity start may be deferred to the notification fullScreenIntent.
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
    cleanupPlaybackResources()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf(startId)
  }

  @Synchronized
  private fun stopPlayback(startId: Int) {
    playbackGeneration += 1
    completed = true
    cleanupPlaybackResources()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf(startId)
  }

  private fun cleanupPlaybackResources() {
    val wasPlaying = isPlaying
    isPlaying = false
    ignoreScreenOnUntilElapsedMs = 0L
    unregisterHardwareButtonReceiver()
    releaseMediaSession()
    stopVibration()
    mediaPlayer?.release()
    mediaPlayer = null
    abandonAudioFocus()
    if (wasPlaying) {
      sendBroadcast(Intent(ACTION_PLAYBACK_ENDED).setPackage(packageName))
    }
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
    const val ACTION_PLAYBACK_ENDED = "com.m3muslim.prayeralarm.PLAYBACK_ENDED"
    private const val ACTION_VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION"
    private const val ACTION_STREAM_MUTE_CHANGED = "android.media.STREAM_MUTE_CHANGED_ACTION"
    private const val MEDIA_SESSION_TAG = "M3MuslimAzan"
    private const val ALARM_SCREEN_WAKE_GRACE_MS = 2500L

    @Volatile
    var isPlaying: Boolean = false
      private set

    fun stop(context: Context) {
      if (!isPlaying) return
      val stopIntent = Intent(context, PrayerPlaybackService::class.java)
        .setAction(ACTION_STOP_PLAYBACK)
      context.startService(stopIntent)
    }
  }
}
