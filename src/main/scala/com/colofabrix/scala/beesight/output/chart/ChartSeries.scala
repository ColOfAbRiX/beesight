package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.*
import io.circe.Json
import io.circe.syntax.*
import java.time.{ Duration, Instant }

/**
 * Builds the series of the chart: one line for each trace and one marker for each detected point.
 */
private[chart] object ChartSeries {

  final private[chart] case class TraceSpec(
    name: String,
    values: Vector[Double],
    unit: String,
    color: String,
    on: Boolean,
  )

  final private[chart] case class MarkerSpec(
    name: String,
    time: Instant,
    altitude: Double,
    symbol: String,
    color: String,
    groups: Set[String],
  )

  import ChartStyle.*

  def traceSpecs[A](state: ChartState[A], metrics: Option[Vector[FlightMetric]]): List[TraceSpec] =
    metrics match {
      case Some(series) =>
        val values = (select: FlightMetric => Double) => series.map(select)

        List(
          TraceSpec("Altitude (m)", values(_.altitude), "m", blue, on = true),
          TraceSpec("Vertical speed (m/s)", values(_.verticalSpeed), "m/s", orange, on = true),
          TraceSpec("Horizontal speed (m/s)", values(_.horizontalSpeed), "m/s", green, on = false),
          TraceSpec("Total speed (m/s)", values(_.totalSpeed), "m/s", red, on = false),
          TraceSpec("Course (deg)", values(_.course), "deg", purple, on = false),
          TraceSpec("Course rate (deg/s)", values(_.courseRate), "deg/s", brown, on = false),
          TraceSpec("Glide ratio", values(_.glideRatio), "ratio / coeff", pink, on = false),
          TraceSpec("Lift coefficient", values(_.liftCoefficient), "ratio / coeff", grey, on = false),
          TraceSpec("Drag coefficient", values(_.dragCoefficient), "ratio / coeff", olive, on = false),
          TraceSpec("Dive angle (deg)", values(_.diveAngle), "deg", cyan, on = false),
          TraceSpec("Dive rate (deg/s)", values(_.diveRate), "deg/s", indigo, on = false),
          TraceSpec("Turn rate (deg/s)", values(_.turnRate), "deg/s", gold, on = false),
          TraceSpec("Acceleration H (m/s²)", values(_.acceleration.horizontal), "m/s²", teal, on = false),
          TraceSpec("Acceleration V (m/s²)", values(_.acceleration.vertical), "m/s²", rose, on = false),
          TraceSpec("Total energy (J/kg)", values(_.totalEnergy), "J/kg", sky, on = false),
        )

      case None =>
        List(
          TraceSpec("Altitude (m)", state.altitudes, "m", blue, on = true),
          TraceSpec("Vertical speed (m/s)", state.velDs, "m/s", orange, on = true),
        )
    }

  def markerSpecs(stages: FlightEvents, swoop: Option[SwoopData]): List[MarkerSpec] =
    jumpMarkers(stages) ++ swoopMarkers(swoop)

  def legendJson(traces: List[TraceSpec]): Json =
    val names = traces.map(_.name.asJson)
    val selected =
      traces.map { trace =>
        trace.name -> trace.on.asJson
      }

    Json.obj(
      "type"     -> "scroll".asJson,
      "left"     -> 8.asJson,
      "right"    -> 8.asJson,
      "top"      -> 2.asJson,
      "data"     -> Json.fromValues(names),
      "selected" -> Json.fromFields(selected),
    )

  def seriesJson(traces: List[TraceSpec], markers: List[MarkerSpec], xs: Vector[Double], t0: Instant): List[Json] =
    traces
      .zipWithIndex
      .map { case (trace, index) =>
        val data =
          if trace.unit == "m" then
            altitudeDataJson(trace, markers, xs, t0)
          else
            lineDataJson(xs, trace.values)

        seriesEntryJson(trace, index, data)
      }

  private def jumpMarkers(stages: FlightEvents): List[MarkerSpec] =
    val jumpPoints = Set("jump")

    List(
      jumpMarker("Takeoff", stages.takeoff, green, jumpPoints),
      jumpMarker("Exit", stages.freefall, red, jumpPoints),
      jumpMarker("Canopy", stages.canopy, purple, jumpPoints),
      jumpMarker("Landing", stages.landing, brown, Set("jump", "swoop")),
    ).flatten

  private def jumpMarker(
    name: String,
    point: Option[EventPoint],
    color: String,
    groups: Set[String],
  ): Option[MarkerSpec] =
    point.map { event =>
      MarkerSpec(name, event.time, event.altitude, jumpMarkerSymbol, color, groups)
    }

  private def swoopMarkers(swoop: Option[SwoopData]): List[MarkerSpec] =
    swoop
      .toList
      .flatMap { data =>
        val toMsl = (point: EventPoint) => point.altitude + data.ground.value

        List(
          swoopMarker("Dive point", data.divePoint, toMsl, orange),
          swoopMarker("Turn initiation", data.turnInitiation, toMsl, pink),
          swoopMarker("Rollout start", data.rolloutStart, toMsl, cyan),
          swoopMarker("Bottom of turn", data.bottomOfTurn, toMsl, olive),
        )
      }

  private def swoopMarker(name: String, point: EventPoint, altitude: EventPoint => Double, color: String): MarkerSpec =
    MarkerSpec(name, point.time, altitude(point), swoopMarkerSymbol, color, Set("swoop"))

  private def seriesEntryJson(trace: TraceSpec, index: Int, data: Json): Json =
    val color       = trace.color.asJson
    val hideOverlap = Json.obj("hideOverlap" -> Json.True)
    val itemStyle   = Json.obj("color" -> color)
    val lineStyle   = Json.obj("color" -> color, "width" -> lineWidth.asJson)

    Json.obj(
      "name"        -> trace.name.asJson,
      "type"        -> "line".asJson,
      "symbol"      -> "none".asJson,
      "yAxisIndex"  -> index.asJson,
      "labelLayout" -> hideOverlap,
      "color"       -> color,
      "itemStyle"   -> itemStyle,
      "lineStyle"   -> lineStyle,
      "data"        -> data,
    )

  private def lineDataJson(xs: Vector[Double], values: Vector[Double]): Json =
    val points =
      xs
        .zip(values)
        .map { case (x, y) =>
          Json.arr(x.asJson, y.asJson)
        }

    Json.fromValues(points)

  private def altitudeDataJson(trace: TraceSpec, markers: List[MarkerSpec], xs: Vector[Double], t0: Instant): Json =
    val samples = xs.zip(trace.values)

    val lineEntries =
      samples.map { case (x, y) =>
        x -> Json.arr(x.asJson, y.asJson)
      }

    val markerEntries =
      markers.map { marker =>
        markerDataJson(marker, samples, t0)
      }

    val entries =
      (lineEntries ++ markerEntries)
        .sortBy { case (sortKey, _) =>
          sortKey
        }
        .map { case (_, json) =>
          json
        }

    Json.fromValues(entries)

  private def markerDataJson(marker: MarkerSpec, samples: Vector[(Double, Double)], t0: Instant): (Double, Json) =
    val x = elapsedSeconds(t0, marker.time)
    val nearest =
      samples.minByOption { case (sampleX, _) =>
        math.abs(sampleX - x)
      }
    val nearby =
      nearest.filter { case (sampleX, _) =>
        math.abs(sampleX - x) <= 1.0
      }
    val altitude =
      nearby
        .map { case (_, sampleAltitude) => sampleAltitude }
        .getOrElse(marker.altitude)

    val groups =
      marker
        .groups
        .toList
        .sorted
        .map(_.asJson)

    val labelPosition =
      if marker.name == "Takeoff" then "right" else "bottom"

    val label =
      Json.obj(
        "show"      -> Json.True,
        "formatter" -> "{b}".asJson,
        "position"  -> labelPosition.asJson,
      )

    val json =
      Json.obj(
        "name"       -> marker.name.asJson,
        "value"      -> Json.arr(x.asJson, altitude.asJson),
        "symbol"     -> marker.symbol.asJson,
        "symbolSize" -> markerSize.asJson,
        "itemStyle"  -> Json.obj("color" -> marker.color.asJson),
        "groups"     -> Json.fromValues(groups),
        "label"      -> label,
      )

    x -> json

  private def elapsedSeconds(start: Instant, end: Instant): Double =
    Duration.between(start, end).toMillis / 1000.0

}
