package com.colofabrix.scala.beesight.output.chart

import com.colofabrix.scala.beesight.detection.model.*
import io.circe.Json
import io.circe.syntax.*
import java.time.{ Duration, Instant }

/**
 * Builds the ECharts option of the chart: layout, axes, legend, zoom and the series of the traces.
 */
private[chart] object ChartOption {

  def option[A](state: ChartState[A], metrics: Option[Vector[FlightMetric]], swoop: Option[SwoopData]): Json =
    val t0 =
      state
        .times
        .headOption
        .getOrElse(Instant.EPOCH)

    val xs =
      state
        .times
        .map(t => Duration.between(t0, t).toMillis / 1000.0)

    val traces  = ChartSeries.traceSpecs(state, metrics)
    val markers = ChartSeries.markerSpecs(state.stages, swoop)

    val xMax =
      xs
        .lastOption
        .map(last => last + math.max(last * 0.02, 0.1))
        .getOrElse(1.0)

    Json.obj(
      "animation" -> Json.False,
      "tooltip"   -> tooltipJson,
      "legend"    -> ChartSeries.legendJson(traces),
      "aria"      -> ariaJson,
      "grid"      -> gridJson(traces),
      "toolbox"   -> Json.obj("show" -> Json.False),
      "xAxis"     -> xAxesJson(xMax),
      "yAxis"     -> yAxesJson(traces),
      "dataZoom"  -> dataZoomJson,
      "brush"     -> brushJson,
      "series"    -> Json.fromValues(ChartSeries.seriesJson(traces, markers, xs, t0)),
      "times" -> Json.fromValues(
        state.times.map(_.toString.asJson),
      ),
    )

  def chartDefaultsJson[A](state: ChartState[A], metrics: Option[Vector[FlightMetric]]): Json =
    val t0 =
      state
        .times
        .headOption
        .getOrElse(Instant.EPOCH)
    val xs =
      state
        .times
        .map(t => Duration.between(t0, t).toMillis / 1000.0)
    val traced =
      ChartSeries.traceSpecs(state, metrics)
        .find(_.unit == "m")
    val exitX   = stageOffset(state, t0, _.freefall).getOrElse(0.0)
    val landing = stageOffset(state, t0, _.landing)
    val groundY = landing.flatMap(clock => groundAt(clock, traced, xs)).getOrElse(0.0)

    Json.obj("exit" -> exitX.asJson, "ground" -> groundY.asJson)

  private def tooltipJson: Json =
    Json.obj(
      "trigger"      -> "axis".asJson,
      "axisPointer"  -> Json.obj("type" -> "cross".asJson, "label" -> Json.obj("show" -> Json.False)),
      "extraCssText" -> "font-size: 11px; padding: 4px 8px;".asJson,
    )

  private def ariaJson: Json =
    Json.obj(
      "enabled" -> Json.True,
      "description" ->
      "Traces of altitude, speeds, coefficients and flight metrics over elapsed time, with detected event markers.".asJson,
    )

  private def gridJson(traces: List[ChartSeries.TraceSpec]): Json =
    Json.obj(
      "left"         -> (traces.count(_.on) * 60).asJson,
      "right"        -> 30.asJson,
      "top"          -> 64.asJson,
      "bottom"       -> 50.asJson,
      "containLabel" -> Json.False,
    )

  private def xAxesJson(xMax: Double): Json =
    Json.arr(
      Json.obj(
        "type"        -> "value".asJson,
        "min"         -> 0.0.asJson,
        "max"         -> xMax.asJson,
        "axisLabel"   -> Json.obj("show" -> Json.False),
        "axisTick"    -> Json.obj("show" -> Json.False),
        "axisPointer" -> Json.obj("label" -> Json.obj("show" -> Json.False)),
      ),
      Json.obj(
        "type"         -> "value".asJson,
        "position"     -> "bottom".asJson,
        "name"         -> "Time from exit (mm:ss)".asJson,
        "nameLocation" -> "middle".asJson,
        "nameGap"      -> 24.asJson,
        "min"          -> 0.0.asJson,
        "max"          -> xMax.asJson,
        "axisLabel"    -> Json.obj("color" -> "#555".asJson, "showMinLabel" -> Json.False),
        "axisTick"     -> Json.obj("show" -> Json.False),
        "axisPointer"  -> Json.obj("label" -> Json.obj("show" -> Json.False)),
      ),
    )

  private def yAxesJson(traces: List[ChartSeries.TraceSpec]): Json =
    Json.arr(
      traces.map { trace =>
        val (axisMin, axisMax) = axisBounds(trace.values)
        Json.obj(
          "type" -> "value".asJson,
          "name" -> trace.unit.asJson,
          "nameLocation" -> "start".asJson,
          "position" -> "left".asJson,
          "offset" -> 0.asJson,
          "show" -> trace.on.asJson,
          "min" -> axisMin.asJson,
          "max" -> axisMax.asJson,
          "axisLine" -> Json.obj("onZero" -> Json.False, "lineStyle" -> Json.obj("color" -> trace.color.asJson)),
          "axisLabel" -> Json.obj("color" -> ChartStyle.axisTextColor(trace.color).asJson),
          "axisTick" -> Json.obj("show" -> Json.False),
          "axisPointer" -> Json.obj("label" -> Json.obj("show" -> Json.False)),
          "nameTextStyle" -> Json.obj("color" -> ChartStyle.axisTextColor(trace.color).asJson, "fontSize" -> 10.asJson),
          "splitLine" -> Json.obj("show" -> Json.False),
        )
      }*,
    )

  private def dataZoomJson: Json =
    Json.arr(
      Json.obj(
        "type"             -> "inside".asJson,
        "xAxisIndex"       -> Json.arr(0.asJson, 1.asJson),
        "moveOnMouseMove"  -> Json.False,
        "moveOnMouseWheel" -> "shift".asJson,
      ),
    )

  private def brushJson: Json =
    Json.obj(
      "xAxisIndex"    -> Json.arr(0.asJson),
      "brushMode"     -> "single".asJson,
      "transformable" -> Json.False,
      "brushStyle" -> Json.obj(
        "color"       -> "rgba(85, 85, 85, 0.08)".asJson,
        "borderColor" -> "#555".asJson,
        "borderWidth" -> 1.asJson,
      ),
    )

  private def stageOffset[A](
    state: ChartState[A],
    t0: Instant,
    point: FlightEvents => Option[EventPoint],
  ): Option[Double] =
    point(state.stages)
      .map(p => Duration.between(t0, p.time).toMillis / 1000.0)

  private def groundAt(clock: Double, traced: Option[ChartSeries.TraceSpec], xs: Vector[Double]): Option[Double] =
    traced
      .map(_.values)
      .flatMap { values =>
        xs
          .zip(values)
          .collectFirst { case (`clock`, y) => y }
      }

  private def axisBounds(values: Seq[Double]): (Double, Double) =
    if values.isEmpty then
      (0.0, 1.0)
    else
      val min = values.min
      val max = values.max
      val pad = math.max((max - min) * 0.02, 0.1)
      (min - pad, max + pad)

}
