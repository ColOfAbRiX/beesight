package com.colofabrix.scala.beesight.output.explorer

import io.circe.Json

/**
 * Chart-level JSON utilities: position encoding, coordinate rounding, string encoding,
 * wind site info, and gzip+base64 wrapping. Used by ChartHtml when assembling the page.
 */
object PageJson {

  def positionsJson[A](state: ReportState[A]): Option[Json] =
    Option.when(state.times.nonEmpty) {
      Json.obj(
        "lat" -> Json.fromValues(state.lats.map(roundCoordinate)),
        "lon" -> Json.fromValues(state.lons.map(roundCoordinate)),
      )
    }

  def roundCoordinate(value: Double): Json =
    Json.fromBigDecimal(BigDecimal(value).setScale(6, BigDecimal.RoundingMode.HALF_UP))

  def encoded(value: String): String = Json.fromString(value).noSpaces

  def windSiteJson[A](state: ReportState[A]): Json =
    val site =
      ReportState
        .track(state)
        .find { (lat, lon) =>
          lat != 0.0 && lon != 0.0
        }

    site.fold(Json.Null) { (lat, lon) =>
      val at =
        state
          .times
          .headOption
          .map(_.toString)
          .getOrElse("")

      Json.obj(
        "latitude"  -> Json.fromDoubleOrNull(lat),
        "longitude" -> Json.fromDoubleOrNull(lon),
        "time"      -> Json.fromString(at),
      )
    }

  def gzipJson(json: Json): String =
    val text       = json.noSpaces
    val compressed = OptionEncoder.gzipBase64(text)
    encoded(compressed)

  def gzipOptional(json: Option[Json]): String =
    json.fold("null")(gzipJson)

}
