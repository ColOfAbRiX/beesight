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
      val from = positionOf(metrics, swoop.turnInitiation.time)
      val to   = positionOf(metrics, swoop.stop.time)
      Window(from, math.max(from, to))
    }
      .filter(window => window.to > window.from)


  def payloadJson[A](metrics: Vector[FlightMetric], swoop: Option[SwoopData], state: ChartState[A]): Option[Json] =
    for
      data   <- swoop
      window <- windowOf(metrics, data)
      json   <- build(metrics, data, window, state)
    yield json


  /**
   * The metrics row closest to the given instant, so events stay locatable after the stream is cut.
   */
  private def positionOf(metrics: Vector[FlightMetric], time: Instant): Int =
    metrics
      .indices
      .minBy(index => math.abs(Duration.between(metrics(index).time, time).toMillis))


  private def build[A](
    metrics: Vector[FlightMetric],
    swoop: SwoopData,
    window: Window,
    state: ChartState[A],
  ): Option[Json] =
    val rows   = metrics.slice(window.from, window.to + 1)
    val ground = swoop.ground.value


    Option.when(rows.nonEmpty) {
      val landing   = landingIndex(metrics, state, window)
      val idxOffset = swoop.turnInitiation.index.toInt - window.from
      val dist      = distances(rows, landing - window.from)
      val path      = groundPath(state, rows, landing - window.from)


      val markColours =
        ChartSeries.markerSpecs(state.stages, Some(swoop))
          .map(spec => spec.name -> spec.color)
          .toMap
      val fallbackColour = markColours.getOrElse("Landing", "rgb(214, 39, 40)")


      val markPositions =
        List(
          (swoop.divePoint, "Dive point"),
          (swoop.turnInitiation, "Turn initiation"),
          (swoop.rolloutStart, "Rollout start"),
          (swoop.bottomOfTurn, "Bottom of turn"),
          (swoop.stop, "Landing"),
        )
        .map { case (point, name) =>
          val index  = positionOf(metrics, point.time) - window.from
          val colour = markColours.getOrElse(name, fallbackColour)
          index -> colour
        }
        .filter { case (index, _) =>
          index > 0 && index < rows.size
        }


      val markEntries =
        markPositions.map { case (index, colour) =>
          markJson(index, colour)
        }


      val speedFromIndex =
        math.max(0, math.min(rows.size - 1, swoop.maxHorizontalSpeed.idx.toInt - idxOffset - window.from))


      val altitudes =
        rows.map { row =>
          val altitude = row.altitude - ground
          round(altitude)
        }


      Json.obj(
        "alt"       -> Json.fromValues(altitudes),
        "vert"      -> Json.fromValues(rows.map(row => round(row.verticalSpeed))),
        "horiz"     -> Json.fromValues(rows.map(row => round(row.horizontalSpeed))),
        "total"     -> Json.fromValues(rows.map(row => round(row.totalSpeed))),
        "dive"      -> Json.fromValues(rows.map(row => round(row.diveAngle))),
        "turn"      -> Json.fromValues(rows.map(row => round(row.turnRate))),
        "course"    -> Json.fromValues(rows.map(row => round(row.course))),
        "dist"      -> Json.fromValues(dist.map(round)),
        "x"         -> Json.fromValues(path.map((x, _) => round(x))),
        "y"         -> Json.fromValues(path.map((_, y) => round(y))),
        "marks"     -> Json.fromValues(markEntries),
        "speedFrom" -> Json.fromInt(speedFromIndex),
      )
    }


  /**
   * The landing point, or the last point of the window when the landing was not detected.
   */
  private def landingIndex[A](metrics: Vector[FlightMetric], state: ChartState[A], window: Window): Int =
    state
      .stages
      .landing
      .map(point => positionOf(metrics, point.time))
      .filter(index => index > window.from && index <= window.to)
      .getOrElse(window.to)


  /**
   * Distances measured backwards from the landing point, which sits at zero.
   */
  private def distances(rows: Vector[FlightMetric], landing: Int): Vector[Double] =
    val flown =
      rows
        .zip(rows.drop(1))
        .scanLeft(0.0) { case (acc, (previous, current)) =>
          val seconds = Duration.between(previous.time, current.time).toMillis / 1000.0
          acc + math.abs(current.horizontalSpeed) * math.max(seconds, 0.0)
        }


    val landingPosition = math.max(0, math.min(landing, flown.size - 1))
    val zero            = flown.lift(landingPosition).getOrElse(0.0)


    flown.map(total => total - zero)


  /**
   * Positions of the window in metres, with the landing point at the origin.
   */


  /**
   * The ground path in the landing frame: the x axis runs along the landing direction and the y axis is orthogonal to
   * it, both measured from the landing point.
   */
  private def groundPath[A](state: ChartState[A], rows: Vector[FlightMetric], landing: Int): Vector[(Double, Double)] =
    val positions    = positionsByTime(state)
    val (lat0, lon0) = origin(positions)
    val local        = localPositions(rows, positions, lat0, lon0)


    val landingPosition = math.max(0, math.min(landing, local.size - 1))
    val zero            = local.lift(landingPosition).getOrElse((0.0, 0.0))
    val (zeroX, zeroY)  = zero
    val fromLanding =
      local.map { case (x, y) =>
        (x - zeroX, y - zeroY)
      }


    val (east, north) = landingDirection(rows, landing, positions)
    fromLanding.map { case (x, y) =>
      val along = x * east + y * north
      val side  = -x * north + y * east
      (along, side)
    }


  private def positionsByTime[A](state: ChartState[A]): Map[Instant, (Double, Double)] =
    state
      .times
      .zip(state.lats.zip(state.lons))
      .collect { case (time, (lat, lon)) if lat != 0.0 && lon != 0.0 => time -> (lat, lon) }
      .toMap


  private def origin(positions: Map[Instant, (Double, Double)]): (Double, Double) =
    positions
      .values
      .headOption
      .getOrElse((0.0, 0.0))


  private def localPositions(
    rows: Vector[FlightMetric],
    positions: Map[Instant, (Double, Double)],
    lat0: Double,
    lon0: Double,
  ): Vector[(Double, Double)] =
    rows.map { row =>
      positions
        .get(row.time)
        .map { case (lat, lon) =>
          val x = math.toRadians(lon - lon0) * math.cos(math.toRadians(lat0)) * 6371000.0
          val y = math.toRadians(lat - lat0) * 6371000.0
          (x, y)
        }
        .getOrElse((0.0, 0.0))
    }


  /**
   * The unit vector of the landing direction, taken from the fixes just before touchdown and falling back to the course
   * of the landing sample.
   */
  private def landingDirection(
    rows: Vector[FlightMetric],
    landing: Int,
    positions: Map[Instant, (Double, Double)],
  ): (Double, Double) =
    val last = math.max(0, math.min(landing, rows.size - 1))
    val fixes: Vector[(Instant, Double, Double)] =
      rows
        .take(last + 1)
        .flatMap { row =>
          positions
            .get(row.time)
            .map((lat, lon) => (row.time, lat, lon))
        }


    val tail = fixes.takeRight(math.min(fixes.size, 10))


    val bearing: Option[Double] =
      if tail.size >= 2 && tail.head._1 != tail.last._1 then
        val (_, latA, lonA) = tail.head
        val (_, latB, lonB) = tail.last
        val dx              = math.toRadians(lonB - lonA) * math.cos(math.toRadians((latA + latB) / 2.0))
        val dy              = math.toRadians(latB - latA)
        Some(math.atan2(dx, dy))
      else
        None


    bearing
      .orElse(
        rows.lift(last).map(_.course).filter(c => !c.isNaN && !c.isInfinite).map(c => math.toRadians(c)),
      )
      .map { angle =>
        (math.sin(angle), math.cos(angle))
      }
      .getOrElse((1.0, 0.0))


  private def round(value: Double): Json =
    Json.fromBigDecimal(
      BigDecimal(if value.isNaN || value.isInfinite then 0.0 else value).setScale(4, BigDecimal.RoundingMode.HALF_UP),
    )


  private def markJson(index: Int, colour: String): Json =
    Json.obj(
      "i" -> index.asJson,
      "c" -> colour.asJson,
    )


}
