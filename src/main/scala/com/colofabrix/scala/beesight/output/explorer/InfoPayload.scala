package com.colofabrix.scala.beesight.output.explorer

import com.colofabrix.scala.beesight.detection.model.*
import io.circe.Json
import io.circe.syntax.*
import java.time.{ Duration, Instant }

/**
 * Builds the data payload the flight view renders around the chart: summary, vital stats, stage and swoop tables.
 * Every value here is raw data — instants, seconds and metres; the page owns all formatting and labelling.
 */
private[explorer] object InfoPayload {

  def json(state: ReportState[?], swoop: Option[SwoopData]): Json =
    Json.obj(
      "summary" -> summaryJson(state),
      "vital"   -> vitalJson(state),
      "stages"  -> stagesJson(state),
      "swoop"   -> swoop.fold(Json.Null)(swoopJson),
    )

  private def stagesJson(state: ReportState[?]): Json =
    val stages = state.stages

    Json.obj(
      "takeoff"  -> pointJson(state.stages.takeoff),
      "freefall" -> pointJson(state.stages.freefall),
      "canopy"   -> pointJson(state.stages.canopy),
      "landing"  -> pointJson(state.stages.landing),
    )

  private def summaryJson(state: ReportState[?]): Json =
    val stages = state.stages
    val start =
      stages
        .takeoff
        .map(_.time)
        .orElse(state.times.headOption)
    val end =
      stages
        .landing
        .map(_.time)
        .orElse(state.times.lastOption)

    Json.obj(
      "exit"         -> start.fold(Json.Null)(at => Json.fromString(at.toString)),
      "recording"    -> secondsBetweenTimes(start, end),
      "exitAltitude" -> stages.freefall.fold(Json.Null)(point => Json.fromDoubleOrNull(point.altitude)),
      "freefall"     -> secondsBetween(stages.freefall, stages.canopy),
      "canopy"       -> secondsBetween(stages.canopy, stages.landing),
    )

  private def vitalJson(state: ReportState[?]): Json =
    val stages = state.stages
    val start  = state.times.headOption
    val end    = state.times.lastOption

    val deploymentHeight =
      for
        canopy  <- stages.canopy
        landing <- stages.landing
      yield canopy.altitude - landing.altitude

    Json.obj(
      "exitTime"     -> stages.freefall.fold(Json.Null)(point => Json.fromString(point.time.toString)),
      "recording"    -> secondsBetweenTimes(start, end),
      "exitAltitude" -> stages.freefall.fold(Json.Null)(point => Json.fromDoubleOrNull(point.altitude)),
      "deployment"   -> deploymentHeight.fold(Json.Null)(Json.fromDoubleOrNull),
      "freefall"     -> secondsBetween(stages.freefall, stages.canopy),
      "canopy"       -> secondsBetween(stages.canopy, stages.landing),
    )

  private def secondsBetween(from: Option[EventPoint], to: Option[EventPoint]): Json =
    secondsBetweenTimes(from.map(_.time), to.map(_.time))

  private def secondsBetweenTimes(from: Option[Instant], to: Option[Instant]): Json =
    val seconds =
      for
        start <- from
        end   <- to
      yield math.max(0L, Duration.between(start, end).getSeconds)

    seconds.fold(Json.Null)(Json.fromLong)

  private def swoopJson(data: SwoopData): Json =
    Json.obj(
      "rows" ->
      Json.obj(
        "patternEntry"   -> pointJson(Some(data.patternEntry)),
        "divePoint"      -> pointJson(Some(data.divePoint)),
        "turnInitiation" -> pointJson(Some(data.turnInitiation)),
        "rolloutStart"   -> pointJson(Some(data.rolloutStart)),
        "bottomOfTurn"   -> pointJson(Some(data.bottomOfTurn)),
        "stop"           -> pointJson(Some(data.stop)),
      ),
      "rotation"  -> Json.fromDoubleOrNull(data.degreesOfRotation.value),
      "direction" -> Json.fromString(data.turnDirection.productPrefix.toLowerCase),
    )

  private def pointJson(point: Option[EventPoint]): Json =
    point.fold(Json.Null) { event =>
      Json.obj(
        "index"    -> event.index.asJson,
        "altitude" -> Json.fromDoubleOrNull(event.altitude),
      )
    }

}
