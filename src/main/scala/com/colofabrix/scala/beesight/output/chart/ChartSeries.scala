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
  private val colors =
    Vector(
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

  def traceSpecs[A](state: ChartState[A], metrics: Option[Vector[FlightMetric]]): List[TraceSpec] =
    metrics match
      case Some(m) =>
        val pick = (f: FlightMetric => Double) => m.map(f)
        List(
          TraceSpec("Altitude (m)", pick(_.altitude), "m", colors(0), on = true),
          TraceSpec("Vertical speed (m/s)", pick(_.verticalSpeed), "m/s", colors(1), on = true),
          TraceSpec("Horizontal speed (m/s)", pick(_.horizontalSpeed), "m/s", colors(2), on = false),
          TraceSpec("Total speed (m/s)", pick(_.totalSpeed), "m/s", colors(3), on = false),
          TraceSpec("Course (deg)", pick(_.course), "deg", colors(4), on = false),
          TraceSpec("Course rate (deg/s)", pick(_.courseRate), "deg/s", colors(5), on = false),
          TraceSpec("Glide ratio", pick(_.glideRatio), "ratio / coeff", colors(6), on = false),
          TraceSpec("Lift coefficient", pick(_.liftCoefficient), "ratio / coeff", colors(7), on = false),
          TraceSpec("Drag coefficient", pick(_.dragCoefficient), "ratio / coeff", colors(8), on = false),
          TraceSpec("Dive angle (deg)", pick(_.diveAngle), "deg", colors(9), on = false),
          TraceSpec("Dive rate (deg/s)", pick(_.diveRate), "deg/s", colors(10), on = false),
          TraceSpec("Turn rate (deg/s)", pick(_.turnRate), "deg/s", colors(11), on = false),
          TraceSpec("Acceleration H (m/s²)", pick(_.acceleration.horizontal), "m/s²", colors(12), on = false),
          TraceSpec("Acceleration V (m/s²)", pick(_.acceleration.vertical), "m/s²", colors(13), on = false),
          TraceSpec("Total energy (J/kg)", pick(_.totalEnergy), "J/kg", colors(14), on = false),
        )
      case None =>
        List(
          TraceSpec("Altitude (m)", state.altitudes, "m", colors(0), on = true),
          TraceSpec("Vertical speed (m/s)", state.velDs, "m/s", colors(1), on = true),
        )

  def markerSpecs(stages: FlightEvents, swoop: Option[SwoopData]): List[MarkerSpec] =
    jumpMarkers(stages) ++ swoopMarkers(swoop)

  private def jumpMarkers(stages: FlightEvents): List[MarkerSpec] =
    List(
      stages.takeoff.map(p => MarkerSpec("Takeoff", p.time, p.altitude, "diamond", "rgb(44, 160, 44)", Set("jump"))),
      stages.freefall.map(p => MarkerSpec("Exit", p.time, p.altitude, "diamond", "rgb(214, 39, 40)", Set("jump"))),
      stages.canopy.map(p => MarkerSpec("Canopy", p.time, p.altitude, "diamond", "rgb(148, 103, 189)", Set("jump"))),
      stages
        .landing
        .map(p => MarkerSpec("Landing", p.time, p.altitude, "diamond", "rgb(140, 86, 75)", Set("jump", "swoop"))),
    ).flatten

  private def swoopMarkers(swoop: Option[SwoopData]): List[MarkerSpec] =
    swoop.toList.flatMap { data =>
      val msl = (p: EventPoint) => p.altitude + data.ground.value
      List(
        swoopMarker("Dive point", data.divePoint, msl, "rgb(255, 127, 14)"),
        swoopMarker("Turn initiation", data.turnInitiation, msl, "rgb(227, 119, 194)"),
        swoopMarker("Rollout start", data.rolloutStart, msl, "rgb(23, 190, 207)"),
        swoopMarker("Bottom of turn", data.bottomOfTurn, msl, "rgb(188, 189, 34)"),
      )
    }

  private def swoopMarker(
    name: String,
    point: EventPoint,
    altitude: EventPoint => Double,
    color: String,
  ): MarkerSpec =
    MarkerSpec(name, point.time, altitude(point), "pin", color, Set("swoop"))

  private[chart] def axisTextColor(color: String): String =
    raw"rgb\((\d+),\s*(\d+),\s*(\d+)\)".r.findFirstMatchIn(color) match
      case None =>
        color
      case Some(found) =>
        val rgb = List(found.group(1).toInt, found.group(2).toInt, found.group(3).toInt)
        val legible =
          Iterator
            .iterate(1.0)(scale => scale - 0.02)
            .takeWhile(_ >= 0.20)
            .map(scale => rgb.map(channel => math.round(channel * scale).toInt))
            .find(candidate => whiteContrast(candidate) >= 4.6)
        legible
          .map(channels => channels.mkString("rgb(", ", ", ")"))
          .getOrElse("rgb(68, 68, 68)")

  private def whiteContrast(channels: List[Int]): Double =
    val List(red, green, blue) = channels
    val luminance =
      0.2126 * linearChannel(red) +
      0.7152 * linearChannel(green) +
      0.0722 * linearChannel(blue)
    1.05 / (luminance + 0.05)

  private def linearChannel(value: Int): Double =
    val channel = value / 255.0
    if channel <= 0.04045 then channel / 12.92
    else math.pow((channel + 0.055) / 1.055, 2.4)

  def legendJson(traces: List[TraceSpec]): Json =
    Json.obj(
      "type"     -> "scroll".asJson,
      "left"     -> 8.asJson,
      "right"    -> 8.asJson,
      "top"      -> 2.asJson,
      "data"     -> Json.fromValues(traces.map(_.name.asJson)),
      "selected" -> Json.fromFields(traces.map(t => t.name -> t.on.asJson)),
    )

  def seriesJson(traces: List[TraceSpec], markers: List[MarkerSpec], xs: Vector[Double], t0: Instant): List[Json] =
    traces
      .zipWithIndex
      .map { case (t, index) =>
        val data =
          if t.unit == "m" then altitudeDataJson(t, markers, xs, t0)
          else lineDataJson(xs, t.values)

        Json.obj(
          "name"        -> t.name.asJson,
          "type"        -> "line".asJson,
          "symbol"      -> "none".asJson,
          "yAxisIndex"  -> index.asJson,
          "labelLayout" -> Json.obj("hideOverlap" -> Json.True),
          "color"       -> t.color.asJson,
          "itemStyle"   -> Json.obj("color" -> t.color.asJson),
          "lineStyle"   -> Json.obj("color" -> t.color.asJson, "width" -> 1.5.asJson),
          "data"        -> data,
        )
      }

  private def lineDataJson(xs: Vector[Double], values: Vector[Double]): Json =
    val points =
      xs
        .zip(values)
        .map((x, y) => Json.arr(x.asJson, y.asJson))
    Json.fromValues(points)

  private def altitudeDataJson(trace: TraceSpec, markers: List[MarkerSpec], xs: Vector[Double], t0: Instant): Json =
    val pairs  = xs.zip(trace.values)
    val lines  = pairs.map((x, y) => x -> Json.arr(x.asJson, y.asJson))
    val marks  = markers.map(markerDataJson(_, pairs, t0))
    val merged =
      (lines ++ marks)
        .sortBy(_._1)
        .map(_._2)
    Json.fromValues(merged)

  private def markerDataJson(marker: MarkerSpec, pairs: Vector[(Double, Double)], t0: Instant): (Double, Json) =
    val x = Duration.between(t0, marker.time).toMillis / 1000.0
    val nearest = pairs.minByOption((sampleX, _) => math.abs(sampleX - x))
    val y =
      nearest
        .filter((sampleX, _) => math.abs(sampleX - x) <= 1.0)
        .map(_._2)
        .getOrElse(marker.altitude)
    val groups =
      marker
        .groups
        .toList
        .sorted
        .map(_.asJson)
    val json =
      Json.obj(
        "name"       -> marker.name.asJson,
        "value"      -> Json.arr(x.asJson, y.asJson),
        "symbol"     -> marker.symbol.asJson,
        "symbolSize" -> 12.asJson,
        "itemStyle"  -> Json.obj("color" -> marker.color.asJson),
        "groups"     -> Json.fromValues(groups),
        "label" -> Json.obj(
          "show"      -> Json.True,
          "formatter" -> "{b}".asJson,
          "position"  -> (if marker.name == "Takeoff" then "right" else "bottom").asJson,
        ),
      )
    x -> json

}
