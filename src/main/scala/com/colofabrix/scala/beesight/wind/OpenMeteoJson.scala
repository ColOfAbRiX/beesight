package com.colofabrix.scala.beesight.wind

import com.colofabrix.scala.beesight.model.{ WindLevel, WindProfile }
import io.circe.Json
import scala.util.Try
import java.time.Instant

/**
 * Parses an Open-Meteo archive response into a wind profile.
 *
 * Extracted from OpenMeteoWind so the JSON handling lives in its own object.
 */
object OpenMeteoJson {

  def parse(body: String, instant: Instant, pressureLevels: List[Int]): Option[WindProfile] =
    for
      json    <- io.circe.parser.parse(body).toOption
      hours   <- hourStrings(json)
      index   <- closestHour(hours, instant)
      levels   = levelsAt(json, index, pressureLevels)
      profile <- Option.when(levels.nonEmpty)(WindProfile(levels))
    yield profile

  private def hourStrings(json: Json): Option[List[String]] =
    json
      .hcursor
      .downField("hourly")
      .downField("time")
      .as[List[String]]
      .toOption

  private def levelsAt(json: Json, index: Int, pressureLevels: List[Int]): List[WindLevel] =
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
  def standardAltitude(pressure: Int): Double =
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
