package com.colofabrix.scala.beesight.output.explorer

import com.colofabrix.scala.beesight.detection.model.*
import io.circe.Json
import io.circe.syntax.*
import java.time.{ Duration, Instant }

/**
 * Builds the series of the chart: one line for each trace and one marker for each detected point.
 */
private[explorer] object PlotSeries {

  final private[explorer] case class TraceSpec(
    id: String,
    values: Vector[Double],
    unit: String,
    color: String,
    on: Boolean,
  )

  final private[explorer] case class MarkerSpec(
    id: String,
    time: Instant,
    altitude: Double,
    symbol: String,
    color: String,
    groups: Set[String],
  )

  import PlotStyle.*

  def traceSpecs[A](state: ReportState[A], metrics: Option[Vector[FlightMetric]]): List[TraceSpec] =
    metrics match {
      case Some(series) =>
        val values = (select: FlightMetric => Double) => series.map(select)

        List(
          TraceSpec("altitude", values(_.altitude), "m", blue, on = true),
          TraceSpec("verticalSpeed", values(_.verticalSpeed), "m/s", orange, on = true),
          TraceSpec("horizontalSpeed", values(_.horizontalSpeed), "m/s", green, on = false),
          TraceSpec("totalSpeed", values(_.totalSpeed), "m/s", red, on = false),
          TraceSpec("course", values(_.course), "deg", purple, on = false),
          TraceSpec("courseRate", values(_.courseRate), "deg/s", brown, on = false),
          TraceSpec("glideRatio", values(_.glideRatio), "ratio / coeff", pink, on = false),
          TraceSpec("liftCoefficient", values(_.liftCoefficient), "ratio / coeff", grey, on = false),
          TraceSpec("dragCoefficient", values(_.dragCoefficient), "ratio / coeff", olive, on = false),
          TraceSpec("diveAngle", values(_.diveAngle), "deg", cyan, on = false),
          TraceSpec("diveRate", values(_.diveRate), "deg/s", indigo, on = false),
          TraceSpec("turnRate", values(_.turnRate), "deg/s", gold, on = false),
          TraceSpec("accelerationH", values(_.acceleration.horizontal), "m/s²", teal, on = false),
          TraceSpec("accelerationV", values(_.acceleration.vertical), "m/s²", rose, on = false),
          TraceSpec("totalEnergy", values(_.totalEnergy), "J/kg", sky, on = false),
        )

      case None =>
        List(
          TraceSpec("altitude", state.altitudes, "m", blue, on = true),
          TraceSpec("verticalSpeed", state.velDs, "m/s", orange, on = true),
        )
    }

  def markerSpecs(stages: FlightEvents, swoop: Option[SwoopData]): List[MarkerSpec] =
    jumpMarkers(stages) ++ swoopMarkers(swoop)

  def legendJson(traces: List[TraceSpec]): Json =
    val names = traces.map(_.id.asJson)
    val selected =
      traces.map { trace =>
        trace.id -> trace.on.asJson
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
      jumpMarker("takeoff", stages.takeoff, green, jumpPoints),
      jumpMarker("exit", stages.freefall, red, jumpPoints),
      jumpMarker("canopy", stages.canopy, purple, jumpPoints),
      jumpMarker("landing", stages.landing, brown, Set("jump", "swoop")),
    ).flatten

  private def jumpMarker(
    id: String,
    point: Option[EventPoint],
    color: String,
    groups: Set[String],
  ): Option[MarkerSpec] =
    point.map { event =>
      MarkerSpec(id, event.time, event.altitude, jumpMarkerSymbol, color, groups)
    }

  private def swoopMarkers(swoop: Option[SwoopData]): List[MarkerSpec] =
    swoop
      .toList
      .flatMap { data =>
        val toMsl = (point: EventPoint) => point.altitude + data.ground.value

        List(
          swoopMarker("divePoint", data.divePoint, toMsl, orange),
          swoopMarker("turnInitiation", data.turnInitiation, toMsl, pink),
          swoopMarker("rolloutStart", data.rolloutStart, toMsl, cyan),
          swoopMarker("bottomOfTurn", data.bottomOfTurn, toMsl, olive),
        )
      }

  private def swoopMarker(id: String, point: EventPoint, altitude: EventPoint => Double, color: String): MarkerSpec =
    MarkerSpec(id, point.time, altitude(point), swoopMarkerSymbol, color, Set("swoop"))

  private def seriesEntryJson(trace: TraceSpec, index: Int, data: Json): Json =
    val color       = trace.color.asJson
    val hideOverlap = Json.obj("hideOverlap" -> Json.True)
    val itemStyle   = Json.obj("color" -> color)
    val lineStyle   = Json.obj("color" -> color, "width" -> lineWidth.asJson)

    Json.obj(
      "name"        -> trace.id.asJson,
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
      if marker.id == "takeoff" then "right" else "bottom"

    val label =
      Json.obj(
        "show"      -> Json.True,
        "formatter" -> "{b}".asJson,
        "position"  -> labelPosition.asJson,
      )

    val json =
      Json.obj(
        "id"         -> marker.id.asJson,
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
