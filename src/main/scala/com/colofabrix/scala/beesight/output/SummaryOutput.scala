package com.colofabrix.scala.beesight.output

import cats.Show
import cats.implicits.given
import com.colofabrix.scala.beesight.*
import com.colofabrix.scala.beesight.config.Config
import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.pipeline.Stage
import scala.io.AnsiColor.*

/**
 * Prints detected flight stage summary to standard output.
 */
final private[beesight] class SummaryOutput private (config: Config) {

  /**
   * Streaming pipe that collects the last detection state and prints a human-readable summary.
   */
  def printStagesPipe: fs2.Pipe[IOConfig, (FlightEvents, ?), Nothing] =
    data =>
      if config.command.stages.contains(Stage.JumpEvents) then
        data
          .fold(Option.empty[FlightEvents]) {
            case (_, (events, _)) =>
              Some(extractStages(events))
          }
          .evalMap {
            case Some(stages) => IOConfig.stdout(stages.show)
            case None         => IOConfig.stdout(s"${YELLOW}WARNING!${RESET} No data processed.")
          }
          .drain
      else
        data.drain

  //  Show Instances  //

  given niceOptionShow[A: Show]: Show[Option[A]] =
    _.fold("N/A")(Show[A].show(_))

  given niceDouble: Show[Double] =
    value => f"${value}%.2f"

  given nicePoint: Show[EventPoint] =
    point =>
      val index    = point.index.show
      val altitude = point.altitude.show
      s"point $index at altitude $altitude"

  given niceFlightPoints: Show[FlightEvents] =
    flightPoints =>
      val takeoff  = flightPoints.takeoff.show
      val freefall = flightPoints.freefall.show
      val canopy   = flightPoints.canopy.show
      val landing  = flightPoints.landing.show

      s"""Flight stages detected:
         |    Takeoff:  $takeoff
         |    Freefall: $freefall
         |    Canopy:   $canopy
         |    Landing:  $landing
         |""".stripMargin

  private def extractStages(events: FlightEvents): FlightEvents =
    FlightEvents(
      takeoff = events.takeoff,
      freefall = events.freefall,
      canopy = events.canopy,
      landing = events.landing,
    )

}

private[beesight] object SummaryOutput {

  def apply(config: Config): SummaryOutput =
    new SummaryOutput(config)

}
