package com.colofabrix.scala.beesight.metadata

import io.circe.{ Decoder, Encoder }
import java.time.Instant

/**
 * A flight point flattened for JSON storage.
 */
final case class StoredPoint(
  index: Long,
  time: Instant,
  altitude: Double,
  speedNorth: Double,
  speedEast: Double,
  speedVertical: Double,
) derives Encoder.AsObject, Decoder
