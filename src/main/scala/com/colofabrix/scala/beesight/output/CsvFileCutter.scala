package com.colofabrix.scala.beesight.output

import com.colofabrix.scala.beesight.IOConfig
import com.colofabrix.scala.beesight.config.*
import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.output.CsvFileCutter.*
import scala.collection.immutable.Queue

/**
 * Cuts flight data streams to retain only flight-relevant points from takeoff to landing.
 */
final private[beesight] class CsvFileCutter private (config: Config) {

  /**
   * Streaming pipe that cuts data to retain only flight-relevant points
   */
  def cutPipe[F[_], A]: fs2.Pipe[F, RichRow[A], (FlightEvents, A)] =
    stream =>
      stream
        .fold(Vector.empty[RichRow[A]])(_ :+ _)
        .flatMap { allPoints =>
          fs2.Stream.emits(cutVector(allPoints).retained)
        }

  /**
   * Cuts the given points and reports what was kept, for the metadata file.
   */
  def cutVector[A](points: Vector[RichRow[A]]): CutResult[A] =
    val cut      = applyCutting(points)
    val applied  = shouldApplyCut(points, cut)
    val retained = retainedPoints(points, cut, applied)
    val summary  = cutSummary(points, retained, applied)

    val rows = retained.map { case (_, row) => row }

    CutResult(summary, rows)

  private def shouldApplyCut[A](points: Vector[RichRow[A]], cut: Vector[Retained[A]]): Boolean =
    val ratio =
      if points.isEmpty then 1.0
      else cut.size.toDouble / points.size

    ratio >= config.dataCutterConfig.minRetainedPoints.value

  private def retainedPoints[A](
    points: Vector[RichRow[A]],
    cut: Vector[Retained[A]],
    applied: Boolean,
  ): Vector[Retained[A]] =
    if applied then
      cut
    else
      points
        .zipWithIndex
        .map { case (row, index) =>
          (index.toLong, row)
        }

  private def cutSummary[A](points: Vector[RichRow[A]], retained: Vector[Retained[A]], applied: Boolean): CutSummary =
    val firstIndex =
      retained
        .headOption
        .fold(0L) { case (index, _) => index }
    val lastIndex =
      retained
        .lastOption
        .fold(0L) { case (index, _) => index }

    CutSummary(
      applied = applied,
      totalPoints = points.size.toLong,
      retainedPoints = retained.size.toLong,
      firstRetainedIndex = firstIndex,
      lastRetainedIndex = lastIndex,
    )

  private def applyCutting[A](points: Vector[RichRow[A]]): Vector[Retained[A]] =
    fs2.Stream.emits(points)
      .zipWithNext
      .zipWithIndex
      .mapAccumulate(CutterState.empty[A]) { case (state, ((row, nextRow), index)) =>
        processStreamRow(state, row, nextRow, index)
      }
      .flatMap { case (_, pointsToEmit) =>
        fs2.Stream.emits(pointsToEmit)
      }
      .toVector

  private def processStreamRow[A](
    state: CutterState[A],
    row: RichRow[A],
    nextRow: Option[RichRow[A]],
    index: Long,
  ): StreamState[A] =
    val hasNextRow = nextRow.isDefined

    if hasNextRow then
      processPoint(state, row, index)
    else
      val (newState, emitted) = processPoint(state, row, index)
      val flushed             = newState.preBuffer.toVector
      (newState, flushed ++ emitted)

  private def processPoint[A](state: CutterState[A], row: RichRow[A], index: Long): StreamState[A] =
    state.phase match {
      case CutterPhase.BeforeTakeoff => handleBeforeTakeoff(state, row, index)
      case CutterPhase.InFlight      => handleInFlight(state, row, index)
      case CutterPhase.AfterLanding  => handleAfterLanding(state, row, index)
      case CutterPhase.Done          => (state, Vector.empty)
    }

  private def handleBeforeTakeoff[A](state: CutterState[A], row: RichRow[A], index: Long): StreamState[A] =
    val events = row._1
    val takeoffDetected =
      events
        .takeoff
        .map(_.index)
        .exists(takeoffIndex => index >= takeoffIndex)

    val landingPassed =
      events.takeoff.isEmpty &&
      events
        .landing
        .map(_.index)
        .exists(landingIndex => index > landingIndex)

    if takeoffDetected then
      val keepBefore     = config.dataCutterConfig.keepBeforeTakeoff.value
      val bufferedPoints = state.preBuffer.toVector
      val keptPoints     = bufferedPoints.takeRight(keepBefore)
      val newState       = CutterState[A](CutterPhase.InFlight, Queue.empty, afterLandingCount = 0)
      val currentPoint   = (index, row)
      (newState, keptPoints :+ currentPoint)
    else if landingPassed then
      val keptPoints                = state.preBuffer.toVector
      val newState                  = CutterState[A](CutterPhase.AfterLanding, Queue.empty, afterLandingCount = 0)
      val (afterState, afterPoints) = handleAfterLanding(newState, row, index)

      (afterState, keptPoints ++ afterPoints)
    else
      val currentPoint  = (index, row)
      val updatedBuffer = state.preBuffer.enqueue(currentPoint)
      val newState      = CutterState(state.phase, updatedBuffer, state.afterLandingCount)

      (newState, Vector.empty)

  private def handleInFlight[A](state: CutterState[A], row: RichRow[A], index: Long): StreamState[A] =
    val events = row._1
    val isAfterLanding =
      events
        .landing
        .map(_.index)
        .exists(landingIndex => index > landingIndex)

    if isAfterLanding then
      val newState = CutterState[A](CutterPhase.AfterLanding, Queue.empty, 0)
      handleAfterLanding(newState, row, index)
    else
      val currentPoint = (index, row)
      (state, Vector(currentPoint))

  private def handleAfterLanding[A](state: CutterState[A], row: RichRow[A], index: Long): StreamState[A] =
    val keepAfter = config.dataCutterConfig.keepAfterLanding.value

    if state.afterLandingCount >= keepAfter then
      val newState = CutterState(CutterPhase.Done, state.preBuffer, state.afterLandingCount)
      (newState, Vector.empty)
    else
      val currentPoint = (index, row)
      val newState     = CutterState(state.phase, state.preBuffer, state.afterLandingCount + 1)
      (newState, Vector(currentPoint))

}

private[beesight] object CsvFileCutter {

  /**
   * What the cut operation kept from the input, reported to the metadata file.
   */
  final case class CutSummary(
    applied: Boolean,
    totalPoints: Long,
    retainedPoints: Long,
    firstRetainedIndex: Long,
    lastRetainedIndex: Long,
  )

  /**
   * The rows kept by the cut, with the summary of the operation.
   */
  final case class CutResult[A](
    summary: CutSummary,
    retained: Vector[RichRow[A]],
  )

  private type RichRow[A] =
    (FlightEvents, A)

  /**
   * A retained row together with its zero-based position in the input data.
   */
  private type Retained[A] =
    (Long, RichRow[A])

  private type StreamState[A] =
    (CutterState[A], Vector[Retained[A]])

  private enum CutterPhase {
    case BeforeTakeoff
    case InFlight
    case AfterLanding
    case Done
  }

  final private case class CutterState[A](
    phase: CutterPhase,
    preBuffer: Queue[Retained[A]],
    afterLandingCount: Long,
  )

  private object CutterState {

    def empty[A]: CutterState[A] =
      CutterState(CutterPhase.BeforeTakeoff, Queue.empty[Retained[A]], 0)

  }

  def apply(config: Config): CsvFileCutter =
    new CsvFileCutter(config)

  def apply(): IOConfig[CsvFileCutter] =
    IOConfig.ask.map(config => new CsvFileCutter(config))

}
