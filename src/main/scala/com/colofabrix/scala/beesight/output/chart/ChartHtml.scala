package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.model.AirData
import io.circe.Json
import io.circe.syntax.*

/**
 * Assembles the flight view: loads the page template and assets from the explorer resources and fills them with the
 * generated data payloads.
 */
private[beesight] object ChartHtml {

  def build[A](
    state: ChartState[A],
    metrics: Option[Vector[FlightMetric]],
    swoop: Option[SwoopData],
    airData: AirData,
    fileName: String,
  ): String =
    val mapJson      = ChartMap.payloadJson(state, swoop)
    val swoopJson    = ChartSwoopPlots.payloadJson(metrics.getOrElse(Vector.empty), swoop, state)
    val infoData     = ChartInfoPayload.json(state, swoop)
    val optionJson   = ChartOption.option(state, metrics, swoop)
    val defaultsJson = ChartOption.chartDefaultsJson(state, metrics)

    val windSite    = windSiteJson(state)
    val positionsGz = positionsJson(state)
    val swoopInfo   = if swoop.isDefined then swoopTable else swoopEmpty

    val withAssets =
      template
        .replace("__REPORT_CSS__", reportCss)
        .replace("__LEAFLET_CSS__", if mapJson.isEmpty then "" else leafletCss)
        .replace("__FILE_NAME__", fileName)
        .replace("__LOGO__", logo)
        .replace("__SWOOP_DISABLED__", if swoop.isEmpty then " disabled" else "")
        .replace("__POLAR_DISABLED__", if metrics.exists(_.nonEmpty) then "" else " disabled")
        .replace("__MAP_FRAGMENT__", if mapJson.isEmpty then noMapFragment else mapFragment)
        .replace("__SWOOP_PLOTS_FRAGMENT__", if swoopJson.isEmpty then "" else swoopFragment)
        .replace("__SWOOP_INFO_FRAGMENT__", swoopInfo)
        .replace("__SWOOP_STATS_FRAGMENT__", swoopInfo)
        .replace("__REPORT_TABS__", reportTabsJs)
        .replace("__ECHARTS__", echartsLib)
        .replace("__LEAFLET__", if mapJson.isEmpty then "" else leafletLib)
        .replace("__SECTIONS__", sectionsJs)
        .replace("__RANGE_PICKER__", rangePickerJs)
        .replace("__MEASURE__", measureJs)
        .replace("__LABELS__", labelsJs)
        .replace("__UNITS__", unitsJs)
        .replace("__CHART_KIT__", chartKitJs)
        .replace("__CHART_INIT__", chartInitJs)
        .replace("__MAP_INIT__", if mapJson.isEmpty then "" else mapInitJs)
        .replace("__SWOOP_PLOTS__", if swoopJson.isEmpty then "" else swoopPlotsJs)
        .replace("__DATA_TABLE__", dataTableJs)
        .replace("__ALT_STRIP__", airStripJs)
        .replace("__WIND_MATH__", windMathJs)
        .replace("__WIND_FIT__", windFitJs)
        .replace("__WIND_CHIP__", windChipJs)
        .replace("__WIND__", windJs)
        .replace("__POLAR_FIT__", polarFitJs)
        .replace("__POLAR__", polarJs)
        .replace("__SCORING__", scoringJs)
        .replace("__TIMELINE_LOCK__", timelineLockJs)
        .replace("__TOOLTIPS__", tooltipsJs)
        .replace("__INFO__", infoJs)

    withAssets
      .replace("__INFO_DATA__", infoData.noSpaces)
      .replace("__CHART_DEFAULTS__", defaultsJson.noSpaces)
      .replace("__MAP_GZ__", gzipOptional(mapJson))
      .replace("__SWOOP_GZ__", gzipOptional(swoopJson))
      .replace("__AIR_DATA__", airData.asJson.dropNullValues.noSpaces)
      .replace("__WIND_SITE__", windSite.noSpaces)
      .replace("__POSITIONS_GZ__", gzipOptional(positionsGz))
      .replace("__OPTION_GZ__", gzipJson(ChartPayload.roundNumbers(optionJson)))

  private def resource(name: String): String =
    val stream =
      Option(getClass.getResourceAsStream(name))
        .getOrElse(sys.error(s"$name is missing from the classpath"))
    try {
      scala.io.Source
        .fromInputStream(stream, "UTF-8")
        .mkString
    } finally {
      stream.close()
    }

  private lazy val template        = resource("/chart/templates/flight-view.html")
  private lazy val mapFragment     = resource("/chart/templates/map.html")
  private lazy val noMapFragment   = resource("/chart/templates/no-map.html")
  private lazy val swoopFragment   = resource("/chart/templates/swoop-plots.html")
  private lazy val swoopTable      = resource("/chart/templates/swoop-table.html")
  private lazy val swoopEmpty      = resource("/chart/templates/swoop-empty.html")
  private lazy val echartsLib      = resource("/chart/vendor/echarts.min.js")
  private lazy val chartInitJs     = resource("/chart/js/chart-init.js")
  private lazy val leafletLib      = resource("/chart/vendor/leaflet.js")
  private lazy val leafletCss      = resource("/chart/vendor/leaflet.css")
  private lazy val mapInitJs       = resource("/chart/js/map-init.js")
  private lazy val swoopPlotsJs    = resource("/chart/js/swoop-plots.js")
  private lazy val dataTableJs     = resource("/chart/js/data-table.js")
  private lazy val airStripJs      = resource("/chart/js/altitude-strip.js")
  private lazy val windJs          = resource("/chart/js/wind.js")
  private lazy val windChipJs      = resource("/chart/js/wind-chip.js")
  private lazy val windFitJs       = resource("/chart/js/wind-fit.js")
  private lazy val polarJs         = resource("/chart/js/polar.js")
  private lazy val polarFitJs      = resource("/chart/js/polar-fit.js")
  private lazy val windMathJs      = resource("/chart/js/wind-math.js")
  private lazy val scoringJs       = resource("/chart/js/scoring.js")
  private lazy val tooltipsJs      = resource("/chart/js/tooltips.js")
  private lazy val measureJs       = resource("/chart/js/measure.js")
  private lazy val unitsJs         = resource("/chart/js/units.js")
  private lazy val chartKitJs      = resource("/chart/js/chart-kit.js")
  private lazy val labelsJs        = resource("/chart/js/labels.js")
  private lazy val sectionsJs      = resource("/chart/js/sections.js")
  private lazy val rangePickerJs   = resource("/chart/js/range-picker.js")
  private lazy val logo            = resource("/chart/assets/logo.svg")
  private lazy val timelineLockJs  = resource("/chart/js/timeline-lock.js")
  private lazy val reportCss       = resource("/chart/styles/report.css")
  private lazy val reportTabsJs    = resource("/chart/js/report-tabs.js")
  private lazy val infoJs          = resource("/chart/js/info.js")

  private def positionsJson[A](state: ChartState[A]): Option[Json] =
    Option.when(state.times.nonEmpty) {
      Json.obj(
        "lat" -> Json.fromValues(state.lats.map(roundCoordinate)),
        "lon" -> Json.fromValues(state.lons.map(roundCoordinate)),
      )
    }

  private def roundCoordinate(value: Double): Json =
    Json.fromBigDecimal(BigDecimal(value).setScale(6, BigDecimal.RoundingMode.HALF_UP))

  private def encoded(value: String): String = Json.fromString(value).noSpaces

  private def windSiteJson[A](state: ChartState[A]): Json =
    val site =
      ChartState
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

  private def gzipJson(json: Json): String =
    val text       = json.noSpaces
    val compressed = ChartPayload.gzipBase64(text)
    encoded(compressed)

  private def gzipOptional(json: Option[Json]): String =
    json.fold("null")(gzipJson)

}
