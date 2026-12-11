package com.m3muslim.prayeralarm

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.Future

class PrayerWeatherJobService : JobService() {
  private val main = Handler(Looper.getMainLooper())
  private var active: JobParameters? = null
  private var work: Future<*>? = null

  override fun onStartJob(params: JobParameters): Boolean {
    val location = point(PrayerTimesWidgetProvider.readData(this)) ?: return false
    if (!PrayerWeatherWidgetProvider.hasWidgets(this)) return false
    active = params
    preferences(this).edit().putString("attemptLocation", location.key)
      .putLong("attemptAt", System.currentTimeMillis()).apply()
    work = io.submit {
      val weather = runCatching { fetch(location) }.getOrNull()
      main.post {
        if (active !== params) return@post
        if (weather != null && point(PrayerTimesWidgetProvider.readData(this)) == location) {
          preferences(this).edit().putString("weather", weather.toString()).apply()
        }
        active = null
        jobFinished(params, false)
        PrayerWeatherWidgetProvider.updateAll(this)
      }
    }
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    if (active === params) {
      active = null
      work?.cancel(true)
    }
    return false
  }

  companion object {
    private const val JOB_ID = 9384
    private const val REFRESH_MILLIS = 30 * 60 * 1000L
    private const val RETRY_MILLIS = 10 * 60 * 1000L
    private val io = Executors.newSingleThreadExecutor()

    internal data class Point(val latitude: Double, val longitude: Double) {
      val key get() = "$latitude,$longitude"
    }

    internal fun point(data: JSONObject?): Point? {
      val location = data?.optJSONObject("weatherLocation") ?: return null
      val latitude = location.optDouble("latitude")
      val longitude = location.optDouble("longitude")
      return if (latitude in -90.0..90.0 && longitude in -180.0..180.0) Point(latitude, longitude) else null
    }

    private fun preferences(context: Context) =
      context.getSharedPreferences("m3muslim_widget_weather", Context.MODE_PRIVATE)

    internal fun cached(context: Context, point: Point?): JSONObject? {
      val weather = runCatching { JSONObject(preferences(context).getString("weather", "{}") ?: "{}") }.getOrNull()
      return weather?.takeIf { point != null && it.optString("location") == point.key }
    }

    internal fun scheduleIfNeeded(context: Context, point: Point, cache: JSONObject?, now: Long) {
      val age = now - (cache?.optLong("updatedAt") ?: 0L)
      if (age in 0 until REFRESH_MILLIS) return
      val state = preferences(context)
      if (state.getString("attemptLocation", null) == point.key &&
        now - state.getLong("attemptAt", 0L) in 0 until RETRY_MILLIS) return
      val scheduler = context.getSystemService(JobScheduler::class.java) ?: return
      if (scheduler.getPendingJob(JOB_ID) != null) return
      scheduler.schedule(JobInfo.Builder(JOB_ID, ComponentName(context, PrayerWeatherJobService::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .build())
    }

    internal fun cancel(context: Context) {
      context.getSystemService(JobScheduler::class.java)?.cancel(JOB_ID)
    }

    private fun fetch(point: Point): JSONObject {
      val endpoint = "https://api.open-meteo.com/v1/forecast?latitude=${point.latitude}&longitude=${point.longitude}" +
        "&current=temperature_2m,weather_code,is_day&temperature_unit=celsius"
      val connection = URL(endpoint).openConnection() as HttpURLConnection
      connection.connectTimeout = 5000
      connection.readTimeout = 5000
      try {
        val current = connection.inputStream.bufferedReader().use { JSONObject(it.readText()) }.getJSONObject("current")
        val temperature = current.getDouble("temperature_2m")
        val code = current.getInt("weather_code")
        val isDay = current.getInt("is_day")
        require(temperature.isFinite() && isDay in 0..1)
        return JSONObject()
          .put("location", point.key)
          .put("updatedAt", System.currentTimeMillis())
          .put("temperature", temperature)
          .put("code", code)
          .put("isDay", isDay == 1)
      } finally {
        connection.disconnect()
      }
    }
  }
}
