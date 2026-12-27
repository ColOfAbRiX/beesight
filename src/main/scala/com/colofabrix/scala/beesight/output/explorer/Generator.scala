package com.colofabrix.scala.beesight.output.explorer

import com.colofabrix.scala.beesight.config.Config
import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.detection.readers.*
import com.colofabrix.scala.beesight.model.{ AirData, WindProfile }
import com.colofabrix.scala.beesight.pipeline.Stage
import com.colofabrix.scala.beesight.{ IOConfig, * }
import java.nio.file.{ Files, Path }
import java.time.Instant

/**
 * Generates an interactive HTML chart showing the flight traces with toggleable lines and the detected points.
 */
final private[beesight] class Generator private (config: Config) {

  /**
   * Returns a pipe that generates an HTML chart from the stream of points, enriched with the flight metrics and the
   * swoop analysis when they are available.
   */
  def chartPipe[A: PointReader](
    chartHtml: Path,
    metrics: Option[Vector[FlightMetric]],
    swoop: Option[SwoopData],
    wind: Option[WindProfile],
    position: A => Option[(Double, Double)],
  ): fs2.Pipe[IOConfig, (FlightEvents, A), Nothing] =
    stream =>
      val chartName =
        chartHtml
          .getFileName
          .toString
      val baseName = chartName.stripSuffix(".html")
      val fileName = s"$baseName.csv"

      if config.command.stages.contains(Stage.Charts) && !config.global.dryRun then
        stream
          .fold(ReportState.empty[A])(updateChartState[A](position))
          .evalMap { state =>
            val alignedMetrics = Generator.alignMetrics(metrics, state.times)
            val airData        = AirData(
              wind,
              Some(config.detectionConfig.metrics.mass.value),
              Some(config.detectionConfig.metrics.planformArea.value),
              config.detectionConfig.metrics.slopeHalfWindow,
            )
            for
              _    <- IOConfig.blocking(Files.createDirectories(chartHtml.getParent))
              html <- IOConfig.blocking(HtmlBuilder.build(state, alignedMetrics, swoop, airData, fileName))
              _    <- IOConfig.blocking(Files.writeString(chartHtml, html))
            yield ()
          }
          .drain
      else
        stream.drain

  private def updateChartState[A: PointReader](
    position: A => Option[(Double, Double)],
  )(state: ReportState[A],
    data: (FlightEvents, A),
  ): ReportState[A] =
    val (events, point) = data
    val (lat, lon)      = position(point).getOrElse((0.0, 0.0))
    ReportState(
      times = state.times :+ point.time,
      altitudes = state.altitudes :+ point.altitude,
      velDs = state.velDs :+ point.speed.vertical,
      lats = state.lats :+ lat,
      lons = state.lons :+ lon,
      stages = events,
    )

}

private[beesight] object Generator {

  def apply(config: Config): Generator =
    new Generator(config)

  private[explorer] def alignMetrics(
    metrics: Option[Vector[FlightMetric]],
    times: Vector[Instant],
  ): Option[Vector[FlightMetric]] =
    metrics.map { rows =>
      times.headOption match
        case None       => Vector.empty
        case Some(from) =>
          val to = times.last
          rows.filter { row =>
            !row.time.isBefore(from) && !row.time.isAfter(to)
          }
    }

}
