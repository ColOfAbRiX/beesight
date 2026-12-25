package com.colofabrix.scala.beesight.wind

import cats.effect.IO
import com.colofabrix.scala.beesight.model.{ WindLevel, WindProfile }
import io.circe.Json
import java.net.URI
import java.net.http.{ HttpClient, HttpRequest, HttpResponse }
import java.time.{ Duration, Instant, ZoneOffset }
import java.time.format.DateTimeFormatter
import scala.util.Try

/**
 * Winds aloft from the Open-Meteo historical forecast archive.
 *
 * The archive publishes pressure-level winds (speed, direction the wind blows from, and the geopotential height of each
 * level) for any hour from 2022 onwards, keyed by latitude, longitude and date. Every failure is treated as "no wind
 * data": the caller simply gets None, nothing is written and nothing is reported in the console.
 */
object OpenMeteoWind {

  /**
   * Pressure levels requested from the archive, from the surface up to about 5.8 km.
   */
  val pressureLevels: List[Int] =
    List(1000, 975, 950, 925, 900, 850, 800, 700, 600, 500)

  /**
   * Model archives to try in order: the resolved best match first, then the GFS archive, which also covers the years
   * and regions where the default blend has no pressure-level data.
   */
  val models: List[String] =
    List("best_match", "gfs_seamless")

  private val dateFormat =
    DateTimeFormatter.ofPattern("uuuu-MM-dd")
      .withZone(ZoneOffset.UTC)

  /**
   * Fetches the wind profile at the given position and instant, trying each archive in turn.
   */
  def fetch(latitude: Double, longitude: Double, instant: Instant): IO[Option[WindProfile]] =
    IO.blocking {
      Try {
        val client =
          HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(2))
            .build()

        models
          .view
          .flatMap(model => fetchWith(client, latitude, longitude, instant, model).toList)
          .headOption
      }
        .toOption
        .flatten
    }

  /**
   * Builds the archive URL for one journey: the whole UTC day of the jump, every requested pressure level.
   */
  def url(latitude: Double, longitude: Double, instant: Instant, model: String): String =
    val date = dateFormat.format(instant)

    val speed =
      pressureLevels
        .map(level => s"wind_speed_${level}hPa")
        .mkString(",")

    val from =
      pressureLevels
        .map(level => s"wind_direction_${level}hPa")
        .mkString(",")

    val heights =
      pressureLevels
        .map(level => s"geopotential_height_${level}hPa")
        .mkString(",")

    val lat = f"$latitude%.4f"
    val lon = f"$longitude%.4f"

    s"https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon" +
    s"&start_date=$date&end_date=$date&hourly=$speed,$from,$heights" +
    s"&wind_speed_unit=ms&timezone=GMT&models=$model"

  /**
   * Turns an archive response into a profile for the hour closest to the jump, ordered from the lowest level up.
   */
  def parse(body: String, instant: Instant): Option[WindProfile] =
    for
      json    <- io.circe.parser.parse(body).toOption
      hours   <- hourStrings(json)
      index   <- closestHour(hours, instant)
      levels   = levelsAt(json, index)
      profile <- Option.when(levels.nonEmpty)(WindProfile(levels))
    yield profile

  private def fetchWith(
    client: HttpClient,
    latitude: Double,
    longitude: Double,
    instant: Instant,
    model: String,
  ): Option[WindProfile] =
    Try {
      val request =
        HttpRequest.newBuilder(URI.create(url(latitude, longitude, instant, model)))
          .timeout(Duration.ofSeconds(4))
          .GET()
          .build()

      val response: HttpResponse[String] = client.send(request, HttpResponse.BodyHandlers.ofString())

      if response.statusCode() != 200 then
        None
      else
        parse(response.body(), instant)
    }.toOption.flatten

  private def hourStrings(json: Json): Option[List[String]] =
    json
      .hcursor
      .downField("hourly")
      .downField("time")
      .as[List[String]]
      .toOption

  private def levelsAt(json: Json, index: Int): List[WindLevel] =
    val levels =
      pressureLevels.flatMap { level =>
        levelAt(json, level, index)
      }
    levels.sortBy(_.altitude)

  private def levelAt(json: Json, level: Int, index: Int): Option[WindLevel] =
    for
      speed   <- number(json, s"wind_speed_${level}hPa", index)
      from    <- number(json, s"wind_direction_${level}hPa", index)
      altitude = altitudeAt(json, level, index)
    yield
      WindLevel(altitude, speed, from)

  private def altitudeAt(json: Json, level: Int, index: Int): Double =
    val stored = number(json, s"geopotential_height_${level}hPa", index)
    stored.getOrElse(standardAltitude(level))

  private def closestHour(hours: List[String], instant: Instant): Option[Int] =
    if hours.isEmpty then
      None
    else
      hours
        .zipWithIndex
        .minByOption { case (hour, _) =>
          Try(Instant.parse(hour + ":00Z").toEpochMilli)
            .toOption
            .map { millis =>
              math.abs(millis - instant.toEpochMilli)
            }
            .getOrElse(Long.MaxValue)
        }
        .map(_._2)

  private def number(json: Json, key: String, index: Int): Option[Double] =
    val values =
      json
        .hcursor
        .downField("hourly")
        .downField(key)
        .as[List[Option[Double]]]
        .toOption

    val maybeValue = values.flatMap(entries => entries.lift(index))
    maybeValue.flatten

  /**
   * Approximate altitude of a pressure level in metres, used when the archive omits the geopotential height.
   */
  private[wind] def standardAltitude(pressure: Int): Double =
    pressure match {
      case 1000 => 110.0
      case 975  => 320.0
      case 950  => 500.0
      case 925  => 780.0
      case 900  => 990.0
      case 850  => 1500.0
      case 800  => 1950.0
      case 700  => 3010.0
      case 600  => 4360.0
      case 500  => 5570.0
      case _    => 0.0
    }

}
