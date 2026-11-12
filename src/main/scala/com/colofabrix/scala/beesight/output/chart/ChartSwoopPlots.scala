package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.{ FlightMetric, SwoopData }
import io.circe.Json
import io.circe.syntax.*
import java.time.Duration

/**
 * Builds the payload of the swoop plots: the part of the flight between the pattern entry and the stop, reduced to the
 * quantities the swoopers read on the gswoop plots.
 */
private[chart] object ChartSwoopPlots {

  final private[chart] case class Window(from: Int, to: Int)

  def windowOf(metrics: Vector[FlightMetric], swoop: SwoopData): Option[Window] =
    Option.when(metrics.nonEmpty) {
      val last = metrics.size - 1
      val from = math.max(0, math.min(math.min(swoop.patternEntry.index.toInt, swoop.stop.index.toInt), last))
      val to   = math.min(last, math.max(from, swoop.stop.index.toInt))
      Window(from, to)
    }.filter(window => window.to > window.from)

  def payloadJson(metrics: Vector[FlightMetric], swoop: Option[SwoopData]): Option[Json] =
    swoop.flatMap(data => windowOf(metrics, data)).map { window =>
      val rows = metrics.slice(window.from, window.to + 1)
      val dist = distances(rows)

      Json.obj(
        "dist"   -> Json.fromValues(dist.map(round)),
        "alt"    -> Json.fromValues(rows.map(row => round(row.altitude))),
        "vert"   -> Json.fromValues(rows.map(row => round(row.verticalSpeed))),
        "horiz"  -> Json.fromValues(rows.map(row => round(row.horizontalSpeed))),
        "total"  -> Json.fromValues(rows.map(row => round(row.totalSpeed))),
        "dive"   -> Json.fromValues(rows.map(row => round(row.diveAngle))),
        "turn"   -> Json.fromValues(rows.map(row => round(row.turnRate))),
        "course" -> Json.fromValues(rows.map(row => round(row.course))),
      )
    }

  /** Horizontal distance flown from the start of the window, integrating the horizontal speed. */
  private def distances(rows: Vector[FlightMetric]): Vector[Double] =
    rows.zip(rows.drop(1)).scanLeft(0.0) { case (acc, (previous, current)) =>
      val seconds = Duration.between(previous.time, current.time).toMillis / 1000.0
      acc + math.abs(current.horizontalSpeed) * math.max(seconds, 0.0)
    }

  private def round(value: Double): Json =
    Json.fromBigDecimal(BigDecimal(if value.isNaN || value.isInfinite then 0.0 else value).setScale(4, BigDecimal.RoundingMode.HALF_UP))

}
