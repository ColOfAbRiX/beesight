package com.colofabrix.scala.beesight.output.explorer

import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.model.AirData
import io.circe.syntax.*

/**
 * Assembles the flight view: loads the page template and assets from the explorer resources and fills them with the
 * generated data payloads.
 */
private[beesight] object HtmlBuilder {

  // Internal constants — classpath resources loaded once
  private lazy val template        = resource("/chart/templates/flight-view.html")
  private lazy val mapFragment     = resource("/chart/templates/map.html")
  private lazy val noMapFragment   = resource("/chart/templates/no-map.html")
  private lazy val swoopFragment   = resource("/chart/templates/swoop-plots.html")
  private lazy val swoopTable      = resource("/chart/templates/swoop-table.html")
  private lazy val swoopEmpty      = resource("/chart/templates/swoop-empty.html")
  private lazy val echartsLib      = resource("/chart/vendor/echarts.min.js")
  private lazy val chartInitJs     = resource("/chart/js/timeline/chart-init.js")
  private lazy val leafletLib      = resource("/chart/vendor/leaflet.js")
  private lazy val leafletCss      = resource("/chart/vendor/leaflet.css")
  private lazy val mapInitJs       = resource("/chart/js/map/map-init.js")
  private lazy val swoopPlotsJs    = resource("/chart/js/swoop/swoop-plots.js")
  private lazy val dataTableJs     = resource("/chart/js/data/data-table.js")
  private lazy val airStripJs      = resource("/chart/js/wind/altitude-strip.js")
  private lazy val windJs          = resource("/chart/js/wind/wind.js")
  private lazy val windChipJs      = resource("/chart/js/wind/wind-chip.js")
  private lazy val windFitJs       = resource("/chart/js/wind/wind-fit.js")
  private lazy val polarJs         = resource("/chart/js/polar/polar.js")
  private lazy val polarFitJs      = resource("/chart/js/polar/polar-fit.js")
  private lazy val windMathJs      = resource("/chart/js/wind/wind-math.js")
  private lazy val scoringJs       = resource("/chart/js/scoring/scoring.js")
  private lazy val tooltipsJs      = resource("/chart/js/timeline/tooltips.js")
  private lazy val measureJs       = resource("/chart/js/timeline/measure.js")
  private lazy val unitsJs         = resource("/chart/js/core/units.js")
  private lazy val chartKitJs      = resource("/chart/js/core/chart-kit.js")
  private lazy val labelsJs        = resource("/chart/js/core/labels.js")
  private lazy val sectionsJs      = resource("/chart/js/layout/sections.js")
  private lazy val rangePickerJs   = resource("/chart/js/wind/range-picker.js")
  private lazy val logo            = resource("/chart/assets/logo.svg")
  private lazy val timelineLockJs  = resource("/chart/js/layout/timeline-lock.js")
  private lazy val reportCss = List(
    resource("/chart/styles/core/base.css"),
    resource("/chart/styles/core/layout.css"),
    resource("/chart/styles/core/pills.css"),
    resource("/chart/styles/core/card.css"),
    resource("/chart/styles/timeline/timeline.css"),
    resource("/chart/styles/swoop/swoop.css"),
    resource("/chart/styles/wind/wind.css"),
    resource("/chart/styles/wind/range-picker.css"),
    resource("/chart/styles/stats/settings.css"),
    resource("/chart/styles/stats/stats.css"),
    resource("/chart/styles/data/data.css"),
    resource("/chart/styles/timeline/chart.css"),
    resource("/chart/styles/polar/polar.css"),
    resource("/chart/styles/scoring/scoring.css"),
    resource("/chart/styles/map/map.css"),
  ).mkString("\n")
  private lazy val reportTabsJs    = resource("/chart/js/core/report-tabs.js")
  private lazy val infoJs          = resource("/chart/js/data/info.js")

  def build[A](
    state: ReportState[A],
    metrics: Option[Vector[FlightMetric]],
    swoop: Option[SwoopData],
    airData: AirData,
    fileName: String,
  ): String =
    val mapJson      = MapPayload.payloadJson(state, swoop)
    val swoopJson    = SwoopPlots.payloadJson(metrics.getOrElse(Vector.empty), swoop, state)
    val infoData     = InfoPayload.json(state, swoop)
    val optionJson   = PlotOptions.option(state, metrics, swoop)
    val defaultsJson = PlotOptions.chartDefaultsJson(state, metrics)

    val windSite    = PageJson.windSiteJson(state)
    val positionsGz = PageJson.positionsJson(state)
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
        .replace("__MAP_FRAGMENT__", if mapJson.isEmpty then noMapFragment else mapFragment)
        .replace("__SWOOP_PLOTS_FRAGMENT__", if swoopJson.isEmpty then swoopEmpty else swoopFragment)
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
      .replace("__MAP_GZ__", PageJson.gzipOptional(mapJson))
      .replace("__SWOOP_GZ__", PageJson.gzipOptional(swoopJson))
      .replace("__AIR_DATA__", airData.asJson.dropNullValues.noSpaces)
      .replace("__WIND_SITE__", windSite.noSpaces)
      .replace("__POSITIONS_GZ__", PageJson.gzipOptional(positionsGz))
      .replace("__OPTION_GZ__", PageJson.gzipJson(OptionEncoder.roundNumbers(optionJson)))

  private def resource(name: String): String =
    // Resource loading happens inside IOConfig.blocking at the call site
    // (HtmlBuilder.scala:49), so blocking I/O is already in the right context.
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

}
