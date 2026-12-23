package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.model.AirData
import io.circe.Json
import io.circe.syntax.*
import java.time.format.DateTimeFormatter
import java.time.{Duration, ZoneId}
import java.util.Locale

/**
 * Renders the chart HTML: one figure with all the available traces, a legend to toggle them, and the detected points
 * marked on the plot.
 */
private[beesight] object ChartHtml {

  private def resource(name: String): String =
    val stream =
      Option(getClass.getResourceAsStream(name))
        .getOrElse(sys.error(s"$name is missing from the classpath"))
    try {
      scala.io.Source.fromInputStream(stream, "UTF-8").mkString
    } finally {
      stream.close()
    }

  private lazy val echartsLib   = resource("/chart/echarts.min.js")
  private lazy val chartInitJs  = resource("/chart/chart-init.js")
  private lazy val leafletLib   = resource("/chart/leaflet.js")
  private lazy val leafletCss   = resource("/chart/leaflet.css")
  private lazy val mapInitJs    = resource("/chart/map-init.js")
  private lazy val swoopPlotsJs = resource("/chart/swoop-plots.js")
  private lazy val dataTableJs  = resource("/chart/data-table.js")
  private lazy val airStripJs   = resource("/chart/altitude-strip.js")
  private lazy val windJs       = resource("/chart/wind.js")
  private lazy val polarJs      = resource("/chart/polar.js")
  private lazy val scoringJs    = resource("/chart/scoring.js")
  private lazy val tooltipsJs   = resource("/chart/tooltips.js")
  private lazy val measureJs    = resource("/chart/measure.js")
  private lazy val unitsJs      = resource("/chart/units.js")
  private lazy val sectionsJs   = resource("/chart/sections.js")
  private lazy val rangePickerJs = resource("/chart/range-picker.js")
  private lazy val logo          = resource("/chart/logo.svg")
  private lazy val timelineLockJs = resource("/chart/timeline-lock.js")

  private val summaryClock = DateTimeFormatter.ofPattern("d MMM yyyy HH:mm", Locale.UK).withZone(ZoneId.systemDefault())
  private val statsClock = DateTimeFormatter.ofPattern("d MMM yyyy HH:mm:ss", Locale.UK).withZone(ZoneId.systemDefault())

  /** The one line under the title: when the jump started, how long it lasted, the exit altitude and the canopy ride. */
  private def summaryLine(state: ChartState[?]): String =
    val stages = state.stages
    val start = stages.takeoff.map(_.time).orElse(state.times.headOption)
    val end = stages.landing.map(_.time).orElse(state.times.lastOption)
    val parts = List(
      start.map(summaryClock.format),
      for from <- start; to <- end yield durationText(Duration.between(from, to)),
      stages.freefall.map(point => "exit " + altitudeSpan(point.altitude)),
      for exit <- stages.freefall; canopy <- stages.canopy yield "freefall " + durationText(Duration.between(exit.time, canopy.time)),
      for canopy <- stages.canopy; landing <- stages.landing yield "canopy " + durationText(Duration.between(canopy.time, landing.time)),
    ).flatten
    parts.mkString(" · ")

  private def altitudeSpan(metres: Double): String =
    val shown = "%,.0f".formatLocal(Locale.UK, metres)
    s"""<span data-m="${metres}" data-m-round="1">$shown</span> <span class="unit-height-label">m</span>"""

  private def durationText(duration: Duration): String =
    val total = math.max(0L, duration.getSeconds)
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val seconds = total % 60
    if hours > 0 then s"$hours h ${"%02d".format(minutes)} min" else if minutes > 0 then s"$minutes min ${"%02d".format(seconds)} s" else s"$seconds s"

  private def statsDuration(duration: Duration): String =
    val total = math.max(0L, duration.getSeconds)
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val seconds = total % 60
    if hours > 0 then s"${hours}h ${"%02d".format(minutes)}min ${"%02d".format(seconds)}sec"
    else s"${minutes}min ${"%02d".format(seconds)}sec"

  private def vitalStats(state: ChartState[?]): String =
    val stages = state.stages
    val recording =
      for from <- state.times.headOption; to <- state.times.lastOption yield statsDuration(Duration.between(from, to))
    val rows =
      List(
        "Exit date and time" -> stages.freefall.map(point => statsClock.format(point.time)),
        "Recording duration" -> recording,
        "Exit altitude"      -> stages.freefall.map(point => altitudeSpan(point.altitude)),
        "Deployment height (AGL)" -> (for canopy <- stages.canopy; landing <- stages.landing yield altitudeSpan(canopy.altitude - landing.altitude)),
        "Time in freefall"   -> (for exit <- stages.freefall; canopy <- stages.canopy yield statsDuration(Duration.between(exit.time, canopy.time))),
        "Time under canopy"  -> (for canopy <- stages.canopy; landing <- stages.landing yield statsDuration(Duration.between(canopy.time, landing.time))),
      )
    val body =
      rows
        .map {
          case (label, Some(value)) => s"""        <tr><td>$label</td><td>$value</td></tr>"""
          case (label, None)        => s"""        <tr><td>$label</td><td class="muted">Not detected</td></tr>"""
        }
        .mkString("\n")
    s"""    <div class="card" id="stats-vital">
       |      <h3>Vital stats</h3>
       |      <table>
       |        <tbody>
       |$body
       |        </tbody>
       |      </table>
       |    </div>""".stripMargin

  private def windChip(token: String): String =
    s"""<button type="button" class="wind-chip" data-wind-chip="$token" hidden>Apply wind correction</button>"""

  private def swoopContent(swoop: Option[SwoopData]): String =
    if swoop.isDefined then ChartInfoTables.swoopTableJs(swoop)
    else """    <p class="placeholder">No swoop detected for this flight.</p>"""

  private def swoopPlots(hasSwoopPlots: Boolean): String =
    if hasSwoopPlots then
      val panels =
        List(
          "swoop-overhead" -> "Overhead view",
          "swoop-front"    -> "Front view",
          "swoop-side"     -> "Side view",
          "swoop-dive"     -> "Dive Speed",
          "swoop-swoop"    -> "Swoop Speed",
          "swoop-angle"    -> "Dive Angle",
          "swoop-turn"     -> "Turn Rate",
          "swoop-heading"  -> "Heading",
        )
      val body =
        panels
          .map { case (id, _) =>
            s"""    <div class="swoop-panel" id="$id-panel">
             |      <button class="swoop-expand" data-panel="$id" title="Expand" aria-label="Expand ${id.stripPrefix("swoop-").replace('-', ' ')}" aria-expanded="false">⤢</button>
             |      <div class="swoop-plot" id="$id"></div>
             |    </div>""".stripMargin
          }
          .mkString("\n")

      s"""    <div id="swoop-modes">
         |      <button class="pill mode-z active" data-mode="z">Zoom (Z)</button>
         |      <button class="pill mode-m" data-mode="m">Measure (M)</button>
         |      ${windChip("flight")}
         |    </div>
         |    <div id="swoop-plots">
         |$body
         |    </div>""".stripMargin
    else
      ""

  /** The per-sample coordinates, aligned with the chart times, used by the scoring distance. */
  private def positionsJson[A](state: ChartState[A]): Option[Json] =
    Option.when(state.times.nonEmpty) {
      Json.obj(
        "lat" -> Json.fromValues(state.lats.map(roundCoordinate)),
        "lon" -> Json.fromValues(state.lons.map(roundCoordinate)),
      )
    }

  private def roundCoordinate(value: Double): Json =
    Json.fromBigDecimal(BigDecimal(value).setScale(6, BigDecimal.RoundingMode.HALF_UP))

  def build[A](
    state: ChartState[A],
    metrics: Option[Vector[FlightMetric]],
    swoop: Option[SwoopData],
    airData: AirData,
    fileName: String,
  ): String =
    val track        = ChartState.track(state)
    val swoopTabAttr = if swoop.isEmpty then " disabled" else ""
    val polarTabAttr = if metrics.exists(_.nonEmpty) then "" else " disabled"
    val mapJson      = ChartMap.payloadJson(state, swoop).map(_.noSpaces)
    val mapBody =
      if mapJson.isEmpty then
        """    <p class="placeholder">No GPS track in this file.</p>"""
      else
        """    <div id="map-toolbar">
           |      <div id="map-sections" class="sections"></div>
           |      <label><input type="checkbox" id="map-stages" checked> Flight stages</label>
           |      <label><input type="checkbox" id="map-swoop"> Swoop</label>
           |      <span id="map-notice"></span>
           |    </div>
           |    <div id="map"></div>""".stripMargin
    val mapScript =
      mapJson.fold("    var mapGz = null;")(json => s"""    var mapGz = "${ChartPayload.gzipBase64(json)}";""")
    val swoopJson = ChartSwoopPlots.payloadJson(metrics.getOrElse(Vector.empty), swoop, state)
    val swoopScript =
      swoopJson.fold("    var swoopGz = null;")(
        json => s"""    var swoopGz = "${ChartPayload.gzipBase64(json.noSpaces)}";""",
      )
    val airScript = s"""    var airData = ${airData.asJson.dropNullValues.noSpaces};"""
    val siteJson  = ChartState.track(state).find((lat, lon) => lat != 0.0 && lon != 0.0)
    val siteScript =
      siteJson.fold("    var windSite = null;") { (lat, lon) =>
        val at = state.times.headOption.map(_.toString).getOrElse("")
        s"""    var windSite = {"latitude": $lat, "longitude": $lon, "time": "${at}"};"""
      }
    val positionsScript =
      positionsJson(state).fold("    var positionsGz = null;")(
        json => s"""    var positionsGz = "${ChartPayload.gzipBase64(json.noSpaces)}";""",
      )
    s"""<!DOCTYPE html>
       |<html>
       |<head>
       |    <meta name="viewport" content="width=device-width, initial-scale=1">
       |  <meta charset="utf-8">
       |  <title>Beesight · ${fileName}</title>
       |  <style>
       |    body { margin: 0; padding: 6px 10px; font-family: sans-serif; background: #f5f5f5; }
       |    :root { --accent: #e8a33d; --accent-ink: #966000; }
       |    #header { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: 16px; align-items: end; margin: 0 0 6px; }
       |    #tabs { display: flex; gap: 2px; justify-self: start; min-width: 0; overflow: hidden; }
       |    h1 { grid-column: 2; color: #333; font-size: 34px; font-weight: 700; line-height: 36px; margin: 0; text-align: center; white-space: nowrap; display: flex; align-items: center; justify-content: center; gap: 0.22em; }
       |    .brand-logo { display: inline-flex; width: 1em; height: 1em; flex: none; }
       |    .brand-logo svg { width: 100%; height: 100%; display: block; }
       |    .brand { letter-spacing: -0.01em; }
       |    .title-dot { color: #9aa0a6; margin: 0 10px; }
       |    :focus-visible { outline: 2px solid var(--accent-ink); outline-offset: 1px; }
       |    @media (max-width: 1199px) {
       |      #header { grid-template-columns: 1fr; }
       |      #tabs { grid-row: 2; flex-wrap: wrap; overflow: visible; }
       |      h1 { grid-column: 1; grid-row: 1; font-size: 20px; max-width: none; }
       |    }
       |    .tab { background: transparent; border: none; border-bottom: 2px solid transparent; padding: 4px 6px; font-size: 13px; font-family: inherit; color: #666; cursor: pointer; white-space: nowrap; }
       |    @media (max-width: 1480px) { h1 { font-size: 20px; } }
       |    .tab:hover { color: #333; }
       |    .tab:disabled, .tab:disabled:hover { color: #c4c4c4; cursor: default; }
       |    .tab.active { color: var(--accent-ink); border-bottom-color: var(--accent-ink); font-weight: 600; }
       |    .tab-panel { display: none; }
       |    .tab-panel.active { display: block; }
       |    .placeholder { margin: 0 0 10px; padding: 0; background: transparent; border-radius: 0; color: #555; font-size: 13px; }
       |    #jump-summary { margin: -2px 0 8px; font-size: 12px; color: #555; text-align: center; }
       |    #swoop-plots { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); gap: 10px; margin-bottom: 10px; }
       |    .swoop-panel { position: relative; background: white; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
       |    .swoop-plot { aspect-ratio: 4 / 3; min-height: 300px; }
       |    @media (max-width: 560px) { .swoop-plot { aspect-ratio: auto; height: 260px; min-height: 0; } }
       |    .swoop-panel.expanded { position: fixed; inset: 0; z-index: 50; background: #f5f5f5; padding: 8px 10px 10px; border-radius: 0; box-shadow: none; }
       |    .swoop-panel.expanded .swoop-plot { aspect-ratio: auto; height: calc(100vh - 26px); }
       |    body.has-expanded-panel { overflow: hidden; }
       |    .swoop-expand { position: absolute; left: 6px; top: 4px; z-index: 2; border: none; background: transparent; color: #666; font-size: 15px; line-height: 1; cursor: pointer; padding: 5px 8px; border-radius: 8px; }
       |    .swoop-expand:hover { background: #f0f0f0; color: #333; }
       |    .swoop-stat-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 5px; }
       |    #swoop-modes { display: flex; gap: 6px; margin: 0 0 10px; }
       |    [hidden] { display: none !important; }
       |    .wind-chip { display: inline-block; margin-left: auto; padding: 4px 14px; border: none; border-radius: 14px; background: #ff0000; color: #fff; font-size: 13px; font-weight: 700; letter-spacing: 0.2px; align-self: center; cursor: pointer; }
       |    .wind-chip.off { background: #a00000; }
       |    #wind-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(430px, 1fr); column-gap: 28px; align-items: start; padding: 14px 18px 18px; }
       |    #wind-layers { overflow-x: auto; }
       |    #wind-card .wind-table tr.held input { color: #888; }
       |    #wind-card .wind-table tr.held td:first-child::after { content: ' held'; font-size: 9px; color: #999; text-transform: uppercase; letter-spacing: 0.04em; }
       |    @media (max-width: 900px) {
       |      #wind-layout { grid-template-columns: 1fr; gap: 14px; padding: 14px 14px 16px; }
       |      #wind-card > h3 { padding-left: 14px; padding-right: 14px; }
       |      #wind-tool-left { height: auto !important; }
       |      #wind-wheel { flex: none; height: 340px; }
       |    }
       |    #wind-tool-left { display: flex; flex-direction: column; gap: 12px; min-width: 0; justify-content: flex-end; }
       |    #wind-tool-left, #wind-tool-right { min-width: 0; }
       |    #wind-alt-strip { height:153px; }
       |    #wind-wheel { flex: none; height: 520px; }
       |    @media (max-width: 900px) { #wind-wheel { height: 340px; } }
       |    #wind-tool-right { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
       |    #wind-tool-right .wind-table { width: 100%; }
       |    @media (max-width: 1100px) and (min-width: 901px) {
       |      #wind-layout { grid-template-columns: minmax(0, 1.6fr) minmax(430px, 1fr); }
       |      #wind-card .wind-table input { width: 46px; }
       |      #wind-card .wind-table .pill { padding-left: 6px; padding-right: 6px; }
       |      #wind-card .wind-table th, #wind-card .wind-table td { padding: 2px 4px; }
       |    }
       |    #wind-tool-right h3 { margin-top: 0; }
       |    #wind-modes { display: flex; flex-wrap: wrap; gap: 8px 16px; }
       |    #wind-tool-controls { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; border-top: 1px solid #eee; padding-top: 8px; }
       |    .sections { display: flex; flex-wrap: wrap; gap: 6px; }
       |    #wind-stage-buttons .pill { margin: 0; }
       |    .range-picker .range-side { padding-top: 29px; }
       |    @media (max-width: 700px) { .range-picker .range-side { padding-top: 0; } .range-picker .range-side .sections { flex-direction: row; flex-wrap: wrap; } }
       |    .wind-tool-off #wind-wheel, .wind-tool-off #wind-alt-strip, .wind-tool-off #wind-fit { opacity: 0.45; }
       |    .wind-tool-off #wind-wheel, .wind-tool-off #wind-alt-strip, .wind-tool-off #wind-fit { pointer-events: none; }
       |    .wind-hint { margin: 0; font-size: 12px; color: #555; }
       |    .wind-notice { margin: 6px 0 0; font-size: 12px; color: #b00020; }
       |    .wind-notice-info { color: #555; }
       |    .wind-notice[hidden] { display: none; }
       |    #wind-modes { flex-direction: row; flex-wrap: wrap; gap: 18px; }
       |    #data-pills-row { display: flex; align-items: center; gap: 10px; }
       |    #data-pills-row #data-pills { flex: 1 1 auto; }
       |    #wind-card .pill { margin: 4px 6px 4px 0; }
       |    #wind-card .wind-table .pill { margin: 0; }
       |    #wind-single input, #wind-layers input[type="number"] { width: 46px; padding: 1px 4px; text-align: right; -moz-appearance: textfield; appearance: textfield; }
       |    #wind-single input::-webkit-outer-spin-button, #wind-single input::-webkit-inner-spin-button,
       |    #wind-layers input::-webkit-outer-spin-button, #wind-layers input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
       |    #wind-card .wind-table { border-collapse: collapse; margin: 6px 0; }
       |    #wind-card .wind-table th, #wind-card .wind-table td { padding: 2px 8px; text-align: left; font-size: 12px; }
       |    #wind-card .wind-table input { width: 76px; }
       |    @media (max-width: 560px) {
       |      #wind-card .wind-table { width: 100%; margin: 4px 0; }
       |      #wind-card .wind-table th, #wind-card .wind-table td { padding: 2px 6px; }
       |      #wind-card .wind-table input { width: 52px; }
       |      #wind-card .wind-table .pill { padding-left: 6px; padding-right: 6px; }
       |      #wind-actions .pill { white-space: nowrap; padding-left: 8px; padding-right: 8px; }
       |    }
       |    #wind-actions { display: flex; gap: 8px; margin: 10px 0 4px; }
       |    #wind-toggle { margin: 6px 0 8px; }
       |    #wind-toggle.wind-on { background: #ff0000; border-color: #ff0000; color: #fff; }
       |    #wind-toggle.wind-off { background: #a00000; border-color: #a00000; color: #fff; }
       |    #wind-fetch.wind-online { background: #1565c0; border-color: #1565c0; color: #fff; }
       |    .wind-tool-online #wind-wheel, .wind-tool-online #wind-alt-strip { pointer-events: none; opacity: 0.45; }
       |    .card { background: white; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); max-width: 760px; overflow: hidden; }
       |    .card h3 { margin: 0; padding: 12px 18px; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #555; background: #fafafa; border-bottom: 1px solid #eee; }
       |    .card > h3 + * { margin-top: 10px; }
       |    .card table { width: 100%; border-collapse: collapse; font-size: 13px; }
       |    .card th { padding: 8px 18px; text-align: right; font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; color: #666; background: #fff; border-bottom: 1px solid #eee; }
       |    .card td { padding: 9px 18px; text-align: right; color: #333; border-bottom: 1px solid #f4f4f4; font-variant-numeric: tabular-nums; }
       |    .card tr:last-child td { border-bottom: none; }
       |    .card th:first-child, .card td:first-child { text-align: left; }
       |    .card tbody tr:not(.row-jump, .row-swoop):nth-child(even) td { background: #fafafa; }
       |    .card tbody tr:hover td { background: #f5f9fd; }
       |    .card td.muted { color: #aaa; font-style: italic; }
       |    .tab-panel .card { max-width: none; }
       |    #settings-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 520px)); gap: 10px; align-items: start; }
       |    #tab-settings .card { max-width: none; }
       |    #stats-grid { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; align-items:start; }
       |    #stats-grid .card { margin:0; }
       |    #stats-grid table { font-size:12px; }
       |    #stats-grid th, #stats-grid td { padding:6px 6px; }
       |    @media (max-width: 900px) { #stats-grid { grid-template-columns:1fr; } }
       |    #data-card { display: flex; flex-direction: column; }
       |    #data-card h3 { flex: none; }
       |    #data-columns { display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 10px 18px; border-bottom: 1px solid #eee; font-size: 12px; color: #444; }
       |    #data-columns label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
       |    #data-columns label.data-column-fixed { color: #999; cursor: default; }
       |    #data-table-wrap { flex: 1 1 auto; min-height: 0; overflow: auto; contain: strict; }
       |    #data-pills { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 18px; border-bottom: 1px solid #eee; flex: none; }
       |    .data-pill { border: none; border-radius: 12px; padding: 4px 10px; font-family: inherit; font-size: 13px; font-weight: 400; color: #fff; cursor: pointer; letter-spacing: 0.01em; }
       |    .data-pill:hover { filter: brightness(1.1); }
       |    .data-table { font-size: 12px; }
       |    .data-table th, .data-table td { padding: 4px 12px; }
       |    .data-table th:nth-child(2) { width: 1%; }
       |    .data-table thead th { position: sticky; top: 0; background: #fff; z-index: 1; }
       |    .data-table tr.row-jump td, .data-table tr.row-swoop td { background: var(--event-bg, #eef6ec); }
       |    .event-tag { display: inline-block; padding: 1px 7px; border-radius: 9px; font-size: 11px; font-weight: 700; letter-spacing: 0.02em; color: #fff; background: #889; }
       |    .setting-rows { display: flex; flex-direction: column; gap: 10px; padding: 14px 18px; }
       |    .setting-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #333; cursor: pointer; }
       |    .setting-row span:first-child { min-width: 120px; }
       |    #toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; row-gap: 6px; margin-bottom: 8px; }
       |    #timeline-sections { margin-left: auto; align-items: center; gap: 6px; }
       |    #timeline-sections .section-button { margin: 0; white-space: nowrap; }
       |    #toolbar label { font-size: 13px; color: #333; display: flex; align-items: center; gap: 4px; }
       |    #toolbar select { font-size: 13px; font-family: inherit; }
       |    .pill { display: inline-block; padding: 4px 12px; border: none; border-radius: 12px; color: #1a1a1a; font-size: 13px; cursor: pointer; font-family: inherit; }
       |    .pill:disabled { opacity: 0.5; cursor: default; }
       |    .mode-z { background: #eceff1; border: 1px solid #b0bec5; }
       |    .mode-z.active { background: var(--accent); border-color: var(--accent); color: #1a1a1a; }
       |    .mode-m { background: #eceff1; border: 1px solid #b0bec5; }
       |    .mode-m.active { background: #ff7f0e; border-color: #ff7f0e; }
       |    .set { background: #eceff1; color: #1a1a1a; border: 1px solid #b0bec5; }
       |    .set.armed { background: #c0392b; color: #fff; }
       |    #chart { width: 100%; background: white; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
       |    #polar-chart { width:100%; height:clamp(360px,54vh,560px); min-height:360px; background:#fff; border-radius:8px; box-shadow:0 2px 4px rgba(0,0,0,0.1); }
       |    #polar-chart-panel { display:flex; flex-direction:column; min-width:0; }
       |    .polar-chart-hint { margin:4px 0 0; font-size:12px; color:#555; }
       |    #polar-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:8px 14px; margin-bottom:8px; }
       |    #polar-toolbar label { font-size:13px; display:flex; align-items:center; gap:4px; }
       |    #polar-wind-row { display:flex; justify-content:flex-end; }
       |    #polar-wind-row:not(:has(.wind-chip:not([hidden]))) { display:none; }
       |    .range-picker { display:flex; gap:10px; align-items:stretch; }
       |    .range-graph { flex:1 1 auto; min-width:0; }
       |    .range-head { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:25px; margin:0 0 4px; }
       |    .range-caption { margin:0; font-size:12px; color:#555; }
       |    .range-head .pill { flex:none; }
       |    .range-side { flex:0 0 auto; display:flex; flex-direction:column; gap:6px; align-items:stretch; min-width:0; }
       |    .range-side .sections { display:flex; flex-direction:column; flex-wrap:nowrap; gap:6px; align-items:stretch; }
       |    #wind-card #wind-stage-buttons .pill { margin: 0; }
       |    .range-side .section-button, .range-side > .pill { flex:0 0 auto; margin:0; white-space:nowrap; align-self:flex-start; min-width:102px; text-align:center; }
       |    #polar-layout { display:grid; grid-template-columns:minmax(0,2fr) minmax(460px,1fr); column-gap:28px; align-items:start; padding:0 18px 18px; }
       |    #polar-left { display:flex; flex-direction:column; gap:12px; min-width:0; }
       |    #polar-right { display:flex; flex-direction:column; gap:12px; min-width:0; }
       |    @media (max-width: 1100px) { #polar-layout { grid-template-columns:1fr; row-gap:14px; padding:0 14px 14px; } #polar-chart { height:min(54vh,480px); } }
       |    @media (max-width: 700px) { .range-picker { flex-direction:column; } .range-graph { flex:none; } #polar-chart { height:360px; } }
       |    #scoring-layout { display:grid; grid-template-columns:minmax(0,2fr) minmax(460px,1fr); column-gap:28px; align-items:start; padding:0 18px 18px; }
       |    #scoring-layout input[type="number"] { box-sizing:border-box; width:82px; text-align:right; font-variant-numeric:tabular-nums; }
       |    #scoring-actions { padding:0 18px; margin:0 0 4px; }
       |    #scoring-layout .setting-row span:first-child { min-width:170px; }
       |    @media (max-width: 1100px) { #scoring-layout { grid-template-columns:1fr; row-gap:14px; padding:0 14px 14px; } }
       |    #polar-strip { height:153px; background:#fff; border-radius:8px; box-shadow:0 2px 4px rgba(0,0,0,0.1); }
       |    .polar-sep { width:10px; }
       |    #polar-calibration label { display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px; margin:3px 0; padding:0 18px; }
       |    #polar-calibration input { width:90px; text-align:right; }
       |    #polar-calibration input:disabled { color:#666; background:#f5f5f5; }
       |    #polar-calibration .pill-row { padding: 0 18px; }
       |    #polar-calibration .pill-row:last-child { padding-bottom: 12px; }
       |    .card-note { margin: 8px 0 0; padding: 0 18px 6px; font-size: 12px; color: #555; }
       |    #polar-fit { padding: 8px 18px 10px; font-size: 13px; line-height: 1.45; color: #333; }
       |    .fit-rows { display:grid; grid-template-columns:auto minmax(0,1fr); gap:3px 12px; margin:0; }
       |    .fit-rows > div { display:contents; }
       |    .fit-rows dt { color:#666; }
       |    .fit-rows dd { margin:0; text-align:right; font-variant-numeric:tabular-nums; }
       |    .fit-note { margin:8px 0 0; padding-top:6px; border-top:1px solid #eee; font-size:12px; color:#666; }
       |    .fit-failure { margin:0; color:#555; }
       |    #polar-card table { font-size:12px; }
       |    #polar-card th, #polar-card td { padding:5px 6px; }
       |    #polar-card th:first-child, #polar-card td:first-child { padding-left:18px; }
       |    #polar-card th:last-child, #polar-card td:last-child { padding-right:18px; min-width:104px; }
       |    #polar-card th { vertical-align: bottom; white-space: nowrap; }
       |    @media (max-width: 560px) {
       |      #polar-readout { overflow-x: auto; }
       |      #polar-card table { font-size: 11px; }
       |      #polar-card th, #polar-card td { padding: 4px 4px; }
       |      #polar-card th:first-child, #polar-card td:first-child { padding-left: 14px; }
       |      #polar-card th:last-child, #polar-card td:last-child { padding-right: 14px; min-width: 0; }
       |      #polar-card th { white-space: normal; }
       |    }
       |    #polar-card td { white-space:nowrap; }
       |    .pill.toggled { background:#d6e4f0; border-color:#90b4d6; }
       |    .toolbar-sep { display: inline-block; width: 1px; height: 18px; background: #d5d5d5; margin: 0 2px; }
       |    @media (max-width: 560px) { #toolbar .toolbar-sep { display: none; } }
       |    #file-name { font-size: 18px; line-height: 32px; color: #333; justify-self: end; align-self: center; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
       |    @media (max-width: 1480px) { #file-name { font-size: 16px; } }
       |    #map-toolbar { display: flex; align-items: center; gap: 16px; margin-bottom: 8px; }
       |    #map-toolbar label { font-size: 13px; color: #333; display: flex; align-items: center; gap: 4px; }
       |    #map-notice { font-size: 13px; color: #c0392b; }
       |    #map { width: 100%; height: calc(100vh - 92px); min-height: 320px; border-radius: 8px; background: #e9e9e9; }
       |    .leaflet-container { font-family: inherit; }
       |    .leaflet-tooltip.pin-label { background: rgba(255,255,255,0.88); border: none; box-shadow: 0 1px 2px rgba(0,0,0,0.15); padding: 1px 5px; font-size: 11px; color: #333; }
       |    .leaflet-tooltip.pin-label::before { display: none; }
       |__LEAFLET_CSS__
       |  </style>
       |</head>
       |<body>
       |  <div id="header">
       |    <nav id="tabs" role="tablist" aria-label="Report sections">
       |      <button class="tab" id="tabbtn-stats" data-tab="stats" role="tab" aria-controls="tab-stats" aria-selected="false">Stats</button>
       |      <button class="tab active" id="tabbtn-flight" data-tab="flight" role="tab" aria-controls="tab-flight" aria-selected="true">Timeline</button>
       |      <button class="tab" id="tabbtn-maps" data-tab="maps" role="tab" aria-controls="tab-maps" aria-selected="false">Maps</button>
       |      <button class="tab" id="tabbtn-swoop" data-tab="swoop" role="tab" aria-controls="tab-swoop" aria-selected="false"${swoopTabAttr}>Swoop</button>
       |      <button class="tab" id="tabbtn-wind" data-tab="wind" role="tab" aria-controls="tab-wind" aria-selected="false">Wind</button>
       |      <button class="tab" id="tabbtn-polar" data-tab="polar" role="tab" aria-controls="tab-polar" aria-selected="false"${polarTabAttr}>Aerodynamics</button>
       |      <button class="tab" id="tabbtn-data" data-tab="data" role="tab" aria-controls="tab-data" aria-selected="false">Data</button>
       |      <button class="tab" id="tabbtn-settings" data-tab="settings" role="tab" aria-controls="tab-settings" aria-selected="false">Settings</button>
       |    </nav>
       |    <h1><span class="brand-logo" aria-hidden="true">${logo}</span><span class="brand">Beesight</span></h1>
       |    <span id="file-name" title="${fileName}">${fileName}</span>
       |  </div>
       |  <p id="jump-summary">${summaryLine(state)}</p>
       |  <section id="tab-flight" class="tab-panel active" role="tabpanel" aria-labelledby="tabbtn-flight">
       |  <div id="toolbar">
       |    <button id="pill-zoom" class="pill mode-z">Zoom (Z)</button>
       |    <button id="pill-measure" class="pill mode-m">Measure (M)</button>
       |    <span class="toolbar-sep" aria-hidden="true"></span>
       |    <button id="pill-exit" class="pill set">Set Exit time (X)</button>
       |    <button id="pill-ground" class="pill set">Set Ground (N)</button>
       |    ${windChip("swoop")}
       |    <div id="timeline-sections" class="sections"></div>
       |  </div>
       |  <div id="chart"></div>
       |  </section>
       |  <section id="tab-maps" class="tab-panel" role="tabpanel" aria-labelledby="tabbtn-maps">
       |${mapBody}
       |  </section>
       |  <section id="tab-swoop" class="tab-panel" role="tabpanel" aria-labelledby="tabbtn-swoop">
       |${swoopPlots(swoopJson.isDefined)}
       |${swoopContent(swoop)}
       |  </section>
       |  <section id="tab-wind" class="tab-panel" role="tabpanel" aria-labelledby="tabbtn-wind">
       |    <div class="card" id="wind-card">
       |      <h3>Wind correction</h3>
       |      <div id="wind-layout">
       |        <div id="wind-tool-left">
       |          <div id="wind-wheel"></div>
       |          <div id="wind-picker" class="range-picker">
       |            <div class="range-graph">
       |              <div class="range-head">
       |                <p class="range-caption">Altitude over time — drag to set the wind fit range.</p>
       |              </div>
       |              <div id="wind-alt-strip"></div>
       |            </div>
       |            <div class="range-side">
       |              <div id="wind-stage-buttons" class="sections"></div>
       |            </div>
       |          </div>
       |        </div>
       |        <div id="wind-tool-right">
       |          <div id="wind-modes">
       |            <label class="setting-row"><input type="radio" name="wind-mode" value="none" checked> <span>None</span></label>
       |            <label class="setting-row"><input type="radio" name="wind-mode" value="single"> <span>Uniform wind</span></label>
       |            <label class="setting-row"><input type="radio" name="wind-mode" value="layered"> <span>Wind by altitude</span></label>
       |          </div>
       |          <div id="wind-actions">
       |            <button class="pill mode-z" id="wind-toggle">Apply wind correction</button>
       |            <button class="pill set" id="wind-fetch" hidden>Fetch online wind</button>
       |          </div>
       |          <div id="wind-tool-controls">
       |            <p class="wind-hint" id="wind-fit-stats"></p>
       |          </div>
       |          <div id="wind-single" class="setting-rows" hidden>
       |            <label class="setting-row"><span>Speed (<span id="wind-unit-speed">mph</span>)</span><input type="number" id="wind-single-speed" min="0" step="1" value="0"></label>
       |            <label class="setting-row"><span>From (degrees)</span><input type="number" id="wind-single-from" min="0" max="359" step="1" value="0"></label>
       |          </div>
       |          <div id="wind-layers" hidden>
       |            <table class="wind-table">
       |              <thead><tr><th>Altitude (<span id="wind-unit-height">ft</span>)</th><th>Speed (<span id="wind-unit-speed-2">mph</span>)</th><th>From (&deg;)</th><th></th></tr></thead>
       |              <tbody id="wind-layers-body"></tbody>
       |            </table>
       |            <button class="pill set" id="wind-add-layer">Add level</button>
       |            <p class="wind-hint" id="wind-table-legend">HELD repeats the nearest measured wind; rows inside the measured band are fitted.</p>
       |          </div>
       |          <p class="wind-notice" id="wind-notice" hidden></p>
       |        </div>
       |      </div>
       |    </div>
       |  </section>
       |  <section id="tab-polar" class="tab-panel" role="tabpanel" aria-labelledby="tabbtn-polar">
       |    <div id="polar-layout">
       |    <div id="polar-left">
       |    <div id="polar-chart-panel">
       |      <div id="polar-toolbar">
       |        <button class="pill mode-z active" id="polar-view-drag">Drag polar</button>
       |        <button class="pill mode-z" id="polar-view-speed">Speed polar</button>
       |        <span class="polar-sep"></span>
       |        <label><input type="checkbox" id="polar-steady" checked> Steady samples only</label>
       |      </div>
       |      <div id="polar-chart"></div>
       |      <p id="polar-chart-hint" class="polar-chart-hint">Drag polar: click for max lift; drag to fit min drag and max L/D.</p>
       |    </div>
       |    <div id="polar-picker" class="range-picker">
       |      <div class="range-graph">
       |        <div class="range-head">
       |          <p class="range-caption" id="polar-hint">Altitude over time — drag to set the fit range; the pink band is what the polar is fitted to.</p>
       |        </div>
       |        <div id="polar-strip"></div>
       |      </div>
       |      <div class="range-side">
       |        <div id="polar-sections" class="sections"></div>
       |      </div>
       |    </div>
       |    </div>
       |    <div id="polar-right">
       |    <div class="toolbar" id="polar-wind-row">${windChip("polar")}</div>
       |    <div class="card" id="polar-calibration">
       |      <h3>Coefficient model</h3>
       |      <p class="card-note">Assumed jumper mass and planform area turn speed into lift and drag coefficients. This is not the fitted polar.</p>
       |      <div class="pill-row" style="margin:6px 0;">
       |        <button class="pill mode-z active" id="polar-source-auto">Auto fit</button>
       |        <button class="pill mode-z" id="polar-source-manual">Manual</button>
       |      </div>
       |      <label>Min drag coefficient <input type="number" id="polar-cd0" step="0.001"></label>
       |      <label>Max L/D <input type="number" id="polar-maxld" step="0.1"></label>
       |      <label>Max lift coefficient <input type="number" id="polar-clmax" step="0.01"></label>
       |      <div class="pill-row" style="margin-top:6px;">
       |        <button class="pill set" id="polar-seed">Copy auto values</button>
       |        <button class="pill set" id="polar-reset">Reset</button>
       |      </div>
       |    </div>
       |    <div class="card" id="polar-card">
       |      <h3>Operating points</h3>
       |      <div id="polar-readout"></div>
       |    </div>
       |    <div class="card" id="polar-fit-card">
       |      <h3>Fit</h3>
       |      <div id="polar-fit"></div>
       |    </div>
       |    </div>
       |    </div>
       |    <div id="scoring-layout">
       |      <div class="card" id="scoring-card">
       |        <h3>Competition window</h3>
       |        <div class="setting-rows">
       |          <label class="setting-row" for="scoring-top">
       |            <span>Top altitude (<span id="scoring-top-unit">m</span> AGL)</span>
       |            <input id="scoring-top" type="number">
       |          </label>
       |          <label class="setting-row" for="scoring-bottom">
       |            <span>Bottom altitude (<span id="scoring-bottom-unit">m</span> AGL)</span>
       |            <input id="scoring-bottom" type="number">
       |          </label>
       |        </div>
       |        <div class="sections" id="scoring-actions">
       |          <button type="button" class="pill set" id="scoring-preset-fai">FAI</button>
       |          <button type="button" class="pill set" id="scoring-shift-down">&minus;10 m</button>
       |          <button type="button" class="pill set" id="scoring-shift-up">+10 m</button>
       |        </div>
       |        <table class="scoring-readout">
       |          <tbody>
       |            <tr><td>Time</td><td id="scoring-time">n/a</td></tr>
       |            <tr><td>Distance</td><td id="scoring-distance">n/a</td></tr>
       |            <tr><td>Speed</td><td id="scoring-speed">n/a</td></tr>
       |          </tbody>
       |        </table>
       |        <div class="setting-rows">
       |          <label class="setting-row" for="scoring-show-timeline">
       |            <input type="checkbox" id="scoring-show-timeline">
       |            <span>Show the window on the Timeline</span>
       |          </label>
       |        </div>
       |      </div>
       |      <div class="card" id="flare-card">
       |        <h3>Maximum flare</h3>
       |        <div class="setting-rows">
       |          <label class="setting-row" for="flare-cutoff">
       |            <span>Cutoff altitude (<span id="flare-cutoff-unit">m</span> AGL)</span>
       |            <input id="flare-cutoff" type="number">
       |          </label>
       |        </div>
       |        <table class="scoring-readout">
       |          <tbody>
       |            <tr><td>Elevation gain</td><td id="flare-gain">n/a</td></tr>
       |          </tbody>
       |        </table>
       |        <div class="setting-rows">
       |          <label class="setting-row" for="flare-show-timeline">
       |            <input type="checkbox" id="flare-show-timeline">
       |            <span>Show the flare on the Timeline</span>
       |          </label>
       |        </div>
       |      </div>
       |    </div>
       |  </section>
       |  <section id="tab-data" class="tab-panel" role="tabpanel" aria-labelledby="tabbtn-data">
       |    <div class="card" id="data-card">
       |      <h3>Flight Data</h3>
       |      <div id="data-columns"></div>
       |      <div id="data-pills-row"><div id="data-pills"></div>${windChip("data")}</div>
       |      <div id="data-table-wrap"></div>
       |    </div>
       |  </section>
       |  <section id="tab-stats" class="tab-panel" role="tabpanel" aria-labelledby="tabbtn-stats">
       |    <div id="stats-grid">
       |${vitalStats(state)}
       |      <div id="stats-stages">
       |${ChartInfoTables.stagesTableJs(state.stages)}
       |      </div>
       |      <div id="stats-swoop">
       |${swoopContent(swoop)}
       |      </div>
       |    </div>
       |  </section>
       |  <section id="tab-settings" class="tab-panel" role="tabpanel" aria-labelledby="tabbtn-settings">
       |    <div id="settings-cards">
       |    <div class="card">
       |      <h3>Points</h3>
       |      <div class="setting-rows">
       |        <label class="setting-row"><input type="checkbox" id="points-toggle" checked> <span>Show jump points</span></label>
       |        <label class="setting-row"><input type="checkbox" id="swoop-points-toggle" checked> <span>Show swoop points</span></label>
       |      </div>
       |    </div>
       |    <div class="card">
       |      <h3>Timelines</h3>
       |      <div class="setting-rows">
       |        <label class="setting-row"><input type="checkbox" id="lock-timelines" checked> <span>Lock timelines</span></label>
       |      </div>
       |    </div>
       |    <div class="card">
       |      <h3>Unit of measure</h3>
       |      <div class="setting-rows">
       |        <label class="setting-row"><span>Height</span><select id="unit-height"><option value="m">m</option><option value="ft">ft</option></select></label>
       |        <label class="setting-row"><span>Speed</span><select id="unit-speed"><option value="m/s">m/s</option><option value="km/h">km/h</option><option value="mph">mph</option></select></label>
       |      </div>
       |    </div>
       |    </div>
       |  </section>
       |  <script>
       |    (function () {
       |      var tabs = document.querySelectorAll('.tab');
       |      function activateTab(tab) {
       |        tabs.forEach(function (other) {
       |          other.classList.toggle('active', other === tab);
       |          other.setAttribute('aria-selected', other === tab ? 'true' : 'false');
       |        });
       |        document.querySelectorAll('.tab-panel').forEach(function (panel) {
       |          panel.classList.toggle('active', panel.id === 'tab-' + tab.dataset.tab);
       |        });
       |        if (tab.dataset.tab === 'maps' && window.showTrackMap) { window.showTrackMap(); }
       |        if (tab.dataset.tab === 'swoop' && window.showSwoopPlots) { window.showSwoopPlots(); }
       |        if (tab.dataset.tab === 'polar' && window.showPolar) { window.showPolar(); }
       |        if (tab.dataset.tab === 'data' && window.showDataTable) { window.showDataTable(); }
        |        if (tab.dataset.tab === 'wind' && window.showWind) { window.showWind(); }
       |        if (typeof window.syncTableUnits === 'function') { window.syncTableUnits(); }
       |        window.dispatchEvent(new Event('resize'));
       |      }
       |      function tabForHash() {
       |        var name = location.hash.slice(1);
       |        for (var i = 0; i < tabs.length; i += 1) {
       |          if (tabs[i].dataset.tab === name && !tabs[i].disabled) return tabs[i];
       |        }
       |        return null;
       |      }
       |      tabs.forEach(function (tab) {
       |        tab.addEventListener('click', function () {
       |          activateTab(tab);
       |          if (location.hash.slice(1) !== tab.dataset.tab) location.hash = tab.dataset.tab;
       |        });
       |      });
       |      window.addEventListener('hashchange', function () {
       |        var target = tabForHash();
       |        if (target && !target.classList.contains('active')) activateTab(target);
       |      });
       |      window.addEventListener('load', function () {
       |        var target = tabForHash();
       |        if (target && !target.classList.contains('active')) activateTab(target);
       |      });
       |    })();
       |  </script>
       |  <script>__ECHARTS__</script>
       |  <script>__LEAFLET__</script>
       |  <script>__SECTIONS__</script>
  <script>__RANGE_PICKER__</script>
       |  <script>__MEASURE__</script>
       |  <script>__UNITS__</script>
       |  <script>__CHART_INIT__</script>
       |  <script>__MAP_INIT__</script>
       |  <script>__SWOOP_PLOTS__</script>
       |  <script>__DATA_TABLE__</script>
       |  <script>__ALT_STRIP__</script>
       |  <script>__WIND__</script>
       |  <script>__POLAR__</script>
       |  <script>__SCORING__</script>
       |  <script>__TIMELINE_LOCK__</script>
       |  <script>__TOOLTIPS__</script>
       |  <script>
       |    (function () {
       |      var height = document.getElementById('unit-height');
       |      if (height)
        height.addEventListener('change', function () {
          setTimeout(function () {
            if (typeof window.syncTableUnits === 'function') window.syncTableUnits();
          }, 0);
        });
       |      window.syncTableUnits();
       |    })();
       |  </script>
       |  <script>
       |    var chartDefaults = ${ChartPayload.roundNumbers(ChartOption.chartDefaultsJson(state, metrics)).noSpaces};
       |${mapScript}
       |${swoopScript}
       |${airScript}
       |${siteScript}
       |${positionsScript}
       |    var optionGz = "${ChartPayload.gzipBase64(ChartPayload.roundNumbers(ChartOption.option(state, metrics, swoop)).noSpaces)}";
       |    (async function () {
       |      try {
       |        var bytes = Uint8Array.from(atob(optionGz), function (c) { return c.charCodeAt(0); });
       |        var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
       |        var option = JSON.parse(await new Response(stream).text());
       |        var chartTimes = option.times || [];
       |        window.chartTimes = chartTimes;
       |        delete option.times;
       |        initChart(option);
       |        if (typeof window.initWind === 'function') window.initWind(option, chartTimes);
       |        if (typeof window.initPolar === 'function') window.initPolar();
       |        if (typeof window.initScoring === 'function') window.initScoring();
       |        if (window.timelineLock && window.timelineLock.init) window.timelineLock.init();
       |        var dataShown = false;
       |        window.showDataTable = function () {
       |          if (typeof initDataTab === 'function') {
       |            if (!dataShown) {
       |              dataShown = true;
       |              initDataTab(option, chartTimes);
       |            } else if (typeof window.showDataTableFit === 'function') {
       |              window.showDataTableFit();
       |            }
       |          }
       |        };
       |        if (swoopGz) {
       |          var swoopBytes = Uint8Array.from(atob(swoopGz), function (c) { return c.charCodeAt(0); });
       |          var swoopStream = new Blob([swoopBytes]).stream().pipeThrough(new DecompressionStream('gzip'));
       |          initSwoopPlots(JSON.parse(await new Response(swoopStream).text()));
       |        }
       |        if (typeof window.syncTableUnits === 'function') window.syncTableUnits();
       |      } catch (error) {
       |        document.getElementById('chart').textContent = 'Failed to load chart data: ' + error;
       |      }
       |    })();
       |  </script>
       |</body>
       |</html>
       |"""
      .stripMargin
      .replace("__ECHARTS__", echartsLib)
      .replace("__LEAFLET__", if mapJson.isEmpty then "" else leafletLib)
      .replace("__LEAFLET_CSS__", if mapJson.isEmpty then "" else leafletCss)
      .replace("__SECTIONS__", sectionsJs)
      .replace("__RANGE_PICKER__", rangePickerJs)
      .replace("__MEASURE__", measureJs)
      .replace("__UNITS__", unitsJs)
      .replace("__CHART_INIT__", chartInitJs)
      .replace("__MAP_INIT__", if mapJson.isEmpty then "" else mapInitJs)
      .replace("__SWOOP_PLOTS__", if swoopJson.isEmpty then "" else swoopPlotsJs)
      .replace("__DATA_TABLE__", dataTableJs)
      .replace("__ALT_STRIP__", airStripJs)
      .replace("__WIND__", windJs)
      .replace("__POLAR__", polarJs)
      .replace("__SCORING__", scoringJs)
      .replace("__TIMELINE_LOCK__", timelineLockJs)
      .replace("__TOOLTIPS__", tooltipsJs)

}
