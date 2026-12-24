package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.{ EventPoint, SwoopData }
import io.circe.Json
import io.circe.syntax.*
import java.time.Instant

/**
 * Builds the payload of the map tab: the GPS track split into the flight stages, the swoop path when it was detected,
 * and the event pins.
 */
private[chart] object ChartMap {

  private val stageColors = List("#7f7f7f", "#2ca02c", "#d62728", "#1f77b4", "#1f77b4")

  private val swoopColors = List("#ff7f0e", "#e377c2", "#9467bd", "#17becf", "#8c564b")

  def payloadJson[A](state: ChartState[A], swoop: Option[SwoopData]): Option[Json] =
    val fixes = positions(state)
    Option.when(fixes.nonEmpty) {
      val stops = stageStops(state)
      Json.obj(
        "track"     -> Json.fromValues(fixes.map(f => Json.arr(round(f.lat), round(f.lon)))),
        "segments"  -> Json.fromValues(segments(stops, stageColors)),
        "swoop"     -> Json.fromValues(segments(swoopStops(state, swoop), swoopColors)),
        "events"    -> Json.fromValues(eventPins(state, swoop, fixes)),
        "flight"    -> flightSpan(stops).asJson,
        "swoopArea" -> swoopSpan(state, swoop).asJson,
      )
    }

  /**
   * The swoop itself, from the turn initiation to the stop, which is what the Swoop area button frames.
   */
  private def swoopSpan[A](state: ChartState[A], swoop: Option[SwoopData]): List[Int] =
    val fixes = positions(state)
    val start = swoop.flatMap(data => trackIndexOf(state, fixes, data.turnInitiation.time)).getOrElse(0)
    val end   = swoop.flatMap(data => trackIndexOf(state, fixes, data.stop.time)).getOrElse(fixes.size - 1)
    List(math.min(start, end), math.max(start, end))

  /**
   * The freefall to landing span, the part of the flight worth zooming into by default.
   */
  private def flightSpan(stops: List[Option[Int]]): List[Int] =
    val start =
      monotonic(stops)
        .lift(2)
        .flatten
        .getOrElse(0)
    val fallback =
      stops
        .lift(5)
        .flatten
        .getOrElse(start)
    val end =
      stops
        .lift(4)
        .flatten
        .getOrElse(fallback)
    List(math.min(start, end), math.max(start, end))

  /**
   * A track point, keeping the index it had in the stream so the events can be matched against it.
   */
  final private[chart] case class Fix(index: Int, lat: Double, lon: Double)

  private def positions[A](state: ChartState[A]): Vector[Fix] =
    state
      .lats
      .zip(state.lons)
      .zipWithIndex
      .collect { case ((lat, lon), index) if lat != 0.0 && lon != 0.0 => Fix(index, lat, lon) }

  private def trackIndexOf[A](state: ChartState[A], fixes: Vector[Fix], time: Instant): Option[Int] =
    val positionsOf =
      fixes
        .zipWithIndex
        .map((fix, i) => fix.index -> i)
        .toMap

    val at = state.times.indexOf(time)
    Option.when(at >= 0)(at).flatMap(positionsOf.get)

  private def stageStops[A](state: ChartState[A]): List[Option[Int]] =
    val fixes = positions(state)
    List(
      Option.when(fixes.nonEmpty)(0),
      state.stages.takeoff.flatMap(p => trackIndexOf(state, fixes, p.time)),
      state.stages.freefall.flatMap(p => trackIndexOf(state, fixes, p.time)),
      state.stages.canopy.flatMap(p => trackIndexOf(state, fixes, p.time)),
      state.stages.landing.flatMap(p => trackIndexOf(state, fixes, p.time)),
      Option.when(fixes.nonEmpty)(fixes.size - 1),
    )

  private def swoopStops[A](state: ChartState[A], swoop: Option[SwoopData]): List[Option[Int]] =
    val fixes                              = positions(state)
    def at(event: EventPoint): Option[Int] = trackIndexOf(state, fixes, event.time)

    swoop
      .toList
      .flatMap { data =>
        List(
          at(data.patternEntry),
          at(data.divePoint),
          at(data.turnInitiation),
          at(data.rolloutStart),
          at(data.bottomOfTurn),
          at(data.stop),
        )
      }

  private def segments(stops: List[Option[Int]], colors: List[String]): List[Json] =
    val resolved = monotonic(stops).zipWithIndex.collect { case (Some(index), slot) => (slot, index) }
    resolved
      .zip(resolved.drop(1))
      .collect { case ((slot, from), (_, to)) if to > from =>
        Json.obj("a" -> from.asJson, "b" -> to.asJson, "c" -> colors(Math.min(slot, colors.size - 1)).asJson)
      }

  /**
   * Keeps the boundaries in stream order: a point detected out of sequence can never draw a line backwards.
   */
  private def monotonic(stops: List[Option[Int]]): List[Option[Int]] =
    stops
      .foldLeft((List.empty[Option[Int]], -1)) { case ((acc, last), stop) =>
        stop.fold((acc :+ None, last)) { index =>
          val clamped = math.max(index, last)
          (acc :+ Some(clamped), clamped)
        }
      }
      ._1

  private def eventPins[A](state: ChartState[A], swoop: Option[SwoopData], fixes: Vector[Fix]): List[Json] =
    ChartSeries
      .markerSpecs(state.stages, swoop)
      .flatMap { marker =>
        trackIndexOf(state, fixes, marker.time).map { index =>
          Json.obj(
            "n" -> marker.name.asJson,
            "i" -> index.asJson,
            "c" -> marker.color.asJson,
            "g" -> Json.fromValues(marker.groups.toList.sorted.map(_.asJson)),
          )
        }
      }

  private def round(value: Double): Json =
    Json.fromBigDecimal(BigDecimal(value).setScale(6, BigDecimal.RoundingMode.HALF_UP))

}
