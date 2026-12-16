package com.m3muslim.prayeralarm

import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.TypedValue
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.Button
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class PrayerAlarmActivity : Activity() {
  private val clockHandler = Handler(Looper.getMainLooper())
  private var activeTimeZone: TimeZone = TimeZone.getDefault()
  private var emblemAnimator: AnimatorSet? = null
  private var playbackEndedReceiverRegistered = false
  private var duaVisible = false
  private var duaVolume = 0f
  private var duaAutoPlayAttempted = false
  private var duaPlayer: MediaPlayer? = null
  private var duaViewStarted = false

  private val clockTick = object : Runnable {
    override fun run() {
      updateLiveClock()
      if (duaVisible && !PrayerAudio.allowsSound(this@PrayerAlarmActivity)) stopDuaAudio()
      clockHandler.postDelayed(this, 1000L)
    }
  }

  private val playbackEndedReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action == PrayerPlaybackService.ACTION_PLAYBACK_ENDED) {
        if (!showCompletedAzan(animate = true)) closeAlarmScreen()
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    configureLockScreenWindow()
    WindowCompat.setDecorFitsSystemWindows(window, false)
    setContentView(R.layout.activity_prayer_alarm)
    applySafeInsets(findViewById(R.id.alarm_root))
    duaAutoPlayAttempted = savedInstanceState?.getBoolean(STATE_DUA_AUTOPLAY_ATTEMPTED) == true
    bindAlarmContent(intent)
    findViewById<Button>(R.id.alarm_stop_button).setOnClickListener {
      stopAzanAndClose()
    }
    startUiAnimations()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    stopDuaAudio()
    duaAutoPlayAttempted = false
    resetDuaCard()
    bindAlarmContent(intent)
  }

  override fun onStart() {
    super.onStart()
    duaViewStarted = true
    registerPlaybackEndedReceiver()
    clockHandler.removeCallbacks(clockTick)
    clockHandler.post(clockTick)
  }

  override fun onResume() {
    super.onResume()
    if (!PrayerPlaybackService.isPlaying && !showCompletedAzan(animate = false)) {
      closeAlarmScreen()
    }
  }

  override fun onStop() {
    duaViewStarted = false
    stopDuaAudio()
    clockHandler.removeCallbacks(clockTick)
    unregisterPlaybackEndedReceiver()
    super.onStop()
  }

  override fun onDestroy() {
    emblemAnimator?.cancel()
    findViewById<View>(R.id.alarm_quote_card).animate().cancel()
    stopDuaAudio()
    clockHandler.removeCallbacks(clockTick)
    unregisterPlaybackEndedReceiver()
    super.onDestroy()
  }

  override fun onSaveInstanceState(outState: Bundle) {
    outState.putBoolean(STATE_DUA_AUTOPLAY_ATTEMPTED, duaAutoPlayAttempted)
    super.onSaveInstanceState(outState)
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

  private fun applySafeInsets(root: View) {
    val left = root.paddingLeft
    val top = root.paddingTop
    val right = root.paddingRight
    val bottom = root.paddingBottom
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, windowInsets ->
      val safe = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      view.setPadding(left + safe.left, top + safe.top, right + safe.right, bottom + safe.bottom)
      windowInsets
    }
    ViewCompat.requestApplyInsets(root)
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
    findViewById<TextView>(R.id.alarm_quote_tamil).apply {
      textLocale = Locale.forLanguageTag("ta-LK")
      text = quote.tamil
    }
    findViewById<TextView>(R.id.alarm_quote_sinhala).apply {
      textLocale = Locale.forLanguageTag("si-LK")
      text = quote.sinhala
    }
    findViewById<TextView>(R.id.alarm_quote_source).text = quote.source

    updateLiveClock()
  }

  private fun updateLiveClock() {
    val now = System.currentTimeMillis()
    findViewById<TextView>(R.id.alarm_current_clock).text = formatTime(now, activeTimeZone)
    val gregorian = SimpleDateFormat("EEE, MMM d", Locale.getDefault()).apply {
      timeZone = activeTimeZone
    }.format(Date(now))
    val hijri = HijriDateFormat.format(now, activeTimeZone)
    findViewById<TextView>(R.id.alarm_date_line).text = "$gregorian  ·  $hijri"
  }

  private fun formatTime(timestamp: Long, timeZone: TimeZone): String =
    SimpleDateFormat("h:mm", Locale.getDefault()).apply {
      this.timeZone = timeZone
    }.format(Date(timestamp))

  private fun showCompletedAzan(animate: Boolean): Boolean {
    val completion = PrayerPlaybackService.completedAzan ?: return false
    if (completion.triggerAt != intent.getLongExtra(EXTRA_TRIGGER_AT, 0L)) return false
    if (duaVisible) return true
    duaVisible = true
    duaVolume = completion.volume

    val card = findViewById<View>(R.id.alarm_quote_card)
    card.animate().cancel()
    val useMotion = animate && (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled())
    if (useMotion) {
      card.animate().alpha(0f).scaleX(0.98f).scaleY(0.98f).setStartDelay(0).setDuration(160)
        .withEndAction { bindDuaCard(card, animate = true) }
        .start()
    } else {
      bindDuaCard(card, animate = false)
    }
    return true
  }

  private fun bindDuaCard(card: View, animate: Boolean) {
    findViewById<View>(R.id.alarm_current_clock).visibility = View.GONE
    findViewById<View>(R.id.alarm_date_line).visibility = View.GONE
    findViewById<View>(R.id.alarm_emblem_container).visibility = View.GONE
    findViewById<TextView>(R.id.alarm_eyebrow).setText(R.string.alarm_post_azan_heading)
    findViewById<TextView>(R.id.alarm_quote_badge).setText(R.string.alarm_dua_title)
    findViewById<TextView>(R.id.alarm_dua_arabic).apply {
      textLocale = Locale.forLanguageTag("ar")
      setText(R.string.alarm_dua_arabic)
      visibility = View.VISIBLE
    }
    findViewById<TextView>(R.id.alarm_quote_text).apply {
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      setText(R.string.alarm_dua_english)
    }
    findViewById<TextView>(R.id.alarm_quote_tamil).setText(R.string.alarm_dua_tamil)
    findViewById<TextView>(R.id.alarm_quote_sinhala).setText(R.string.alarm_dua_sinhala)
    findViewById<TextView>(R.id.alarm_quote_source).setText(R.string.alarm_dua_source)
    findViewById<Button>(R.id.alarm_stop_button).setText(R.string.alarm_dua_done)
    if (animate) {
      card.translationY = 12f * resources.displayMetrics.density
      card.animate().alpha(1f).scaleX(1f).scaleY(1f).translationY(0f)
        .setDuration(260).setInterpolator(DecelerateInterpolator()).start()
    } else {
      card.alpha = 1f
    }
    findViewById<ScrollView>(R.id.alarm_scroll).scrollTo(0, 0)
    if (!duaAutoPlayAttempted && duaViewStarted) {
      duaAutoPlayAttempted = true
      playDuaAudio()
    }
  }

  private fun resetDuaCard() {
    duaVisible = false
    val card = findViewById<View>(R.id.alarm_quote_card)
    card.animate().cancel()
    card.alpha = 1f
    card.scaleX = 1f
    card.scaleY = 1f
    card.translationY = 0f
    findViewById<View>(R.id.alarm_current_clock).visibility = View.VISIBLE
    findViewById<View>(R.id.alarm_date_line).visibility = View.VISIBLE
    findViewById<View>(R.id.alarm_emblem_container).visibility = View.VISIBLE
    findViewById<TextView>(R.id.alarm_eyebrow).text = "IT'S TIME FOR"
    findViewById<TextView>(R.id.alarm_quote_text).setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
    findViewById<View>(R.id.alarm_dua_arabic).visibility = View.GONE
    findViewById<Button>(R.id.alarm_stop_button).text = "Stop Azan"
    findViewById<ScrollView>(R.id.alarm_scroll).scrollTo(0, 0)
  }

  private fun playDuaAudio() {
    if (!duaVisible || !duaViewStarted || duaVolume <= 0f || !PrayerAudio.allowsSound(this)) return
    stopDuaAudio()
    val resourceId = resources.getIdentifier("dua_after_azan", "raw", packageName)
    if (resourceId == 0) return
    try {
      val player = MediaPlayer()
      duaPlayer = player
      player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
      player.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      val vol = duaVolume.coerceIn(0f, 1f)
      player.setVolume(vol, vol)
      player.setOnCompletionListener { stopDuaAudio() }
      player.setOnErrorListener { _, _, _ ->
        stopDuaAudio()
        true
      }
      player.setOnPreparedListener {
        if (duaVisible && duaViewStarted) it.start()
      }
      resources.openRawResourceFd(resourceId).use {
        player.setDataSource(it.fileDescriptor, it.startOffset, it.length)
      }
      player.prepareAsync()
    } catch (_: Exception) {
      stopDuaAudio()
    }
  }

  private fun stopDuaAudio() {
    duaPlayer?.let {
      try {
        it.stop()
      } catch (_: Exception) {
      }
      it.release()
    }
    duaPlayer = null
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

    val animatedViews = listOf(
      findViewById<View>(R.id.alarm_eyebrow),
      findViewById<View>(R.id.alarm_prayer_name),
      findViewById<View>(R.id.alarm_quote_card),
    )
    animatedViews.forEachIndexed { index, view ->
      view.alpha = 0f
      view.animate()
        .alpha(1f)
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
    private const val STATE_DUA_AUTOPLAY_ATTEMPTED = "duaAutoplayAttempted"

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
