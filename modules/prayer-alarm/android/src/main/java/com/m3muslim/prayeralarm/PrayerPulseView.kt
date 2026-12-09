package com.m3muslim.prayeralarm

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.util.AttributeSet
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.min

class PrayerPulseView @JvmOverloads constructor(
  context: Context,
  attrs: AttributeSet? = null,
  defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

  private var phase = 0f
  private var animator: ValueAnimator? = null

  private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    startAnimation()
  }

  override fun onDetachedFromWindow() {
    stopAnimation()
    super.onDetachedFromWindow()
  }

  override fun onVisibilityChanged(changedView: View, visibility: Int) {
    super.onVisibilityChanged(changedView, visibility)
    if (visibility == VISIBLE && isAttachedToWindow) {
      startAnimation()
    } else {
      stopAnimation()
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    val radius = (min(w, h) * 0.48f).coerceAtLeast(1f)
    glowPaint.shader = RadialGradient(
      w / 2f,
      h / 2f,
      radius,
      intArrayOf(0x3D42C58A, 0x1A235341, 0x0013261C),
      floatArrayOf(0f, 0.55f, 1f),
      Shader.TileMode.CLAMP
    )
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val cx = width / 2f
    val cy = height / 2f
    val maxRadius = min(width, height) * 0.47f
    val minRadius = maxRadius * 0.34f
    if (maxRadius <= 0f) return

    canvas.drawCircle(cx, cy, maxRadius, glowPaint)

    val ringCount = 3
    for (index in 0 until ringCount) {
      val progress = (phase + index.toFloat() / ringCount) % 1f
      val radius = minRadius + (maxRadius - minRadius) * progress
      val alpha = ((1f - progress) * (1f - progress) * 145f).toInt().coerceIn(0, 255)
      val isGoldRing = index == 1
      ringPaint.color = if (isGoldRing) {
        (alpha shl 24) or 0xE8AE42
      } else {
        (alpha shl 24) or 0x42C58A
      }
      ringPaint.strokeWidth = resources.displayMetrics.density * (2.2f - 1.2f * progress)
      canvas.drawCircle(cx, cy, radius, ringPaint)
    }
  }

  private fun startAnimation() {
    if (animator?.isRunning == true) return
    animator = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 4200L
      repeatCount = ValueAnimator.INFINITE
      interpolator = LinearInterpolator()
      addUpdateListener {
        phase = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  private fun stopAnimation() {
    animator?.cancel()
    animator = null
  }
}
