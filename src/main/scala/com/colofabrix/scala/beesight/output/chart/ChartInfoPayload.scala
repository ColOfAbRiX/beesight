package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.*
import io.circe.Json
import io.circe.syntax.*
import java.time.format.DateTimeFormatter
import java.time.{ Duration, ZoneId }
import java.util.Locale

/**
 * Builds the data payload the flight view renders around the chart: summary, vital stats, stage and swoop tables.
 */
private[chart] object ChartInfoPayload {

  private val summaryClock =
    DateTimeFormatter.ofPattern("d MMM yyyy HH:mm", Locale.UK)
      .withZone(ZoneId.systemDefault())

  private val statsClock =
    DateTimeFormatter.ofPattern("d MMM yyyy HH:mm:ss", Locale.UK)
      .withZone(ZoneId.systemDefault())

  def json(state: ChartState[?], swoop: Option[SwoopData]): Json =
    Json.obj(
      "summary" -> summaryJson(state),
      "vital"   -> vitalJson(state),
      "stages" ->
      Json.obj(
        "takeoff"  -> pointJson(state.stages.takeoff),
        "freefall" -> pointJson(state.stages.freefall),
        "canopy"   -> pointJson(state.stages.canopy),
        "landing"  -> pointJson(state.stages.landing),
      ),
      "swoop" -> swoop.fold(Json.Null)(swoopJson),
    )

  private def summaryJson(state: ChartState[?]): Json =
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

    val recordingJson =
      for
        from <- start
        to   <- end
        elapsed = durationText(Duration.between(from, to))
      yield text(elapsed)

    val freefallJson =
      for
        exit   <- stages.freefall
        canopy <- stages.canopy
        freefallTime = durationText(Duration.between(exit.time, canopy.time))
      yield text(s"freefall $freefallTime")

    val canopyJson =
      for
        canopy  <- stages.canopy
        landing <- stages.landing
        canopyTime = durationText(Duration.between(canopy.time, landing.time))
      yield text(s"canopy $canopyTime")

    val parts =
      List(
        start.map(at => text(summaryClock.format(at))),
        recordingJson,
        stages.freefall.map(point => altitudeJson(point.altitude)),
        freefallJson,
        canopyJson,
      ).flatten

    Json.obj("parts" -> Json.fromValues(parts))

  private def vitalJson(state: ChartState[?]): Json =
    val stages = state.stages

    val recordingDuration =
      for
        from <- state.times.headOption
        to   <- state.times.lastOption
        recordingTime = statsDuration(Duration.between(from, to))
      yield recordingTime

    val deploymentHeight =
      for
        canopy  <- stages.canopy
        landing <- stages.landing
        height = canopy.altitude - landing.altitude
      yield altitudeJson(height)

    val freefallDuration =
      for
        exit   <- stages.freefall
        canopy <- stages.canopy
        freefallTime = statsDuration(Duration.between(exit.time, canopy.time))
      yield freefallTime

    val canopyDuration =
      for
        canopy  <- stages.canopy
        landing <- stages.landing
        canopyTime = statsDuration(Duration.between(canopy.time, landing.time))
      yield canopyTime

    Json.obj(
      "exitTime" -> stages.freefall.fold(Json.Null) { point =>
        val formattedTime = statsClock.format(point.time)
        text(formattedTime)
      },
      "recording"    -> recordingDuration.fold(Json.Null)(text),
      "exitAltitude" -> stages.freefall.fold(Json.Null)(point => altitudeJson(point.altitude)),
      "deployment"   -> deploymentHeight.getOrElse(Json.Null),
      "freefall"     -> freefallDuration.fold(Json.Null)(text),
      "canopy"       -> canopyDuration.fold(Json.Null)(text),
    )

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
      "direction" -> Json.fromString(data.turnDirection.productPrefix),
    )

  private def pointJson(point: Option[EventPoint]): Json =
    point.fold(Json.Null) { event =>
      Json.obj(
        "index"    -> event.index.asJson,
        "altitude" -> Json.fromDoubleOrNull(event.altitude),
      )
    }

  private def text(value: String): Json = Json.obj("text" -> Json.fromString(value))

  private def altitudeJson(metres: Double): Json = Json.obj("metres" -> Json.fromDoubleOrNull(metres))

  private def durationText(duration: Duration): String =
    val total   = math.max(0L, duration.getSeconds)
    val hours   = total / 3600
    val minutes = (total % 3600) / 60
    val seconds = total % 60
    if hours > 0 then s"$hours h ${"%02d".format(minutes)} min"
    else if minutes > 0 then s"$minutes min ${"%02d".format(seconds)} s"
    else s"$seconds s"

  private def statsDuration(duration: Duration): String =
    val total   = math.max(0L, duration.getSeconds)
    val hours   = total / 3600
    val minutes = (total % 3600) / 60
    val seconds = total % 60
    if hours > 0 then s"${hours}h ${"%02d".format(minutes)}min ${"%02d".format(seconds)}sec"
    else s"${minutes}min ${"%02d".format(seconds)}sec"

}
