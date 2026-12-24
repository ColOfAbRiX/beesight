package com.colofabrix.scala.beesight.metadata

import io.circe.{ Decoder, Encoder }

/**
 * Swoop metrics flattened for JSON storage.
 */
final case class StoredSwoopData(
  turnInitiation: StoredPoint,
  rolloutStart: StoredPoint,
  maxVerticalSpeed: StoredSpeedAtAltitude,
  maxTotalSpeed: StoredSpeedAtAltitude,
  maxHorizontalSpeed: StoredSpeedAtAltitude,
  degreesOfRotation: Double,
  turnDirection: String,
  timeToExecuteTurnMillis: Long,
  ground: Double,
  patternEntry: StoredPoint,
  divePoint: StoredPoint,
  stop: StoredPoint,
  bottomOfTurn: StoredPoint,
) derives Encoder.AsObject, Decoder
