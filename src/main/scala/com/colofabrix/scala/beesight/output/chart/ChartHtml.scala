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
  private lazy val windFitJs    = resource("/chart/wind-fit.js")
  private lazy val polarJs      = resource("/chart/polar.js")
  private lazy val polarFitJs   = resource("/chart/polar-fit.js")
  private lazy val windMathJs   = resource("/chart/wind-math.js")
  private lazy val scoringJs    = resource("/chart/scoring.js")
  private lazy val tooltipsJs   = resource("/chart/tooltips.js")
  private lazy val measureJs    = resource("/chart/measure.js")
  private lazy val unitsJs      = resource("/chart/units.js")
  private lazy val chartKitJs   = resource("/chart/chart-kit.js")
  private lazy val sectionsJs   = resource("/chart/sections.js")
  private lazy val rangePickerJs = resource("/chart/range-picker.js")
  private lazy val logo          = resource("/chart/logo.svg")
  private lazy val timelineLockJs = resource("/chart/timeline-lock.js")
  private lazy val reportCss     = resource("/chart/report.css")
  private lazy val reportTabsJs  = resource("/chart/report-tabs.js")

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
       |__REPORT_CSS__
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
       |      <p class="card-note">Assumed jumper mass and planform area turn speed into lift and drag coefficients. Min drag, max L/D and max lift set the model curve on both graphs.</p>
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
       |__REPORT_TABS__
       |  </script>
       |  <script>__ECHARTS__</script>
       |  <script>__LEAFLET__</script>
       |  <script>__SECTIONS__</script>
  <script>__RANGE_PICKER__</script>
       |  <script>__MEASURE__</script>
       |  <script>__UNITS__</script>
       |  <script>__CHART_KIT__</script>
       |  <script>__CHART_INIT__</script>
       |  <script>__MAP_INIT__</script>
       |  <script>__SWOOP_PLOTS__</script>
       |  <script>__DATA_TABLE__</script>
       |  <script>__ALT_STRIP__</script>
       |  <script>__WIND_MATH__</script>
       |  <script>__WIND_FIT__</script>
       |  <script>__WIND__</script>
       |  <script>__POLAR_FIT__</script>
       |  <script>__POLAR__</script>
       |  <script>__SCORING__</script>
       |  <script>__TIMELINE_LOCK__</script>
       |  <script>__TOOLTIPS__</script>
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
      .replace("__REPORT_CSS__", reportCss)
      .replace("__REPORT_TABS__", reportTabsJs)
      .replace("__ECHARTS__", echartsLib)
      .replace("__LEAFLET__", if mapJson.isEmpty then "" else leafletLib)
      .replace("__LEAFLET_CSS__", if mapJson.isEmpty then "" else leafletCss)
      .replace("__SECTIONS__", sectionsJs)
      .replace("__RANGE_PICKER__", rangePickerJs)
      .replace("__MEASURE__", measureJs)
      .replace("__UNITS__", unitsJs)
      .replace("__CHART_KIT__", chartKitJs)
      .replace("__CHART_INIT__", chartInitJs)
      .replace("__MAP_INIT__", if mapJson.isEmpty then "" else mapInitJs)
      .replace("__SWOOP_PLOTS__", if swoopJson.isEmpty then "" else swoopPlotsJs)
      .replace("__DATA_TABLE__", dataTableJs)
      .replace("__ALT_STRIP__", airStripJs)
      .replace("__WIND_FIT__", windFitJs)
      .replace("__WIND__", windJs)
      .replace("__POLAR_FIT__", polarFitJs)
      .replace("__WIND_MATH__", windMathJs)
      .replace("__POLAR__", polarJs)
      .replace("__SCORING__", scoringJs)
      .replace("__TIMELINE_LOCK__", timelineLockJs)
      .replace("__TOOLTIPS__", tooltipsJs)

}
