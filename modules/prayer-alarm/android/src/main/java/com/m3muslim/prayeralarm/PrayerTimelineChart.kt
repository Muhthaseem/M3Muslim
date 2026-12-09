package com.m3muslim.prayeralarm

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.graphics.Typeface
import org.json.JSONObject
import java.util.Locale
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

internal object PrayerTimelineChart {
  private const val WIDTH = 480
  private const val HEIGHT = 210
  private const val LEFT = 16f
  private const val RIGHT = 464f
  private const val BASELINE = 145f
  private const val ARC_HEIGHT = 105f
  private const val GREEN = 0xFF42C58A.toInt()
  private const val MUTED = 0xFF737C77.toInt()
  private const val SUNRISE = 0xFFE9B85C.toInt()

  private data class Event(
    val key: String,
    val label: String?,
    val timestamp: Long,
  )

  fun render(daySchedule: JSONObject?, now: Long, nextPrayer: Pair<String, Long>?): Bitmap {
    val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val prayers = daySchedule?.optJSONArray("prayers") ?: return bitmap
    val events = (0 until prayers.length()).mapNotNull { index ->
      val prayer = prayers.optJSONObject(index) ?: return@mapNotNull null
      val key = prayer.optString("key").lowercase(Locale.ROOT)
      val label = when (key) {
        "fajr" -> "FJR"
        "dhuhr" -> "DHR"
        "asr" -> "ASR"
        "maghrib" -> "MGB"
        "isha" -> "ISH"
        else -> null
      }
      if (key !in setOf("fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha")) {
        return@mapNotNull null
      }
      Event(key, label, prayer.optLong("triggerAt"))
    }.sortedBy(Event::timestamp)
    val fajr = events.firstOrNull { it.key == "fajr" } ?: return bitmap
    val sunrise = events.firstOrNull { it.key == "sunrise" } ?: return bitmap
    val dhuhr = events.firstOrNull { it.key == "dhuhr" } ?: return bitmap
    val maghrib = events.firstOrNull { it.key == "maghrib" } ?: return bitmap
    val isha = events.firstOrNull { it.key == "isha" } ?: return bitmap
    val sunset = daySchedule.optLong("sunsetAt")
      .takeIf { it > dhuhr.timestamp && it < isha.timestamp }
      ?: maghrib.timestamp
    if (sunset <= dhuhr.timestamp || isha.timestamp <= fajr.timestamp) return bitmap

    fun xAt(timestamp: Long): Float =
      LEFT + ((timestamp - fajr.timestamp).toFloat() / (isha.timestamp - fajr.timestamp)) *
        (RIGHT - LEFT)

    fun yAt(timestamp: Long): Float {
      val time = timestamp.coerceIn(fajr.timestamp, isha.timestamp)
      return when {
        time <= sunrise.timestamp -> {
          val progress = (time - fajr.timestamp).toFloat() /
            (sunrise.timestamp - fajr.timestamp).coerceAtLeast(1L)
          BASELINE + 8f - 8f * progress.coerceIn(0f, 1f)
        }
        time <= dhuhr.timestamp -> {
          val progress = (time - sunrise.timestamp).toFloat() /
            (dhuhr.timestamp - sunrise.timestamp).coerceAtLeast(1L)
          BASELINE - ARC_HEIGHT * sin(progress.coerceIn(0f, 1f) * PI.toFloat() / 2f)
        }
        time <= sunset -> {
          val progress = (time - dhuhr.timestamp).toFloat() /
            (sunset - dhuhr.timestamp).coerceAtLeast(1L)
          BASELINE - ARC_HEIGHT * cos(progress.coerceIn(0f, 1f) * PI.toFloat() / 2f)
        }
        else -> {
          val progress = (time - sunset).toFloat() /
            (isha.timestamp - sunset).coerceAtLeast(1L)
          BASELINE + 8f * progress.coerceIn(0f, 1f)
        }
      }
    }

    val baselinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = 0xFF34413B.toInt()
      strokeWidth = 1.5f
    }
    canvas.drawLine(LEFT, BASELINE, RIGHT, BASELINE, baselinePaint)

    val currentTime = now.coerceIn(fajr.timestamp, isha.timestamp)
    val solidPath = createCurve(fajr.timestamp, currentTime, ::xAt, ::yAt)
    val fillPath = Path(solidPath).apply {
      lineTo(xAt(currentTime), BASELINE)
      lineTo(xAt(fajr.timestamp), BASELINE)
      close()
    }
    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      shader = LinearGradient(
        0f,
        BASELINE - ARC_HEIGHT,
        0f,
        BASELINE,
        0x5542C58A,
        0x0042C58A,
        Shader.TileMode.CLAMP
      )
    }
    canvas.drawPath(fillPath, fillPaint)
    drawPath(canvas, solidPath, GREEN, dashed = false)
    if (currentTime < isha.timestamp) {
      drawPath(
        canvas,
        createCurve(currentTime, isha.timestamp, ::xAt, ::yAt),
        MUTED,
        dashed = true
      )
    }

    val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = 0xFF8F9993.toInt()
      textSize = 18f
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      textAlign = Paint.Align.CENTER
    }
    val markerPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    events.forEach { event ->
      val x = xAt(event.timestamp)
      val y = yAt(event.timestamp)
      val isSunrise = event.key == "sunrise"
      val isNextPrayer = nextPrayer != null &&
        event.timestamp == nextPrayer.second &&
        event.key.equals(nextPrayer.first, ignoreCase = true)
      markerPaint.color = when {
        isSunrise -> SUNRISE
        isNextPrayer -> 0xFFD8E1DB.toInt()
        else -> MUTED
      }
      canvas.drawCircle(x, y, if (isSunrise) 3.5f else 3f, markerPaint)

      event.label?.let { label ->
        labelPaint.color = if (isNextPrayer) 0xFFE8ECE9.toInt() else 0xFF8F9993.toInt()
        canvas.drawText(label, x.coerceIn(LEFT + 17f, RIGHT - 17f), 190f, labelPaint)
      }
      if (isSunrise) {
        labelPaint.color = SUNRISE
        canvas.drawText("SHK", x.coerceIn(LEFT + 17f, RIGHT - 17f), BASELINE - 13f, labelPaint)
      }
    }

    val currentX = xAt(currentTime)
    val currentY = yAt(currentTime)
    markerPaint.color = 0x5542C58A
    canvas.drawCircle(currentX, currentY, 17f, markerPaint)
    markerPaint.color = GREEN
    canvas.drawCircle(currentX, currentY, 7f, markerPaint)
    return bitmap
  }

  private fun createCurve(
    start: Long,
    end: Long,
    xAt: (Long) -> Float,
    yAt: (Long) -> Float,
  ): Path {
    val path = Path()
    path.moveTo(xAt(start), yAt(start))
    if (end <= start) return path
    val samples = 100
    for (index in 1..samples) {
      val timestamp = start + ((end - start) * index / samples)
      path.lineTo(xAt(timestamp), yAt(timestamp))
    }
    path.lineTo(xAt(end), yAt(end))
    return path
  }

  private fun drawPath(canvas: Canvas, path: Path, color: Int, dashed: Boolean) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      this.color = color
      style = Paint.Style.STROKE
      strokeWidth = 4.5f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
      if (dashed) pathEffect = android.graphics.DashPathEffect(floatArrayOf(6f, 8f), 0f)
    }
    canvas.drawPath(path, paint)
  }
}
