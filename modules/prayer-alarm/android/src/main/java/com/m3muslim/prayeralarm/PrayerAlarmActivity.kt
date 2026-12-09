package com.m3muslim.prayeralarm

import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.icu.text.SimpleDateFormat as IcuSimpleDateFormat
import android.icu.util.IslamicCalendar
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.Button
import android.widget.TextView
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class PrayerAlarmActivity : Activity() {
  private val clockHandler = Handler(Looper.getMainLooper())
  private var activeTimeZone: TimeZone = TimeZone.getDefault()
  private var emblemAnimator: AnimatorSet? = null
  private var buttonPulseAnimator: AnimatorSet? = null
  private var playbackEndedReceiverRegistered = false

  private val clockTick = object : Runnable {
    override fun run() {
      updateLiveClock()
      clockHandler.postDelayed(this, 1000L)
    }
  }

  private val playbackEndedReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action == PrayerPlaybackService.ACTION_PLAYBACK_ENDED) {
        closeAlarmScreen()
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    configureLockScreenWindow()
    setContentView(R.layout.activity_prayer_alarm)
    bindAlarmContent(intent)
    findViewById<Button>(R.id.alarm_stop_button).setOnClickListener {
      stopAzanAndClose()
    }
    startUiAnimations()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    bindAlarmContent(intent)
  }

  override fun onStart() {
    super.onStart()
    registerPlaybackEndedReceiver()
    clockHandler.removeCallbacks(clockTick)
    clockHandler.post(clockTick)
  }

  override fun onResume() {
    super.onResume()
    if (!PrayerPlaybackService.isPlaying) {
      closeAlarmScreen()
    }
  }

  override fun onStop() {
    clockHandler.removeCallbacks(clockTick)
    unregisterPlaybackEndedReceiver()
    super.onStop()
  }

  override fun onDestroy() {
    emblemAnimator?.cancel()
    buttonPulseAnimator?.cancel()
    clockHandler.removeCallbacks(clockTick)
    unregisterPlaybackEndedReceiver()
    super.onDestroy()
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.action == KeyEvent.ACTION_DOWN && isStopKey(event.keyCode)) {
      stopAzanAndClose()
      return true
    }
    return super.dispatchKeyEvent(event)
  }

  private fun isStopKey(keyCode: Int): Boolean =
    keyCode == KeyEvent.KEYCODE_VOLUME_UP ||
      keyCode == KeyEvent.KEYCODE_VOLUME_DOWN ||
      keyCode == KeyEvent.KEYCODE_VOLUME_MUTE ||
      keyCode == KeyEvent.KEYCODE_POWER ||
      keyCode == KeyEvent.KEYCODE_HEADSETHOOK ||
      keyCode == KeyEvent.KEYCODE_MEDIA_STOP ||
      keyCode == KeyEvent.KEYCODE_MEDIA_PAUSE ||
      keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE

  private fun configureLockScreenWindow() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
    window.addFlags(
      WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
    )
  }

  private fun bindAlarmContent(sourceIntent: Intent?) {
    val prefs = getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
    val widgetData = try {
      prefs.getString(WIDGET_DATA_KEY, null)?.let(::JSONObject)
    } catch (_: org.json.JSONException) {
      null
    }

    val prayer = sourceIntent?.getStringExtra(EXTRA_PRAYER).orEmpty()
      .ifBlank { "Prayer" }
    val triggerAt = sourceIntent?.getLongExtra(EXTRA_TRIGGER_AT, 0L)
      ?.takeIf { it > 0L }
      ?: System.currentTimeMillis()
    val timeZoneId = sourceIntent?.getStringExtra(EXTRA_TIME_ZONE_ID).orEmpty()
      .ifBlank { widgetData?.optString("timeZoneId").orEmpty() }
      .ifBlank { TimeZone.getDefault().id }
    activeTimeZone = TimeZone.getTimeZone(timeZoneId)

    val locationLabel = sourceIntent?.getStringExtra(EXTRA_LOCATION_LABEL).orEmpty()
      .ifBlank { widgetData?.optString("locationLabel").orEmpty() }

    findViewById<TextView>(R.id.alarm_prayer_name).text = prayer
    findViewById<TextView>(R.id.alarm_prayer_time).text = formatTime(triggerAt, activeTimeZone)

    val locationView = findViewById<TextView>(R.id.alarm_location)
    if (locationLabel.isNotBlank() && locationLabel != "Set your location") {
      locationView.text = locationLabel
      locationView.visibility = View.VISIBLE
    } else {
      locationView.visibility = View.GONE
    }

    val quote = PrayerQuotes.forPrayer(prayer, triggerAt)
    findViewById<TextView>(R.id.alarm_quote_badge).text = quote.category
    findViewById<TextView>(R.id.alarm_quote_text).text = quote.text
    findViewById<TextView>(R.id.alarm_quote_source).text = quote.source

    updateLiveClock()
  }

  private fun updateLiveClock() {
    val now = System.currentTimeMillis()
    findViewById<TextView>(R.id.alarm_current_clock).text = formatTime(now, activeTimeZone)
    val gregorian = SimpleDateFormat("EEE, MMM d", Locale.getDefault()).apply {
      timeZone = activeTimeZone
    }.format(Date(now))
    val hijri = formatHijriDate(now, activeTimeZone)
    findViewById<TextView>(R.id.alarm_date_line).text = "$gregorian  ·  $hijri"
  }

  private fun formatTime(timestamp: Long, timeZone: TimeZone): String =
    SimpleDateFormat("h:mm a", Locale.getDefault()).apply {
      this.timeZone = timeZone
    }.format(Date(timestamp))

  private fun formatHijriDate(timestamp: Long, timeZone: TimeZone): String {
    val calendar = IslamicCalendar().apply {
      this.timeZone = android.icu.util.TimeZone.getTimeZone(timeZone.id)
      timeInMillis = timestamp
    }
    return IcuSimpleDateFormat("d MMMM", Locale.getDefault()).apply {
      this.calendar = calendar
    }.format(Date(timestamp))
  }

  private fun startUiAnimations() {
    val emblemCircle = findViewById<View>(R.id.alarm_emblem_circle)
    val scaleX = ObjectAnimator.ofFloat(emblemCircle, View.SCALE_X, 1f, 1.08f, 1f).apply {
      duration = 2400L
      repeatCount = ValueAnimator.INFINITE
      interpolator = LinearInterpolator()
    }
    val scaleY = ObjectAnimator.ofFloat(emblemCircle, View.SCALE_Y, 1f, 1.08f, 1f).apply {
      duration = 2400L
      repeatCount = ValueAnimator.INFINITE
      interpolator = LinearInterpolator()
    }
    emblemAnimator = AnimatorSet().apply {
      playTogether(scaleX, scaleY)
      start()
    }

    val stopButton = findViewById<View>(R.id.alarm_stop_button)
    val buttonScaleX = ObjectAnimator.ofFloat(stopButton, View.SCALE_X, 1f, 1.02f, 1f).apply {
      duration = 1800L
      repeatCount = ValueAnimator.INFINITE
      interpolator = LinearInterpolator()
    }
    val buttonScaleY = ObjectAnimator.ofFloat(stopButton, View.SCALE_Y, 1f, 1.02f, 1f).apply {
      duration = 1800L
      repeatCount = ValueAnimator.INFINITE
      interpolator = LinearInterpolator()
    }
    buttonPulseAnimator = AnimatorSet().apply {
      playTogether(buttonScaleX, buttonScaleY)
      start()
    }

    val animatedViews = listOf(
      findViewById<View>(R.id.alarm_eyebrow),
      findViewById<View>(R.id.alarm_prayer_name),
      findViewById<View>(R.id.alarm_prayer_time_pill),
      findViewById<View>(R.id.alarm_quote_card),
    )
    animatedViews.forEachIndexed { index, view ->
      view.alpha = 0f
      view.translationY = 26f
      view.animate()
        .alpha(1f)
        .translationY(0f)
        .setStartDelay(index * 90L)
        .setDuration(420L)
        .setInterpolator(DecelerateInterpolator())
        .start()
    }
  }

  private fun stopAzanAndClose() {
    PrayerPlaybackService.stop(this)
    closeAlarmScreen()
  }

  private fun closeAlarmScreen() {
    if (isFinishing || isDestroyed) return
    finishAndRemoveTask()
  }

  private fun registerPlaybackEndedReceiver() {
    if (playbackEndedReceiverRegistered) return
    val filter = IntentFilter(PrayerPlaybackService.ACTION_PLAYBACK_ENDED)
    ContextCompat.registerReceiver(
      this,
      playbackEndedReceiver,
      filter,
      ContextCompat.RECEIVER_NOT_EXPORTED
    )
    playbackEndedReceiverRegistered = true
  }

  private fun unregisterPlaybackEndedReceiver() {
    if (!playbackEndedReceiverRegistered) return
    try {
      unregisterReceiver(playbackEndedReceiver)
    } catch (_: IllegalArgumentException) {
      // Receiver was already unregistered.
    }
    playbackEndedReceiverRegistered = false
  }

  companion object {
    const val EXTRA_PRAYER = "prayer"
    const val EXTRA_TRIGGER_AT = "triggerAt"
    const val EXTRA_TIME_ZONE_ID = "timeZoneId"
    const val EXTRA_LOCATION_LABEL = "locationLabel"

    private const val WIDGET_PREFS = "m3muslim_prayer_widget"
    private const val WIDGET_DATA_KEY = "widget_data"

    fun createIntent(
      context: Context,
      prayer: String,
      triggerAt: Long,
      timeZoneId: String?,
      locationLabel: String?,
    ): Intent {
      return Intent(context, PrayerAlarmActivity::class.java).apply {
        addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_SINGLE_TOP or
            Intent.FLAG_ACTIVITY_NO_USER_ACTION
        )
        putExtra(EXTRA_PRAYER, prayer)
        putExtra(EXTRA_TRIGGER_AT, triggerAt)
        if (!timeZoneId.isNullOrBlank()) putExtra(EXTRA_TIME_ZONE_ID, timeZoneId)
        if (!locationLabel.isNullOrBlank()) putExtra(EXTRA_LOCATION_LABEL, locationLabel)
      }
    }
  }
}
