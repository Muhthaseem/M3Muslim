package com.m3muslim.prayeralarm

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.appwidget.AppWidgetManager
import android.os.Bundle
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.PI
import kotlin.math.sin

internal object PrayerTimelineChart {
  private const val WIDTH = 480
  private const val LEFT = 12f
  private const val RIGHT = 468f
  private const val PEAK = 13f
  private const val MINT = 0xFF8FE5B8.toInt()
  private const val GOLD = 0xFFF1CD83.toInt()
  private const val MUTED = 0xFFAAC0B5.toInt()
  private const val TRACK = 0xFF688678.toInt()

  private val eventNames = setOf("Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha")
  private val shortLabels = mapOf("Fajr" to "FJR", "Dhuhr" to "DHR", "Asr" to "ASR", "Maghrib" to "MGB", "Isha" to "ISH")

  private data class Event(val name: String, val time: Long)

  fun heightForWidget(options: Bundle, besideClock: Boolean): Int {
    val widgetWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
    val widgetHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
    if (widgetWidth <= 0 || widgetHeight <= 0) return if (besideClock) 245 else 145
    val contentWidth = (widgetWidth - 20).coerceAtLeast(1)
    val chartWidth = if (besideClock) contentWidth * 0.625f - 4 else contentWidth.toFloat()
    val chartHeight = widgetHeight - if (besideClock) 34 else 75
    return (chartHeight * WIDTH / chartWidth.coerceAtLeast(1f)).toInt()
      .coerceIn(if (besideClock) 145 else 105, 480)
  }

  fun render(
    daySchedule: JSONObject?,
    now: Long,
    nextPrayer: Pair<String, Long>?,
    timeZone: TimeZone,
    height: Int,
    withAzanTimes: Boolean = false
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
    val horizon = height - if (withAzanTimes) 83f else 48f
    val labelledEvents = if (withAzanTimes) events.filter { it.name in shortLabels } else events
    if (labelledEvents.isEmpty()) return null

    fun xAt(time: Long): Float =
      LEFT + (RIGHT - LEFT) * ((time - dayStart).toFloat() / (dayEnd - dayStart))

    fun yAt(time: Long): Float {
      if (time !in sunrise..sunset) return horizon
      val daylight = (time - sunrise).toDouble() / (sunset - sunrise)
      return horizon - (horizon - PEAK) * sin(PI * daylight).toFloat()
    }

    val bitmap = Bitmap.createBitmap(WIDTH, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeCap = Paint.Cap.ROUND }
    paint.color = 0xFF424242.toInt()
    paint.strokeWidth = 1.5f
    canvas.drawLine(LEFT, horizon, RIGHT, horizon, paint)

    fun curve(start: Long, end: Long) = Path().apply {
      moveTo(xAt(start), yAt(start))
      for (sample in 1..72) {
        val time = start + (end - start) * sample / 72
        lineTo(xAt(time), yAt(time))
      }
    }

    val daylightPath = curve(sunrise, sunset)
    val fill = Path(daylightPath).apply {
      lineTo(xAt(sunset), horizon)
      lineTo(xAt(sunrise), horizon)
      close()
    }
    paint.color = 0x258FE5B8
    canvas.drawPath(fill, paint)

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
    canvas.drawLine(LEFT, horizon, xAt(elapsedStart), horizon, paint)
    if (elapsedEnd > sunrise) canvas.drawPath(curve(sunrise, elapsedEnd), paint)
    if (current > sunset) canvas.drawLine(xAt(sunset), horizon, xAt(current), horizon, paint)
    paint.style = Paint.Style.FILL

    val currentX = xAt(current)
    val currentY = yAt(current)
    paint.color = 0x667CA993
    paint.strokeWidth = 1.4f
    canvas.drawLine(currentX, 9f, currentX, horizon + 12f, paint)

    val labels = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = if (withAzanTimes) 27f else 21f
      textAlign = Paint.Align.CENTER
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }
    val positions = labelledEvents.map { xAt(it.time).coerceIn(44f, WIDTH - 44f) }.toMutableList()
    val spacing = if (withAzanTimes) 86f else 69f
    val shortTime = if (withAzanTimes) SimpleDateFormat("HH:mm", Locale.getDefault()).apply {
      this.timeZone = timeZone
    } else null
    // Keep the labels legible even when adjacent prayers fall close together.
    for (index in 1 until positions.size) {
      positions[index] = maxOf(positions[index], positions[index - 1] + spacing)
    }
    positions[positions.lastIndex] = minOf(positions.last(), WIDTH - 44f)
    for (index in positions.lastIndex - 1 downTo 0) {
      positions[index] = minOf(positions[index], positions[index + 1] - spacing)
    }
    labelledEvents.forEachIndexed { index, event ->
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
      canvas.drawLine(x, y + 4f, x, horizon + 8f, paint)
      canvas.drawLine(x, horizon + 8f, labelX, horizon + 18f, paint)
      paint.color = 0xFF000000.toInt()
      canvas.drawCircle(x, y, if (isNext) 7f else 5f, paint)
      paint.color = color
      canvas.drawCircle(x, y, if (isNext) 4.5f else 3f, paint)
      labels.color = color
      canvas.drawText(if (withAzanTimes) shortLabels.getValue(event.name) else event.name,
        labelX, horizon + 42f - if (withAzanTimes) 0f else 2f, labels)
      if (shortTime != null) canvas.drawText(shortTime.format(Date(event.time)), labelX, horizon + 73f, labels)
    }

    paint.color = 0x448FE5B8
    canvas.drawCircle(currentX, currentY, 11f, paint)
    paint.color = 0xFF000000.toInt()
    canvas.drawCircle(currentX, currentY, 6.5f, paint)
    paint.color = 0xFFF2FFF7.toInt()
    canvas.drawCircle(currentX, currentY, 4f, paint)
    return bitmap
  }
}
