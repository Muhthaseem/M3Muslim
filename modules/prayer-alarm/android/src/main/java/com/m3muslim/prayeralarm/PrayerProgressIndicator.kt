package com.m3muslim.prayeralarm

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF

internal object PrayerProgressIndicator {
  private const val WIDTH = 600
  private const val HEIGHT = 48
  private const val LEFT = 10f
  private const val RIGHT = 590f
  private const val CENTER_Y = 24f

  fun render(progress: Float): Bitmap {
    val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val radius = 4f
    val track = RectF(LEFT, CENTER_Y - radius, RIGHT, CENTER_Y + radius)
    val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = 0xFF34413B.toInt()
    }
    val completedPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = 0xFF42C58A.toInt()
    }
    canvas.drawRoundRect(track, radius, radius, trackPaint)
    val markerX = LEFT + (RIGHT - LEFT) * progress.coerceIn(0f, 1f)
    canvas.drawRoundRect(
      RectF(LEFT, CENTER_Y - radius, markerX, CENTER_Y + radius),
      radius,
      radius,
      completedPaint
    )
    val markerPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    markerPaint.color = 0x6642C58A
    canvas.drawCircle(markerX, CENTER_Y, 15f, markerPaint)
    markerPaint.color = 0xFF42C58A.toInt()
    canvas.drawCircle(markerX, CENTER_Y, 10f, markerPaint)
    markerPaint.color = 0xFFFFFFFF.toInt()
    canvas.drawCircle(markerX, CENTER_Y, 5f, markerPaint)
    return bitmap
  }
}
