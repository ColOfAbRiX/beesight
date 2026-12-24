package com.colofabrix.scala.beesight.metadata

import io.circe.{ Decoder, Encoder }

/**
 * A speed magnitude at a given altitude and stream position, flattened for JSON storage.
 */
final case class StoredSpeedAtAltitude(
  idx: Long,
  speed: Double,
  altitude: Double,
) derives Encoder.AsObject, Decoder
