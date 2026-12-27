package com.colofabrix.scala.beesight.output.explorer

/**
 * Colours, marker styles and contrast rules shared by the chart series.
 */
private[explorer] object PlotStyle {

  val blue   = "rgb(31, 119, 180)"
  val orange = "rgb(255, 127, 14)"
  val green  = "rgb(44, 160, 44)"
  val red    = "rgb(214, 39, 40)"
  val purple = "rgb(148, 103, 189)"
  val brown  = "rgb(140, 86, 75)"
  val pink   = "rgb(227, 119, 194)"
  val grey   = "rgb(127, 127, 127)"
  val olive  = "rgb(188, 189, 34)"
  val cyan   = "rgb(23, 190, 207)"
  val indigo = "rgb(102, 51, 153)"
  val gold   = "rgb(255, 215, 0)"
  val teal   = "rgb(0, 128, 128)"
  val rose   = "rgb(204, 102, 119)"
  val sky    = "rgb(102, 204, 238)"

  val jumpMarkerSymbol = "diamond"
  val swoopMarkerSymbol = "pin"
  val markerSize        = 12
  val lineWidth         = 1.5
  val defaultAxisText   = "rgb(68, 68, 68)"

  def axisTextColor(color: String): String =
    val rgbPattern = raw"rgb\((\d+),\s*(\d+),\s*(\d+)\)".r
    val matched    = rgbPattern.findFirstMatchIn(color)

    matched match {
      case None =>
        color

      case Some(found) =>
        val rgb = List(found.group(1).toInt, found.group(2).toInt, found.group(3).toInt)
        legibleChannels(rgb)
          .fold(defaultAxisText)(formatRgb)
    }

  private def legibleChannels(rgb: List[Int]): Option[List[Int]] =
    val scales     = Iterator.iterate(1.0)(scale => scale - 0.02)
    val candidates = scales.takeWhile(_ >= 0.20)

    candidates
      .map(scale => scaledChannels(rgb, scale))
      .find(channels => whiteContrast(channels) >= 4.6)

  private def scaledChannels(rgb: List[Int], scale: Double): List[Int] =
    rgb.map { channel =>
      math.round(channel * scale).toInt
    }

  private def formatRgb(channels: List[Int]): String =
    channels.mkString("rgb(", ", ", ")")

  private def whiteContrast(channels: List[Int]): Double =
    val List(red, green, blue) = channels
    val luminance =
      0.2126 * linearChannel(red) +
      0.7152 * linearChannel(green) +
      0.0722 * linearChannel(blue)

    1.05 / (luminance + 0.05)

  private def linearChannel(value: Int): Double =
    val channel = value / 255.0

    if channel <= 0.04045 then
      channel / 12.92
    else
      math.pow((channel + 0.055) / 1.055, 2.4)

}
