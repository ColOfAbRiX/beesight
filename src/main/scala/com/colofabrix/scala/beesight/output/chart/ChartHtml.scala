package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.*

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

  private def swoopContent(swoop: Option[SwoopData]): String =
    if swoop.isDefined then ChartInfoTables.swoopTableJs(swoop)
    else """    <p class="placeholder">No swoop detected for this flight.</p>"""

  private def swoopPlots(hasSwoopPlots: Boolean): String =
    if hasSwoopPlots then
      val panels =
        List(
          "swoop-overhead" -> "Overhead",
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
             |      <button class="swoop-expand" data-panel="$id" title="Expand">⤢</button>
             |      <div class="swoop-plot" id="$id"></div>
             |    </div>""".stripMargin
          }
          .mkString("\n")

      s"""    <div id="swoop-modes">
         |      <button class="pill mode-z active" data-mode="z">Zoom (Z)</button>
         |      <button class="pill mode-m" data-mode="m">Measure (M)</button>
         |    </div>
         |    <div id="swoop-plots">
         |$body
         |    </div>""".stripMargin
    else
      ""

  def build[A](
    state: ChartState[A],
    metrics: Option[Vector[FlightMetric]],
    swoop: Option[SwoopData],
    fileName: String,
  ): String =
    val track   = ChartState.track(state)
    val mapJson = ChartMap.payloadJson(state, swoop).map(_.noSpaces)
    val mapBody =
      if mapJson.isEmpty then
        """    <p class="placeholder">No GPS track in this file.</p>"""
      else
        """    <div id="map-toolbar">
           |      <button class="pill set" id="map-fit-all">Whole flight</button>
           |      <button class="pill set" id="map-fit-flight">Flight area</button>
           |      <button class="pill set" id="map-fit-swoop">Swoop area</button>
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
    s"""<!DOCTYPE html>
       |<html>
       |<head>
       |  <meta charset="utf-8">
       |  <title>Flight Analysis - ${fileName}</title>
       |  <style>
       |    body { margin: 0; padding: 6px 10px; font-family: sans-serif; background: #f5f5f5; }
       |    #header { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: end; margin: 0 0 6px; }
       |    #tabs { display: flex; gap: 2px; justify-self: start; min-width: 0; overflow: hidden; }
       |    h1 { grid-column: 2; color: #333; font-size: 26px; line-height: 32px; margin: 0; text-align: center; }
       |    .tab { background: transparent; border: none; border-bottom: 2px solid transparent; padding: 4px 12px; font-size: 14px; font-family: inherit; color: #666; cursor: pointer; }
       |    .tab:hover { color: #333; }
       |    .tab.active { color: #1f77b4; border-bottom-color: #1f77b4; font-weight: 600; }
       |    .tab-panel { display: none; }
       |    .tab-panel.active { display: block; }
       |    .placeholder { margin: 0; padding: 24px; background: white; border-radius: 8px; color: #888; font-size: 14px; }
       |    #swoop-plots { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 10px; margin-bottom: 10px; }
       |    .swoop-panel { position: relative; background: white; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
       |    .swoop-plot { aspect-ratio: 4 / 3; min-height: 300px; }
       |    .swoop-panel.expanded { position: fixed; inset: 0; z-index: 50; background: #f5f5f5; padding: 8px 10px 10px; border-radius: 0; box-shadow: none; }
       |    .swoop-panel.expanded .swoop-plot { aspect-ratio: auto; height: calc(100vh - 26px); }
       |    body.has-expanded-panel { overflow: hidden; }
       |    .swoop-expand { position: absolute; left: 6px; top: 4px; z-index: 2; border: none; background: transparent; color: #888; font-size: 14px; cursor: pointer; padding: 2px 6px; border-radius: 4px; }
       |    .swoop-expand:hover { background: #f0f0f0; color: #333; }
       |    .swoop-stats { position: absolute; left: 74px; bottom: 58px; z-index: 3; font-size: 11px; color: #333; pointer-events: none; }
       |    .swoop-stats table { border-collapse: collapse; background: rgba(255,255,255,0.94); border-radius: 6px; box-shadow: 0 1px 4px rgba(0,0,0,0.18); }
       |    .swoop-stats th { font-weight: 600; color: #666; text-align: right; padding: 3px 7px; border-bottom: 1px solid #e6e6e6; }
       |    .swoop-stats th:first-child { text-align: left; }
       |    .swoop-stats td { padding: 2px 7px; text-align: right; font-variant-numeric: tabular-nums; }
       |    .swoop-stats td:first-child { text-align: left; }
       |    .swoop-stat-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 5px; }
       |    #swoop-modes { display: flex; gap: 6px; margin: 6px 0 16px 8px; }
       |    .card { background: white; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); max-width: 760px; overflow: hidden; }
       |    .card h3 { margin: 0; padding: 12px 18px; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #555; background: #fafafa; border-bottom: 1px solid #eee; }
       |    .card table { width: 100%; border-collapse: collapse; font-size: 13px; }
       |    .card th { padding: 8px 18px; text-align: right; font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; color: #888; background: #fff; border-bottom: 1px solid #eee; }
       |    .card td { padding: 9px 18px; text-align: right; color: #333; border-bottom: 1px solid #f4f4f4; font-variant-numeric: tabular-nums; }
       |    .card tr:last-child td { border-bottom: none; }
       |    .card th:first-child, .card td:first-child { text-align: left; }
       |    .card tbody tr:hover td { background: #f5f9fd; }
       |    .card td.muted { color: #aaa; font-style: italic; }
       |    .tab-panel .card { max-width: none; }
       |    #tab-settings .card { max-width: 420px; margin-bottom: 12px; }
       |    #data-card { margin-top: 12px; display: flex; flex-direction: column; }
       |    #data-card h3 { flex: none; }
       |    #flight-stages { margin-top: 8px; }
       |    #data-columns { display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 10px 18px; border-bottom: 1px solid #eee; font-size: 12px; color: #444; }
       |    #data-columns label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
       |    #data-columns label.data-column-fixed { color: #999; cursor: default; }
       |    #data-table-wrap { flex: 1 1 auto; min-height: 0; overflow: auto; }
       |    #data-pills { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 18px; border-bottom: 1px solid #eee; flex: none; }
       |    .data-pill { border: none; border-radius: 11px; padding: 3px 10px; font-size: 11px; font-weight: 700; color: #fff; cursor: pointer; letter-spacing: 0.02em; }
       |    .data-pill:hover { filter: brightness(1.1); }
       |    .data-table { font-size: 12px; }
       |    .data-table th, .data-table td { padding: 4px 12px; }
       |    .data-table thead th { position: sticky; top: 0; background: #fff; z-index: 1; }
       |    .data-table tr.row-jump td, .data-table tr.row-swoop td { background: var(--event-bg, #eef6ec); }
       |    .data-table tr.row-focus td { box-shadow: inset 0 0 0 2px rgba(31, 119, 180, 0.85); }
       |    .event-tag { display: inline-block; padding: 1px 7px; border-radius: 9px; font-size: 11px; font-weight: 700; letter-spacing: 0.02em; color: #fff; background: #889; }
       |    .setting-rows { display: flex; flex-direction: column; gap: 10px; padding: 14px 18px; }
       |    .setting-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #333; cursor: pointer; }
       |    .setting-row span:first-child { min-width: 120px; }
       |    #toolbar { display: flex; align-items: center; gap: 16px; margin-bottom: 8px; }
       |    #toolbar label { font-size: 13px; color: #333; display: flex; align-items: center; gap: 4px; }
       |    #toolbar select { font-size: 13px; font-family: inherit; }
       |    .pill { display: inline-block; padding: 4px 12px; border: none; border-radius: 12px; color: white; font-size: 13px; cursor: pointer; font-family: inherit; }
       |    .mode-z { background: #93b7d4; }
       |    .mode-z.active { background: #1f77b4; }
       |    .mode-m { background: #f5c08a; }
       |    .mode-m.active { background: #ff7f0e; }
       |    .set { background: #7f8c8d; }
       |    .set.armed { background: #c0392b; }
       |    #chart { width: 100%; background: white; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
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
       |    <nav id="tabs">
       |      <button class="tab active" data-tab="flight">Flight Data</button>
       |      <button class="tab" data-tab="maps">Maps</button>
       |      <button class="tab" data-tab="swoop">Swoop</button>
       |      <button class="tab" data-tab="wind">Wind</button>
       |      <button class="tab" data-tab="data">Data</button>
       |      <button class="tab" data-tab="settings">Settings</button>
       |    </nav>
       |    <h1>Flight Analysis - ${fileName}</h1>
       |  </div>
       |  <section id="tab-flight" class="tab-panel active">
       |  <div id="toolbar">
       |    <button id="pill-zoom" class="pill mode-z">Zoom (Z)</button>
       |    <button id="pill-measure" class="pill mode-m">Measure (M)</button>
       |    <button id="pill-exit" class="pill set">Set Exit time (X)</button>
       |    <button id="pill-ground" class="pill set">Set Ground (N)</button>
       |    <label><input type="checkbox" id="tooltip-toggle" checked> Tooltip</label>
       |  </div>
       |  <div id="chart"></div>
       |  <div id="flight-stages">
       |${ChartInfoTables.stagesTableJs(state.stages)}
       |  </div>
       |  </section>
       |  <section id="tab-maps" class="tab-panel">
       |${mapBody}
       |  </section>
       |  <section id="tab-swoop" class="tab-panel">
       |${swoopPlots(swoopJson.isDefined)}
       |${swoopContent(swoop)}
       |  </section>
       |  <section id="tab-wind" class="tab-panel"><p class="placeholder">No wind content yet.</p></section>
       |  <section id="tab-data" class="tab-panel">
       |    <div class="card" id="data-card">
       |      <h3>Flight Data</h3>
       |      <div id="data-columns"></div>
       |      <div id="data-pills"></div>
       |      <div id="data-table-wrap"></div>
       |    </div>
       |  </section>
       |  <section id="tab-settings" class="tab-panel">
       |    <div class="card">
       |      <h3>Points</h3>
       |      <div class="setting-rows">
       |        <label class="setting-row"><input type="checkbox" id="points-toggle" checked> <span>Show jump points</span></label>
       |        <label class="setting-row"><input type="checkbox" id="swoop-points-toggle" checked> <span>Show swoop points</span></label>
       |      </div>
       |    </div>
       |    <div class="card">
       |      <h3>Unit of measure</h3>
       |      <div class="setting-rows">
       |        <label class="setting-row"><span>Height</span><select id="unit-height"><option value="m">m</option><option value="ft">ft</option></select></label>
       |        <label class="setting-row"><span>Speed</span><select id="unit-speed"><option value="m/s">m/s</option><option value="km/h">km/h</option><option value="mph">mph</option></select></label>
       |      </div>
       |    </div>
       |  </section>
       |  <script>
       |    (function () {
       |      var tabs = document.querySelectorAll('.tab');
       |      tabs.forEach(function (tab) {
       |        tab.addEventListener('click', function () {
       |          tabs.forEach(function (other) { other.classList.toggle('active', other === tab); });
       |          document.querySelectorAll('.tab-panel').forEach(function (panel) {
       |            panel.classList.toggle('active', panel.id === 'tab-' + tab.dataset.tab);
       |          });
       |          tab.blur();
       |          if (tab.dataset.tab === 'maps' && window.showTrackMap) { window.showTrackMap(); }
       |          if (tab.dataset.tab === 'swoop' && window.showSwoopPlots) { window.showSwoopPlots(); }
       |          if (tab.dataset.tab === 'data' && window.showDataTable) { window.showDataTable(); }
       |          if (typeof window.syncTableUnits === 'function') { window.syncTableUnits(); }
       |          window.dispatchEvent(new Event('resize'));
       |        });
       |      });
       |    })();
       |  </script>
       |  <script>__ECHARTS__</script>
       |  <script>__LEAFLET__</script>
       |  <script>__CHART_INIT__</script>
       |  <script>__MAP_INIT__</script>
       |  <script>__SWOOP_PLOTS__</script>
       |  <script>__DATA_TABLE__</script>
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
       |    var optionGz = "${ChartPayload.gzipBase64(ChartPayload.roundNumbers(ChartOption.option(state, metrics, swoop)).noSpaces)}";
       |    (async function () {
       |      try {
       |        var bytes = Uint8Array.from(atob(optionGz), function (c) { return c.charCodeAt(0); });
       |        var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
       |        var option = JSON.parse(await new Response(stream).text());
       |        var chartTimes = option.times || [];
       |        delete option.times;
       |        initChart(option);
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
      .replace("__CHART_INIT__", chartInitJs)
      .replace("__MAP_INIT__", if mapJson.isEmpty then "" else mapInitJs)
      .replace("__SWOOP_PLOTS__", if swoopJson.isEmpty then "" else swoopPlotsJs)
      .replace("__DATA_TABLE__", dataTableJs)

}
