package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.{ FlightMetric, SwoopData }
import io.circe.Json
import io.circe.syntax.*
import java.time.{ Duration, Instant }

/**
 * Builds the payload of the swoop plots: the part of the flight between the turn initiation and the stop, reduced to
 * the quantities the swoopers read on the gswoop plots, with the altitude rebased to the ground and the distances
 * measured from the landing point.
 */
private[chart] object ChartSwoopPlots {

  final private[chart] case class Window(from: Int, to: Int)

  def windowOf(metrics: Vector[FlightMetric], swoop: SwoopData): Option[Window] =
    Option.when(metrics.nonEmpty) {
      val last = metrics.size - 1
      val from = math.max(0, math.min(math.min(swoop.turnInitiation.index.toInt, swoop.stop.index.toInt), last))
      val to   = math.min(last, math.max(from, swoop.stop.index.toInt))
      Window(from, to)
    }.filter(window => window.to > window.from)

  def payloadJson[A](
    metrics: Vector[FlightMetric],
    swoop: Option[SwoopData],
    state: ChartState[A],
  ): Option[Json] =
    for
      data   <- swoop
      window <- windowOf(metrics, data)
      json   <- build(metrics, data, window, state)
    yield json

  private def build[A](
    metrics: Vector[FlightMetric],
    swoop: SwoopData,
    window: Window,
    state: ChartState[A],
  ): Option[Json] =
    val rows   = metrics.slice(window.from, window.to + 1)
    val ground = swoop.ground.value

    Option.when(rows.nonEmpty) {
      val landing  = landingIndex(state, window)
      val dist     = distances(rows, landing - window.from)
      val path     = groundPath(state, rows, landing - window.from)
      val marks    = List(swoop.divePoint, swoop.turnInitiation, swoop.rolloutStart, swoop.bottomOfTurn, swoop.stop)
        .map(point => point.index.toInt - window.from)
        .filter(index => index > 0 && index < rows.size)

      Json.obj(
        "alt"       -> Json.fromValues(rows.map(row => round(row.altitude - ground))),
        "vert"      -> Json.fromValues(rows.map(row => round(row.verticalSpeed))),
        "horiz"     -> Json.fromValues(rows.map(row => round(row.horizontalSpeed))),
        "total"     -> Json.fromValues(rows.map(row => round(row.totalSpeed))),
        "dive"      -> Json.fromValues(rows.map(row => round(row.diveAngle))),
        "turn"      -> Json.fromValues(rows.map(row => round(row.turnRate))),
        "course"    -> Json.fromValues(rows.map(row => round(row.course))),
        "dist"      -> Json.fromValues(dist.map(round)),
        "x"         -> Json.fromValues(path.map((x, _) => round(x))),
        "y"         -> Json.fromValues(path.map((_, y) => round(y))),
        "marks"     -> Json.fromValues(marks.map(_.asJson)),
        "speedFrom" -> Json.fromInt(math.max(0, math.min(rows.size - 1, swoop.maxHorizontalSpeed.idx.toInt - window.from))),
      )
    }

  /** The landing point, or the last point of the window when the landing was not detected. */
  private def landingIndex[A](state: ChartState[A], window: Window): Int =
    state.stages.landing
      .map(point => point.index.toInt)
      .filter(index => index > window.from && index <= window.to)
      .getOrElse(window.to)

  /** Distances measured backwards from the landing point, which sits at zero. */
  private def distances(rows: Vector[FlightMetric], landing: Int): Vector[Double] =
    val flown = rows.zip(rows.drop(1)).scanLeft(0.0) { case (acc, (previous, current)) =>
      val seconds = Duration.between(previous.time, current.time).toMillis / 1000.0
      acc + math.abs(current.horizontalSpeed) * math.max(seconds, 0.0)
    }
    val zero = flown.lift(math.max(0, math.min(landing, flown.size - 1))).getOrElse(0.0)
    flown.map(total => total - zero)

  /** Positions of the window in metres, with the landing point at the origin. */
  private def groundPath[A](state: ChartState[A], rows: Vector[FlightMetric], landing: Int): Vector[(Double, Double)] =
    val positions: Map[Instant, (Double, Double)] =
      state.times
        .zip(state.lats.zip(state.lons))
        .collect { case (time, (lat, lon)) if lat != 0.0 && lon != 0.0 => time -> (lat, lon) }
        .toMap

    val local = rows.map { row =>
      positions.get(row.time) match
        case Some((lat, lon)) =>
          val lat0 = positions.values.headOption.map(_._1).getOrElse(lat)
          val lon0 = positions.values.headOption.map(_._2).getOrElse(lon)
          val x    = math.toRadians(lon - lon0) * math.cos(math.toRadians(lat0)) * 6371000.0
          val y    = math.toRadians(lat - lat0) * 6371000.0
          (x, y)
        case None => (0.0, 0.0)
    }

    val (x0, y0) = local.lift(math.max(0, math.min(landing, local.size - 1))).getOrElse((0.0, 0.0))
    local.map((x, y) => (x - x0, y - y0))

  private def round(value: Double): Json =
    Json.fromBigDecimal(BigDecimal(if value.isNaN || value.isInfinite then 0.0 else value).setScale(4, BigDecimal.RoundingMode.HALF_UP))

}
