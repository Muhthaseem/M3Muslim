package com.m3muslim.prayeralarm

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.graphics.Typeface
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone
import kotlin.math.PI
import kotlin.math.sin

internal object PrayerTimelineChart {
  private const val WIDTH = 480
  private const val HEIGHT = 136
  private const val LEFT = 12f
  private const val RIGHT = 468f
  private const val HORIZON = 88f
  private const val PEAK = 13f
  private const val MINT = 0xFF8FE5B8.toInt()
  private const val GOLD = 0xFFF1CD83.toInt()
  private const val MUTED = 0xFFAAC0B5.toInt()
  private const val TRACK = 0xFF688678.toInt()

  private val eventNames = setOf("Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha")

  private data class Event(val name: String, val time: Long)

  fun render(
    daySchedule: JSONObject?,
    now: Long,
    nextPrayer: Pair<String, Long>?,
    timeZone: TimeZone
  ): Bitmap? {
    val prayers = daySchedule?.optJSONArray("prayers") ?: return null
    val calendar = Calendar.getInstance(timeZone).apply {
      timeInMillis = now
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val dayStart = calendar.timeInMillis
    calendar.add(Calendar.DATE, 1)
    val dayEnd = calendar.timeInMillis
    val events = (0 until prayers.length()).mapNotNull { index ->
      val prayer = prayers.optJSONObject(index) ?: return@mapNotNull null
      val name = prayer.optString("key")
      val time = prayer.optLong("triggerAt")
      if (name in eventNames && time in dayStart until dayEnd) Event(name, time) else null
    }.sortedBy(Event::time).distinctBy(Event::name)

    val sunrise = events.firstOrNull { it.name == "Sunrise" }?.time ?: return null
    val sunset = daySchedule.optLong("sunsetAt").takeIf { it in (sunrise + 1) until dayEnd }
      ?: events.firstOrNull { it.name == "Maghrib" && it.time > sunrise }?.time
      ?: return null

    fun xAt(time: Long): Float =
      LEFT + (RIGHT - LEFT) * ((time - dayStart).toFloat() / (dayEnd - dayStart))

    fun yAt(time: Long): Float {
      if (time !in sunrise..sunset) return HORIZON
      val daylight = (time - sunrise).toDouble() / (sunset - sunrise)
      return HORIZON - (HORIZON - PEAK) * sin(PI * daylight).toFloat()
    }

    val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeCap = Paint.Cap.ROUND }
    paint.color = 0xFF364E43.toInt()
    paint.strokeWidth = 1.5f
    canvas.drawLine(LEFT, HORIZON, RIGHT, HORIZON, paint)

    fun curve(start: Long, end: Long) = Path().apply {
      moveTo(xAt(start), yAt(start))
      for (sample in 1..72) {
        val time = start + (end - start) * sample / 72
        lineTo(xAt(time), yAt(time))
      }
    }

    val daylightPath = curve(sunrise, sunset)
    val fill = Path(daylightPath).apply {
      lineTo(xAt(sunset), HORIZON)
      lineTo(xAt(sunrise), HORIZON)
      close()
    }
    paint.shader = LinearGradient(
      0f, PEAK, 0f, HORIZON, 0x448FE5B8, 0x048FE5B8, Shader.TileMode.CLAMP
    )
    canvas.drawPath(fill, paint)
    paint.shader = null

    val current = now.coerceIn(dayStart, dayEnd)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = 2.5f
    paint.color = TRACK
    paint.pathEffect = DashPathEffect(floatArrayOf(5f, 6f), 0f)
    canvas.drawPath(curve(dayStart, sunrise), paint)
    canvas.drawPath(daylightPath, paint)
    canvas.drawPath(curve(sunset, dayEnd), paint)
    paint.pathEffect = null

    val elapsedStart = minOf(current, sunrise)
    val elapsedEnd = minOf(current, sunset)
    paint.strokeWidth = 3.5f
    paint.color = MINT
    canvas.drawLine(LEFT, HORIZON, xAt(elapsedStart), HORIZON, paint)
    if (elapsedEnd > sunrise) canvas.drawPath(curve(sunrise, elapsedEnd), paint)
    if (current > sunset) canvas.drawLine(xAt(sunset), HORIZON, xAt(current), HORIZON, paint)
    paint.style = Paint.Style.FILL

    val currentX = xAt(current)
    val currentY = yAt(current)
    paint.color = 0x667CA993
    paint.strokeWidth = 1.4f
    canvas.drawLine(currentX, 9f, currentX, 100f, paint)

    val labels = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = 18f
      textAlign = Paint.Align.CENTER
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }
    val positions = events.map { xAt(it.time).coerceIn(44f, WIDTH - 44f) }.toMutableList()
    // Keep the labels legible even when adjacent prayers fall close together.
    for (index in 1 until positions.size) {
      positions[index] = maxOf(positions[index], positions[index - 1] + 69f)
    }
    positions[positions.lastIndex] = minOf(positions.last(), WIDTH - 44f)
    for (index in positions.lastIndex - 1 downTo 0) {
      positions[index] = minOf(positions[index], positions[index + 1] - 69f)
    }
    events.forEachIndexed { index, event ->
      val x = xAt(event.time)
      val y = yAt(event.time)
      val labelX = positions[index]
      val isNext = nextPrayer?.second == event.time && nextPrayer.first == event.name
      val color = when {
        event.name == "Sunrise" -> GOLD
        isNext -> MINT
        else -> MUTED
      }
      paint.color = if (isNext) MINT else 0xFF587366.toInt()
      canvas.drawLine(x, y + 4f, x, 96f, paint)
      canvas.drawLine(x, 96f, labelX, 106f, paint)
      paint.color = 0xFF14231C.toInt()
      canvas.drawCircle(x, y, if (isNext) 7f else 5f, paint)
      paint.color = color
      canvas.drawCircle(x, y, if (isNext) 4.5f else 3f, paint)
      labels.color = color
      canvas.drawText(event.name, labelX, 128f, labels)
    }

    paint.color = 0x448FE5B8
    canvas.drawCircle(currentX, currentY, 11f, paint)
    paint.color = 0xFF14231C.toInt()
    canvas.drawCircle(currentX, currentY, 6.5f, paint)
    paint.color = 0xFFF2FFF7.toInt()
    canvas.drawCircle(currentX, currentY, 4f, paint)
    return bitmap
  }
}
