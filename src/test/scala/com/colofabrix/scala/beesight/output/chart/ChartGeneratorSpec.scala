package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.config.{ Altitude, Angle, Speed }
import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.model.AirData
import io.circe.Json
import io.circe.syntax.*
import java.time.{ Duration, Instant }
import org.scalatest.freespec.AnyFreeSpec
import org.scalatest.matchers.should.Matchers

class ChartGeneratorSpec extends AnyFreeSpec with Matchers {

  private val at    = Instant.parse("2026-01-15T10:00:00Z")
  private val point = EventPoint(0, 1200.0, at, GeoVector(0.0, 0.0, 40.0))

  private val events =
    FlightEvents(
      takeoff = Some(point.copy(index = 0)),
      freefall = Some(point.copy(index = 1, time = at.plusSeconds(1))),
      canopy = Some(point.copy(index = 2, time = at.plusSeconds(2))),
      landing = Some(point.copy(index = 2, time = at.plusSeconds(2))),
    )

  private val state =
    ChartState(
      times = Vector(at, at.plusSeconds(1), at.plusSeconds(2)),
      altitudes = Vector(1200.0, 1100.0, 1000.0),
      velDs = Vector(40.0, 42.0, 44.0),
      lats = Vector(46.100001, 46.100002, 46.100003),
      lons = Vector(7.200001, 7.200002, 7.200003),
      stages = events,
    )

  private val metrics = Vector(metricAt(0), metricAt(1), metricAt(2))

  private val swoop =
    SwoopData(
      turnInitiation = point.copy(index = 1, time = at.plusSeconds(1)),
      rolloutStart = point.copy(index = 2, time = at.plusSeconds(2)),
      maxVerticalSpeed = SpeedAtAltitude(3, Speed(60.0), Altitude(1800.0)),
      maxTotalSpeed = SpeedAtAltitude(4, Speed(75.0), Altitude(1500.0)),
      maxHorizontalSpeed = SpeedAtAltitude(5, Speed(30.0), Altitude(900.0)),
      degreesOfRotation = Angle(315.0),
      turnDirection = TurnDirection.Right,
      timeToExecuteTurn = Duration.ofMillis(3750),
      ground = Altitude(100.0),
      patternEntry = point.copy(index = 1, time = at.plusSeconds(1)),
      divePoint = point.copy(index = 2, time = at.plusSeconds(2)),
      stop = point.copy(index = 2, time = at.plusSeconds(2)),
      bottomOfTurn = point.copy(index = 2, time = at.plusSeconds(2)),
    )

  private val cutState =
    ChartState(
      times = Vector(at.plusSeconds(100), at.plusSeconds(101), at.plusSeconds(102)),
      altitudes = Vector(1000.0, 990.0, 980.0),
      velDs = Vector(40.0, 42.0, 44.0),
      lats = Vector(46.200001, 46.200002, 46.200003),
      lons = Vector(7.300001, 7.300002, 7.300003),
      stages = FlightEvents(
        takeoff = Some(point.copy(index = 1000, time = at.plusSeconds(100))),
        freefall = Some(point.copy(index = 4072, time = at.plusSeconds(101))),
        canopy = Some(point.copy(index = 4103, time = at.plusSeconds(101))),
        landing = Some(point.copy(index = 5148, time = at.plusSeconds(102))),
      ),
    )
  private val cutSwoop =
    swoop.copy(
      patternEntry = point.copy(index = 4000, time = at.plusSeconds(101)),
      divePoint = point.copy(index = 4500, time = at.plusSeconds(102)),
    )

  private val palette =
    List(
      "rgb(31, 119, 180)",
      "rgb(255, 127, 14)",
      "rgb(44, 160, 44)",
      "rgb(214, 39, 40)",
      "rgb(148, 103, 189)",
      "rgb(140, 86, 75)",
      "rgb(227, 119, 194)",
      "rgb(127, 127, 127)",
      "rgb(188, 189, 34)",
      "rgb(23, 190, 207)",
      "rgb(102, 51, 153)",
      "rgb(255, 215, 0)",
      "rgb(0, 128, 128)",
      "rgb(204, 102, 119)",
      "rgb(102, 204, 238)",
    )

  private val metricNames: List[(String, Int, String)] =
    List(
      ("altitude", 0, "rgb(31, 119, 180)"),
      ("verticalSpeed", 1, "rgb(255, 127, 14)"),
      ("horizontalSpeed", 2, "rgb(44, 160, 44)"),
      ("totalSpeed", 3, "rgb(214, 39, 40)"),
      ("course", 4, "rgb(148, 103, 189)"),
      ("courseRate", 5, "rgb(140, 86, 75)"),
      ("glideRatio", 6, "rgb(227, 119, 194)"),
      ("liftCoefficient", 7, "rgb(127, 127, 127)"),
      ("dragCoefficient", 8, "rgb(188, 189, 34)"),
      ("diveAngle", 9, "rgb(23, 190, 207)"),
      ("diveRate", 10, "rgb(102, 51, 153)"),
      ("turnRate", 11, "rgb(255, 215, 0)"),
      ("accelerationH", 12, "rgb(0, 128, 128)"),
      ("accelerationV", 13, "rgb(204, 102, 119)"),
      ("totalEnergy", 14, "rgb(102, 204, 238)"),
    )

  private val basicNames: List[(String, Int, String)] =
    List(
      ("altitude", 0, "rgb(31, 119, 180)"),
      ("verticalSpeed", 1, "rgb(255, 127, 14)"),
    )

  "ChartOption option" - {

    "renders every metric trace as a line series" in {
      val expected = configsOf(metricNames)

      val option = ChartOption.option(state, Some(metrics), None)
      val actual = seriesOf(option).map(configOf)

      actual shouldBe expected
    }

    "renders only the basic traces when metrics are missing" in {
      val expected = configsOf(basicNames)

      val option = ChartOption.option(state, None, None)
      val actual = seriesOf(option).map(configOf)

      actual shouldBe expected
    }

    "selects only the minimal set of traces on load" in {
      val expectedFull  = legendOf(metricNames.map(_._1), metricNames.take(2).map(_._1))
      val expectedBasic = legendOf(basicNames.map(_._1), basicNames.map(_._1))

      val full  = field(ChartOption.option(state, Some(metrics), None), "legend")
      val basic = field(ChartOption.option(state, None, None), "legend")

      full shouldBe expectedFull
      basic shouldBe expectedBasic
    }

    "keeps the core option shape" in {
      val xMax = 2.0 + math.max(2.0 * 0.02, 0.1)
      val acc  = metricAt(0).acceleration
      val traceBounds =
        List(
          boundsOf(Vector(1200.5, 1199.5, 1198.5)),
          boundsOf(Vector.fill(3)(40.0)),
          boundsOf(Vector.fill(3)(30.0)),
          boundsOf(Vector.fill(3)(50.0)),
          boundsOf(Vector.fill(3)(315.0)),
          boundsOf(Vector.fill(3)(12.5)),
          boundsOf(Vector.fill(3)(0.75)),
          boundsOf(Vector.fill(3)(0.4)),
          boundsOf(Vector.fill(3)(0.1)),
          boundsOf(Vector(45.0)),
          boundsOf(Vector(-3.5)),
          boundsOf(Vector(90.0)),
          boundsOf(Vector(acc.horizontal)),
          boundsOf(Vector(acc.vertical)),
          boundsOf(Vector(2500.0)),
        )
      val traceUnits =
        List(
          "m",
          "m/s",
          "m/s",
          "m/s",
          "deg",
          "deg/s",
          "ratio / coeff",
          "ratio / coeff",
          "ratio / coeff",
          "deg",
          "deg/s",
          "deg/s",
          "m/s²",
          "m/s²",
          "J/kg",
        )
      val traceOn = List(true, true) ++ List.fill(13)(false)
      val expected =
        Json.obj(
          "animation" -> Json.False,
          "tooltip" -> Json.obj(
            "trigger"      -> "axis".asJson,
            "axisPointer"  -> Json.obj("type" -> "cross".asJson, "label" -> Json.obj("show" -> Json.False)),
            "extraCssText" -> "font-size: 11px; padding: 4px 8px;".asJson,
          ),
          "aria" -> Json.obj(
            "enabled" -> Json.True,
          ),
          "grid" -> Json.obj(
            "left"         -> 120.asJson,
            "right"        -> 30.asJson,
            "top"          -> 64.asJson,
            "bottom"       -> 50.asJson,
            "containLabel" -> Json.False,
          ),
          "toolbox" -> Json.obj("show" -> Json.False),
          "xAxis" -> Json.arr(
            Json.obj(
              "type"        -> "value".asJson,
              "min"         -> 0.0.asJson,
              "max"         -> xMax.asJson,
              "axisLabel"   -> Json.obj("show" -> Json.False),
              "axisTick"    -> Json.obj("show" -> Json.False),
              "axisPointer" -> Json.obj("label" -> Json.obj("show" -> Json.False)),
            ),
            Json.obj(
              "type"         -> "value".asJson,
              "position"     -> "bottom".asJson,
              "nameLocation" -> "middle".asJson,
              "nameGap"      -> 24.asJson,
              "min"          -> 0.0.asJson,
              "max"          -> xMax.asJson,
              "axisLabel"    -> Json.obj("color" -> "#555".asJson, "showMinLabel" -> Json.False),
              "axisTick"     -> Json.obj("show" -> Json.False),
              "axisPointer"  -> Json.obj("label" -> Json.obj("show" -> Json.False)),
            ),
          ),
          "yAxis" -> Json.arr(
            traceUnits
              .zip(traceBounds)
              .zip(traceOn)
              .zip(palette)
              .map { case (((unit, bound), on), color) => traceAxis(unit, bound, on, color) }*,
          ),
          "dataZoom" -> Json.arr(
            Json.obj(
              "type"             -> "inside".asJson,
              "xAxisIndex"       -> Json.arr(0.asJson, 1.asJson),
              "moveOnMouseMove"  -> Json.False,
              "moveOnMouseWheel" -> "shift".asJson,
            ),
          ),
          "brush" -> Json.obj(
            "xAxisIndex"    -> Json.arr(0.asJson),
            "brushMode"     -> "single".asJson,
            "transformable" -> Json.False,
            "brushStyle" -> Json.obj(
              "color"       -> "rgba(85, 85, 85, 0.08)".asJson,
              "borderColor" -> "#555".asJson,
              "borderWidth" -> 1.asJson,
            ),
          ),
        )

      val option = ChartOption.option(state, Some(metrics), None)
      val actual =
        option
          .asObject
          .map(_.remove("series").remove("legend").remove("times").asJson)
          .getOrElse(Json.Null)

      actual shouldBe expected
    }

    "carries the absolute timestamp of every sample" in {
      val expected = List("2026-01-15T10:00:00Z", "2026-01-15T10:00:01Z", "2026-01-15T10:00:02Z")

      val option = ChartOption.option(state, Some(metrics), None)
      val actual =
        option
          .hcursor
          .downField("times")
          .as[List[String]]
          .getOrElse(Nil)

      actual shouldBe expected
    }

    "keeps the speed data as coordinate pairs" in {
      val expected = List(List(0.0, 40.0), List(1.0, 40.0), List(2.0, 40.0))

      val option = ChartOption.option(state, Some(metrics), None)
      val actual =
        seriesOf(option)(1)
          .hcursor
          .downField("data")
          .as[List[List[Double]]]
          .getOrElse(Nil)

      actual shouldBe expected
    }

    "marks the detected jump events on the altitude profile" in {
      val expected =
        List(
          ("takeoff", 0.0, 1200.5),
          ("exit", 1.0, 1199.5),
          ("canopy", 2.0, 1198.5),
          ("landing", 2.0, 1198.5),
        )

      val option = ChartOption.option(state, Some(metrics), None)
      val actual = markersOf(option)

      actual shouldBe expected
      option.noSpaces should include("\"position\":\"bottom\"")
    }

    "marks the swoop points when the swoop analysis is available" in {
      val expected =
        List(
          ("takeoff", 0.0, 1200.5),
          ("exit", 1.0, 1199.5),
          ("turnInitiation", 1.0, 1199.5),
          ("canopy", 2.0, 1198.5),
          ("landing", 2.0, 1198.5),
          ("divePoint", 2.0, 1198.5),
          ("rolloutStart", 2.0, 1198.5),
          ("bottomOfTurn", 2.0, 1198.5),
        )

      val option = ChartOption.option(state, Some(metrics), Some(swoop))
      val actual = markersOf(option)

      actual shouldBe expected
    }

    "keeps axis text legible for every trace colour" in {
      val input    = List("rgb(31, 119, 180)", "rgb(255, 215, 0)", "rgb(23, 190, 207)", "rgb(140, 86, 75)")
      val expected = List("rgb(31, 119, 180)", "rgb(133, 112, 0)", "rgb(16, 129, 141)", "rgb(140, 86, 75)")

      val actual = input.map(ChartStyle.axisTextColor)

      actual shouldBe expected
    }

    "plots the retained window when the metrics cover a trimmed stream" in {
      val rows     = (0 until 100).toVector.map(i => metricAt(i).copy(altitude = 1000.0 - i))
      val cutRows  = rows.slice(20, 100)
      val cutTimes = cutRows.map(_.time)
      val landing  = EventPoint(99, rows(99).altitude, rows(99).time, GeoVector(0.0, 0.0, 0.0))
      val cutState =
        ChartState(
          times = cutTimes,
          altitudes = cutRows.map(_.altitude),
          velDs = cutRows.map(_.verticalSpeed),
          lats = Vector.fill(80)(46.1),
          lons = Vector.fill(80)(7.2),
          stages = FlightEvents(takeoff = None, freefall = None, canopy = None, landing = Some(landing)),
        )
      val expected = 1000.0 - 99

      val option  = ChartOption.option(cutState, ChartGenerator.alignMetrics(Some(rows), cutTimes), None)
      val landingY = markersOf(option).collectFirst { case ("landing", _, y) => y }

      landingY shouldBe Some(expected)
    }

    "gives every marker its own colour" in {
      val option = ChartOption.option(state, Some(metrics), Some(swoop))
      val colors = markerColorsOf(option)

      colors shouldBe colors.distinct
      colors.size shouldBe 8
    }

    "omits the swoop points when no swoop is detected" in {
      val expected = List("takeoff", "exit", "canopy", "landing")

      val option = ChartOption.option(state, Some(metrics), None)
      val actual = markersOf(option).map(_._1)

      actual shouldBe expected
    }

    "groups the markers into jump and swoop points" in {
      val expected =
        Map(
          "takeoff"         -> List("jump"),
          "exit"            -> List("jump"),
          "canopy"          -> List("jump"),
          "landing"         -> List("jump", "swoop"),
          "divePoint"       -> List("swoop"),
          "turnInitiation"  -> List("swoop"),
          "rolloutStart"    -> List("swoop"),
          "bottomOfTurn"    -> List("swoop"),
        )

      val option = ChartOption.option(state, Some(metrics), Some(swoop))
      val actual = groupsOf(option)

      actual shouldBe expected
    }

    "omits the stop point because it duplicates the landing" in {
      val option = ChartOption.option(state, Some(metrics), Some(swoop))
      val actual = markersOf(option).map(_._1)

      actual should not contain "stop"
      actual.count(_ == "landing") shouldBe 1
    }

    "omits the pattern entry marker from the chart" in {
      val option = ChartOption.option(state, Some(metrics), Some(swoop))
      val actual = markersOf(option).map(_._1)

      actual should not contain "patternEntry"
    }

    "keeps visible wording out of the payloads" in {
      val option    = ChartOption.option(state, Some(metrics), Some(swoop))
      val info      = ChartInfoPayload.json(state, Some(swoop))
      val map       = ChartMap.payloadJson(state, Some(swoop)).getOrElse(Json.Null)
      val forbidden = List("Takeoff", "Time from exit", "Traces of altitude", "Altitude (m)", "Vertical speed (m/s)", "\"text\"", "\"direction\":\"Right\"")

      forbidden.foreach { phrase =>
        option.noSpaces should not include phrase
        info.noSpaces should not include phrase
        map.noSpaces should not include phrase
      }
    }

    "locates markers by timestamp when the data is cut" in {
      val expected =
        List(
          ("turnInitiation", -99.0, 1300.0),
          ("rolloutStart", -98.0, 1300.0),
          ("bottomOfTurn", -98.0, 1300.0),
          ("takeoff", 0.0, 1000.0),
          ("exit", 1.0, 990.0),
          ("canopy", 1.0, 990.0),
          ("landing", 2.0, 980.0),
          ("divePoint", 2.0, 980.0),
        )

      val option = ChartOption.option(cutState, None, Some(cutSwoop))
      val actual = markersOf(option)

      actual shouldBe expected
    }

  }

  "ChartHtml page" - {

    "inlines the chart library and the interaction script" in {
      val page = pageOf(state, Some(metrics), None)

      List(
        "Licensed to the Apache Software Foundation",
        "function initChart(option)",
        "initChart(option);",
        "function compact(value)",
        "function applyAxes()",
        "axisSignificantDigits = 4",
        "var chartDefaults = ",
        "var optionGz = ",
      ).foreach(fragment => page should include(fragment))
    }

    "works offline without any cdn reference" in {
      val page = pageOf(state, Some(metrics), None)

      page.toLowerCase should not include "cdn."
      page.toLowerCase should not include "plotly"
    }

    "renders the chart, toolbar and info containers inside the flight tab" in {
      val page = pageOf(state, Some(metrics), None)

      List(
        "id=\"chart\"",
        "id=\"pill-zoom\"",
        "id=\"pill-measure\"",
        "id=\"pill-exit\"",
        "id=\"pill-ground\"",
        "<input type=\"checkbox\" id=\"points-toggle\" checked>",
        "<input type=\"checkbox\" id=\"swoop-points-toggle\" checked>",
        "id=\"unit-height\"",
        "id=\"unit-speed\"",
        "<button class=\"tab active\" id=\"tabbtn-flight\" data-tab=\"flight\" role=\"tab\" aria-controls=\"tab-flight\" aria-selected=\"true\">Timeline</button>",
        "<button class=\"tab\" id=\"tabbtn-maps\" data-tab=\"maps\" role=\"tab\" aria-controls=\"tab-maps\" aria-selected=\"false\">Maps</button>",
        "<button class=\"tab\" id=\"tabbtn-swoop\" data-tab=\"swoop\" role=\"tab\" aria-controls=\"tab-swoop\" aria-selected=\"false\" disabled>Swoop</button>",
        "<button class=\"tab\" id=\"tabbtn-wind\" data-tab=\"wind\" role=\"tab\" aria-controls=\"tab-wind\" aria-selected=\"false\">Wind</button>",
        "<button class=\"tab\" id=\"tabbtn-data\" data-tab=\"data\" role=\"tab\" aria-controls=\"tab-data\" aria-selected=\"false\">Data</button>",
        "<button class=\"tab\" id=\"tabbtn-stats\" data-tab=\"stats\" role=\"tab\" aria-controls=\"tab-stats\" aria-selected=\"false\">Stats</button>",
        "<button class=\"tab\" id=\"tabbtn-settings\" data-tab=\"settings\" role=\"tab\" aria-controls=\"tab-settings\" aria-selected=\"false\">Settings</button>",
        "<section id=\"tab-flight\" class=\"tab-panel active\" role=\"tabpanel\" aria-labelledby=\"tabbtn-flight\">",
        "<section id=\"tab-maps\" class=\"tab-panel\" role=\"tabpanel\" aria-labelledby=\"tabbtn-maps\">",
        "<section id=\"tab-swoop\" class=\"tab-panel\" role=\"tabpanel\" aria-labelledby=\"tabbtn-swoop\">",
        "<section id=\"tab-wind\" class=\"tab-panel\" role=\"tabpanel\" aria-labelledby=\"tabbtn-wind\">",
        "<section id=\"tab-data\" class=\"tab-panel\" role=\"tabpanel\" aria-labelledby=\"tabbtn-data\">",
        "<section id=\"tab-stats\" class=\"tab-panel\" role=\"tabpanel\" aria-labelledby=\"tabbtn-stats\">",
        "<section id=\"tab-settings\" class=\"tab-panel\" role=\"tabpanel\" aria-labelledby=\"tabbtn-settings\">",
        "<nav id=\"tabs\" role=\"tablist\" aria-label=\"Report sections\">",
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
      )
      .foreach(container => page should include(container))
      page should include("location.hash")
      page should include("id=\"stats-vital\"")
      page should include("id=\"stats-stages\"")
      page should include("id=\"stats-swoop\"")
      page should include("Vital stats")

      val panel = page.slice(page.indexOf("<section id=\"tab-flight\""), page.indexOf("\n  </section>"))
      List("id=\"toolbar\"", "id=\"timeline-sections\"", "id=\"chart\"").foreach(container => panel should include(container))
      panel should not include "class=\"info\""
      List("points-toggle", "swoop-points-toggle", "unit-height", "unit-speed", "lock-timelines").foreach(
        moved =>
          panel should not include s"id=\"$moved\"",
      )
      val settings = panelOf(page, "settings")
      List("points-toggle", "swoop-points-toggle", "unit-height", "unit-speed", "lock-timelines").foreach(
        control =>
          settings should include(s"id=\"$control\""),
      )
      settings should include("Lock timelines")
      settings should include("Show jump points")
      settings should include("Show swoop points")
      page should include("Detected Flight Stages")
      List("maps", "wind").foreach(name => panelOf(page, name) should not include "id=\"chart\"")
      panelOf(page, "wind") should include("id=\"wind-card\"")
      panelOf(page, "maps") should include("id=\"map\"")
      page.indexOf("<div id=\"header\">") should be < page.indexOf("<h1>")
    }

    "renders the drag polar tab and inlines its script" in {
      val page = pageOf(state, Some(metrics), None)

      List(
        "id=\"tab-polar\"",
        "id=\"polar-chart\"",
        "function initPolar",
      ).foreach(fragment => page should include(fragment))
    }

    "renders the scoring panels and inlines the scoring script" in {
      val page = pageOf(state, Some(metrics), None)

      List(
        "id=\"scoring-card\"",
        "id=\"scoring-top\"",
        "id=\"scoring-bottom\"",
        "id=\"scoring-preset-fai\"",
        "id=\"flare-card\"",
        "id=\"flare-cutoff\"",
        "function initScoring",
        "var positionsGz = ",
      ).foreach(fragment => page should include(fragment))
    }

    "disables the drag polar tab when the file carries no metrics" in {
      val page = pageOf(state, None, None)

      page should include(
        "<button class=\"tab\" id=\"tabbtn-polar\" data-tab=\"polar\" role=\"tab\" aria-controls=\"tab-polar\" aria-selected=\"false\" disabled>Aerodynamics</button>",
      )
    }

    "titles the page with the charted file" in {
      val page = pageOf(state, Some(metrics), None)

      List(
        "<title>Beesight · flysight_sample.csv</title>",
        "class=\"brand\"",
        "<span class=\"brand-logo\" aria-hidden=\"true\"><svg",
        "<span class=\"brand\">Beesight</span>",
        "<span id=\"file-name\" title=\"flysight_sample.csv\">flysight_sample.csv</span>",
      )
      .foreach(fragment => page should include(fragment))
    }

    "keeps the flight stages in the Stats tab and the raw table in the Data tab" in {
      val page   = pageOf(state, Some(metrics), Some(swoop))
      val flight = panelOf(page, "flight")
      val stats  = panelOf(page, "stats")
      val data   = panelOf(page, "data")

      flight should not include "Detected Flight Stages"
      flight should not include "id=\"flight-stages\""
      flight should not include "Swoop Analysis"
      List(
        "Detected Flight Stages",
        "<th>Altitude (<span class=\"unit-height-label\">m</span>)</th>",
        "<tr><td>Takeoff</td>",
        "Deployment height (AGL)",
        "Vital stats",
      ).foreach(fragment => stats should include(fragment))

      data should not include "Detected Flight Stages"
      data should include("id=\"data-card\"")
      page should not include "<li>"
      List(
        "id=\"data-columns\"",
        "id=\"data-pills\"",
        "id=\"data-table-wrap\"",
        "function initDataTab",
        "window.showDataTable",
      ).foreach(
        fragment =>
          page should include(fragment),
      )
      val tableJs =
        Option(getClass.getResourceAsStream("/chart/js/data-table.js"))
          .map(stream => scala.io.Source.fromInputStream(stream).mkString)
          .getOrElse(fail("chart/data-table.js resource missing"))
      tableJs should include("data-pill")
      tableJs should include("scrollIntoView")
    }

    "renders the swoop table in the Swoop tab" in {
      val page       = pageOf(state, Some(metrics), Some(swoop))
      val swoopPanel = panelOf(page, "swoop")

      List(
        "Swoop Analysis",
        "data-swoop=\"patternEntry\"",
        "data-swoop=\"rotation\"",
        "class=\"card\"",
      ).foreach(fragment => swoopPanel should include(fragment))
      swoopPanel should not include "Detected Flight Stages"
      List(
        "\"patternEntry\":{\"index\":1,\"altitude\":1200",
        "\"rotation\":315",
        "\"direction\":\"right\"",
      ).foreach(fragment => page should include(fragment))
    }

    "keeps the Swoop tab readable when nothing was detected" in {
      val page = panelOf(pageOf(state, Some(metrics), None), "swoop")

      page should include("No swoop detected for this flight.")
      page should not include "<table>"
    }

    "reports the undetected stages" in {
      val empty = state.copy(stages = FlightEvents.empty)
      val page  = pageOf(empty, None, None)

      List("<td colspan=\"2\" class=\"muted\">Not detected</td>", "Takeoff", "Landing").foreach(
        fragment => page should include(fragment),
      )
    }

    "embeds the compressed option payload" in {
      val page     = pageOf(state, Some(metrics), None)
      val captured = "var optionGz = \"([A-Za-z0-9+/=]+)\"".r.findFirstMatchIn(page)

      captured.isDefined shouldBe true
      ChartPayload.gunzipBase64(captured.get.group(1)) shouldBe ChartPayload
        .roundNumbers(
          ChartOption.option(state, Some(metrics), None),
        )
        .noSpaces
    }

    "states the default exit time and ground level" in {
      val page     = pageOf(state, Some(metrics), None)
      val captured = "var chartDefaults = (\\{[^}]+\\})".r.findFirstMatchIn(page)

      captured.isDefined shouldBe true
      captured.get.group(1) shouldBe """{"exit":1.0,"ground":1198.5}"""
    }

  }

  "Swoop plots" - {

    "slices the metrics to the swoop window" in {
      val window = ChartSwoopPlots.windowOf(metrics, swoop)

      window.map(w => (w.from, w.to)) shouldBe Some((1, 2))
    }

    "carries the swoop quantities point by point" in {
      val payload = ChartSwoopPlots.payloadJson(metrics, Some(swoop), state)

      def series(field: String): List[Double] =
        payload.flatMap(_.hcursor.downField(field).as[List[Double]].toOption).getOrElse(Nil)

      List("dist", "alt", "vert", "horiz", "total", "dive", "turn", "course").foreach(
        field => series(field).size shouldBe 2,
      )
      series("alt") shouldBe List(1099.5, 1098.5)
    }

    "measures the distance from the landing point" in {
      val payload = ChartSwoopPlots.payloadJson(metrics, Some(swoop), state)
      val dist    = payload.flatMap(_.hcursor.downField("dist").as[List[Double]].toOption).getOrElse(Nil)

      dist.last shouldBe 0.0
      dist.head should be < dist.last
    }

    "measures the ground path along the landing direction" in {
      val payload = ChartSwoopPlots.payloadJson(metrics, Some(swoop), state)

      def axis(field: String): List[Double] =
        payload.flatMap(_.hcursor.downField(field).as[List[Double]].toOption).getOrElse(Nil)

      val along = axis("x")
      val side  = axis("y")

      along.last shouldBe 0.0
      side.last shouldBe 0.0
      along.head should be < along.last
    }

    "puts a straight approach on the landing axis" in {
      val straight =
        state.copy(
          lats = Vector(46.100000, 46.100010, 46.100020),
          lons = Vector(7.200000, 7.200000, 7.200000),
        )
      val payload = ChartSwoopPlots.payloadJson(metrics, Some(swoop), straight)

      val side = payload.flatMap(_.hcursor.downField("y").as[List[Double]].toOption).getOrElse(Nil)

      side.foreach(value => math.abs(value) should be < 0.5)
    }

    "turns the path with the landing direction" in {
      val flyingEast =
        state.copy(
          lats = Vector(46.100000, 46.100000, 46.100000),
          lons = Vector(7.200000, 7.200010, 7.200020),
        )
      val payload = ChartSwoopPlots.payloadJson(metrics, Some(swoop), flyingEast)

      def axis(field: String): List[Double] =
        payload.flatMap(_.hcursor.downField(field).as[List[Double]].toOption).getOrElse(Nil)

      val along = axis("x")
      val side  = axis("y")

      along.head should be < 0.0
      side.foreach(value => math.abs(value) should be < 0.5)
    }

    "is absent without a swoop" in {
      ChartSwoopPlots.payloadJson(metrics, None, state) shouldBe None
    }

    "is embedded in the Swoop tab" in {
      val page = pageOf(state, Some(metrics), Some(swoop))

      List(
        "id=\"swoop-plots\"",
        "id=\"swoop-overhead\"",
        "id=\"swoop-front\"",
        "id=\"swoop-side\"",
        "id=\"swoop-dive\"",
        "id=\"swoop-swoop\"",
        "id=\"swoop-angle\"",
        "id=\"swoop-turn\"",
        "id=\"swoop-heading\"",
        "class=\"swoop-expand\"",
        "var swoopGz = \"",
        "function initSwoopPlots",
      ).foreach(fragment => page should include(fragment))

      page.indexOf("id=\"swoop-overhead\"") should be < page.indexOf("id=\"swoop-front\"")
      page.indexOf("id=\"swoop-front\"") should be < page.indexOf("id=\"swoop-side\"")
      page.indexOf("id=\"swoop-side\"") should be < page.indexOf("id=\"swoop-dive\"")
    }

    "marks the swoop points and finds where the swoop speed starts" in {
      val payload = ChartSwoopPlots.payloadJson(metrics, Some(swoop), state)

      def marksOf(field: String): List[(Int, String)] =
        payload.flatMap(_.hcursor.downField(field).as[List[Json]].toOption).getOrElse(Nil).flatMap { item =>
          for
            i <- item.hcursor.get[Int]("i").toOption
            c <- item.hcursor.get[String]("c").toOption
          yield (i, c)
        }

      val swoopPalette =
        Set("rgb(255, 127, 14)", "rgb(227, 119, 194)", "rgb(23, 190, 207)", "rgb(188, 189, 34)", "rgb(140, 86, 75)")
      payload.flatMap(_.hcursor.downField("speedFrom").as[Int].toOption) shouldBe Some(1)
      marksOf("marks").forall((index, _) => index > 0) shouldBe true
      marksOf("marks").map((_, colour) => colour).toSet.subsetOf(swoopPalette) shouldBe true
    }

    "carries the ground path for the overhead view, with the landing at the origin" in {
      val payload = ChartSwoopPlots.payloadJson(metrics, Some(swoop), state)

      def series(field: String): List[Double] =
        payload.flatMap(_.hcursor.downField(field).as[List[Double]].toOption).getOrElse(Nil)

      series("x").size shouldBe 2
      series("y").size shouldBe 2
      series("x").last shouldBe 0.0
      series("y").last shouldBe 0.0
    }

    "is left out when there is no swoop" in {
      val page = pageOf(state, Some(metrics), None)

      page should not include "id=\"swoop-plots\""
      page should not include "var swoopGz = \""
      page should include("aria-selected=\"false\" disabled>Swoop</button>")
    }

  }

  "Chart map" - {

    "carries the track coordinates" in {
      val expected = List((46.100001, 7.200001), (46.100002, 7.200002), (46.100003, 7.200003))

      val actual = ChartMap.payloadJson(state, Some(swoop)).map(trackOf)

      actual shouldBe Some(expected)
    }

    "splits the track into the flight stages" in {
      val expected = List((0, 1, "#2ca02c"), (1, 2, "#d62728"))

      val actual = ChartMap.payloadJson(state, Some(swoop)).map(segmentsOf)

      actual shouldBe Some(expected)
    }

    "splits the swoop path into its own colours" in {
      val expected = List((1, 2, "#ff7f0e"))

      val actual = ChartMap.payloadJson(state, Some(swoop)).map(swoopOf)

      actual shouldBe Some(expected)
    }

    "drops a boundary detected out of sequence instead of drawing backwards" in {
      val outOfOrder =
        swoop.copy(
          turnInitiation = point.copy(time = at.plusSeconds(2)),
          divePoint = point.copy(time = at.plusSeconds(1)),
        )

      val actual = ChartMap.payloadJson(state, Some(outOfOrder)).map(swoopOf(_).forall((from, to, _) => to > from))

      actual shouldBe Some(true)
    }

    "keeps the swoop path empty when no swoop was detected" in {
      val actual = ChartMap.payloadJson(state, None).map(swoopOf)

      actual shouldBe Some(Nil)
    }

    "pins the detected events at their track position" in {
      val expected =
        List(
          ("takeoff", 0, "rgb(44, 160, 44)"),
          ("exit", 1, "rgb(214, 39, 40)"),
          ("canopy", 2, "rgb(148, 103, 189)"),
          ("landing", 2, "rgb(140, 86, 75)"),
          ("divePoint", 2, "rgb(255, 127, 14)"),
          ("turnInitiation", 1, "rgb(227, 119, 194)"),
          ("rolloutStart", 2, "rgb(23, 190, 207)"),
          ("bottomOfTurn", 2, "rgb(188, 189, 34)"),
        )

      val actual = ChartMap.payloadJson(state, Some(swoop)).map(eventsOf)

      actual shouldBe Some(expected)
    }

    "drops the points without a GPS fix" in {
      val gappy =
        state.copy(
          lats = Vector(0.0, 46.100002, 46.100003),
          lons = Vector(0.0, 7.200002, 7.200003),
        )

      val actual = ChartMap.payloadJson(gappy, None).map(payload => (trackOf(payload).size, segmentsOf(payload)))

      actual shouldBe Some((2, List((0, 1, "#d62728"))))
    }

    "reports the freefall to landing span used by the default map fit" in {
      val expected = List(1, 2)

      val actual =
        ChartMap.payloadJson(state, Some(swoop)).flatMap(_.hcursor.downField("flight").as[List[Int]].toOption)

      actual shouldBe Some(expected)
    }

    "reports the swoop span from the turn initiation to the stop" in {
      val expected = List(1, 2)

      val actual =
        ChartMap.payloadJson(state, Some(swoop)).flatMap(_.hcursor.downField("swoopArea").as[List[Int]].toOption)

      actual shouldBe Some(expected)
    }

    "is absent when the flight has no valid coordinates" in {
      val noGps = state.copy(lats = state.lats.map(_ => 0.0), lons = state.lons.map(_ => 0.0))

      ChartMap.payloadJson(noGps, Some(swoop)) shouldBe None
    }

    "embeds the wind correction controls in the Wind tab" in {
      val page = pageOf(state, Some(metrics), Some(swoop))

      List(
        "id=\"wind-card\"",
        "id=\"wind-stage-buttons\"",
        "spansFromChart",
        "id=\"wind-layout\"",
        "id=\"wind-alt-strip\"",
        "id=\"wind-wheel\"",
        "name=\"wind-mode\" value=\"none\" checked",
        "name=\"wind-mode\" value=\"single\"",
        "name=\"wind-mode\" value=\"layered\"",
        "id=\"wind-single-speed\"",
        "id=\"wind-single-from\"",
        "id=\"wind-layers-body\"",
        "id=\"wind-add-layer\"",
        "id=\"wind-toggle\"",
        ">Uniform wind<",
        "id=\"wind-fetch\"",
        "var windSite = ",
        "window.initWind = function",
      ).foreach(fragment => page should include(fragment))

      page.split("class=\"wind-chip\"").length - 1 shouldBe 4
    }

    "embeds the map in the Maps tab" in {
      val page = pageOf(state, Some(metrics), Some(swoop))

      List(
        "id=\"map\"",
        "id=\"map-stages\"",
        "id=\"map-swoop\"",
        "id=\"map-sections\"",
        "spansFromMap",
        "Leaflet 1.9.4",
        "var mapGz = \"",
      ).foreach(
        fragment => page should include(fragment),
      )
      page should not include "id=\"map-streets\""
      page should include("World_Boundaries_and_Places")
      page should include("World_Imagery")
    }

    "decodes the embedded map payload" in {
      val page     = pageOf(state, Some(metrics), Some(swoop))
      val captured = "var mapGz = \"([A-Za-z0-9+/=]+)\"".r.findFirstMatchIn(page)

      captured.isDefined shouldBe true
      ChartPayload.gunzipBase64(captured.get.group(1)) shouldBe ChartMap.payloadJson(state, Some(swoop)).get.noSpaces
      captured.get.group(1).length should be < 60000
    }

    "skips the map when the flight has no coordinates" in {
      val noGps = state.copy(lats = state.lats.map(_ => 0.0), lons = state.lons.map(_ => 0.0))
      val page  = pageOf(noGps, Some(metrics), None)

      page should include("No GPS track in this file.")
      page should not include "id=\"map\""
      page should not include "Leaflet 1.9.4"
      page should not include "var mapGz = \""
    }

  }

  private def pageOf[A](state: ChartState[A], metrics: Option[Vector[FlightMetric]], swoop: Option[SwoopData]): String =
    ChartHtml.build(state, metrics, swoop, AirData(None, Some(90.0), Some(2.0), 4), "flysight_sample.csv")

  private def panelOf(page: String, name: String): String =
    val start = page.indexOf(s"<section id=\"tab-$name\"")
    page.slice(start, page.indexOf("</section>", start))

  private def trackOf(payload: Json): List[(Double, Double)] =
    payload
      .hcursor
      .downField("track")
      .as[List[(Double, Double)]]
      .getOrElse(Nil)

  private def segmentsOf(payload: Json): List[(Int, Int, String)] =
    pairsOf(payload, "segments")

  private def swoopOf(payload: Json): List[(Int, Int, String)] =
    pairsOf(payload, "swoop")

  private def pairsOf(payload: Json, field: String): List[(Int, Int, String)] =
    payload
      .hcursor
      .downField(field)
      .as[List[Json]]
      .getOrElse(Nil)
      .map(
        segment =>
          (
            segment.hcursor.get[Int]("a").getOrElse(-1),
            segment.hcursor.get[Int]("b").getOrElse(-1),
            segment.hcursor.get[String]("c").getOrElse(""),
          ),
      )

  private def eventsOf(payload: Json): List[(String, Int, String)] =
    payload
      .hcursor
      .downField("events")
      .as[List[Json]]
      .getOrElse(Nil)
      .map(
        event =>
          (
            event.hcursor.get[String]("id").getOrElse(""),
            event.hcursor.get[Int]("i").getOrElse(-1),
            event.hcursor.get[String]("c").getOrElse(""),
          ),
      )

  private def boundsOf(values: Vector[Double]): (Double, Double) =
    val pad = math.max((values.max - values.min) * 0.02, 0.1)
    (values.min - pad, values.max + pad)

  private def traceAxis(unit: String, bound: (Double, Double), on: Boolean, color: String): Json =
    Json.obj(
      "type"          -> "value".asJson,
      "name"          -> unit.asJson,
      "nameLocation"  -> "start".asJson,
      "position"      -> "left".asJson,
      "offset"        -> 0.asJson,
      "show"          -> on.asJson,
      "min"           -> bound._1.asJson,
      "max"           -> bound._2.asJson,
      "axisLine"      -> Json.obj("onZero" -> Json.False, "lineStyle" -> Json.obj("color" -> color.asJson)),
      "axisLabel"     -> Json.obj("color" -> ChartStyle.axisTextColor(color).asJson),
      "axisTick"      -> Json.obj("show" -> Json.False),
      "axisPointer"   -> Json.obj("label" -> Json.obj("show" -> Json.False)),
      "nameTextStyle" -> Json.obj("color" -> ChartStyle.axisTextColor(color).asJson, "fontSize" -> 10.asJson),
      "splitLine"     -> Json.obj("show" -> Json.False),
    )

  private def field(option: Json, name: String): Json =
    option
      .hcursor
      .downField(name)
      .focus
      .getOrElse(Json.Null)

  private def seriesOf(option: Json): List[Json] =
    option
      .hcursor
      .downField("series")
      .as[List[Json]]
      .getOrElse(Nil)

  private def configsOf(names: List[(String, Int, String)]): List[(String, Int, String)] =
    names

  private def configOf(series: Json): (String, Int, String) =
    (
      series.hcursor.get[String]("name").getOrElse(""),
      series.hcursor.get[Int]("yAxisIndex").getOrElse(-1),
      series.hcursor.downField("lineStyle").get[String]("color").getOrElse(""),
    )

  private def markersOf(option: Json): List[(String, Double, Double)] =
    seriesOf(option)
      .flatMap(series => series.hcursor.downField("data").as[List[Json]].getOrElse(Nil))
      .collect { case marker if marker.isObject => marker }
      .map { marker =>
        val value =
          marker
            .hcursor
            .downField("value")
            .as[List[Double]]
            .getOrElse(Nil)
        (marker.hcursor.get[String]("id").getOrElse(""), value(0), value(1))
      }

  private def markerColorsOf(option: Json): List[String] =
    seriesOf(option)
      .find(series => series.hcursor.get[Int]("yAxisIndex").contains(0))
      .map(_.hcursor.downField("data").as[List[Json]].getOrElse(Nil))
      .getOrElse(Nil)
      .collect { case marker if marker.isObject => marker }
      .flatMap(marker => marker.hcursor.downField("itemStyle").get[String]("color").toOption)

  private def groupsOf(option: Json): Map[String, List[String]] =
    seriesOf(option)
      .find(series => series.hcursor.get[Int]("yAxisIndex").contains(0))
      .map(_.hcursor.downField("data").as[List[Json]].getOrElse(Nil))
      .getOrElse(Nil)
      .collect { case marker if marker.isObject => marker }
      .map { marker =>
        marker.hcursor.get[String]("id").getOrElse("") ->
        marker.hcursor.downField("groups").as[List[String]].getOrElse(Nil)
      }
      .toMap

  private def legendOf(names: List[String], enabled: List[String]): Json =
    Json.obj(
      "type"     -> "scroll".asJson,
      "left"     -> 8.asJson,
      "right"    -> 8.asJson,
      "top"      -> 2.asJson,
      "data"     -> Json.fromValues(names.map(_.asJson)),
      "selected" -> Json.fromFields(names.map(name => name -> enabled.contains(name).asJson)),
    )

  private def metricAt(second: Int): FlightMetric =
    FlightMetric(
      time = at.plusSeconds(second.toLong),
      altitude = 1200.5 - second,
      verticalSpeed = 40.0,
      horizontalSpeed = 30.0,
      totalSpeed = 50.0,
      course = 315.0,
      courseRate = 12.5,
      courseAccuracy = None,
      courseAccuracyEstimate = None,
      glideRatio = 0.75,
      liftCoefficient = 0.4,
      dragCoefficient = 0.1,
      diveAngle = 45.0,
      diveRate = -3.5,
      turnRate = 90.0,
      speedAccuracy = None,
      horizontalAccuracy = None,
      verticalAccuracy = None,
      satellites = None,
      acceleration = GeoVector(1.5, -2.5, 9.8),
      accelerationMagnitude = 10.4,
      accelerationAlongTrack = 9.5,
      accelerationCrossTrack = 0.5,
      totalEnergy = 2500.0,
      energyRate = -125.0,
      sphericalErrorProbably = None,
      speedScoreAccuracy = None,
    )

}
