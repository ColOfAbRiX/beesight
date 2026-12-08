package com.colofabrix.scala.beesight.model

import io.circe.{ Decoder, Encoder }

/**
 * Wind at one altitude: speed in m/s and direction the wind blows from, in degrees.
 *
 * @param altitude Height above mean sea level, in metres
 * @param speed Wind speed, in metres per second
 * @param direction Meteorological direction the wind blows from, in degrees
 */
final case class WindLevel(
  altitude: Double,
  speed: Double,
  direction: Double,
) derives Encoder, Decoder

/**
 * Wind sampled by altitude, ordered from the lowest level up.
 */
final case class WindProfile(
  levels: List[WindLevel],
) derives Encoder, Decoder

/**
 * The air data a report page needs to offer a wind correction: the wind table, when one was found, the jumper mass and
 * planform area used by the aerodynamic coefficients, and the half-size of the least-squares window the coefficients
 * are smoothed over.
 */
final case class AirData(
  wind: Option[WindProfile],
  jumperMass: Option[Double],
  planformArea: Option[Double],
  slopeHalfWindow: Int,
) derives Encoder
