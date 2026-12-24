package com.colofabrix.scala.beesight.metadata

import io.circe.{ Decoder, Encoder }

/**
 * The detected flight stage points flattened for JSON storage.
 */
final case class StoredFlightEvents(
  takeoff: Option[StoredPoint],
  freefall: Option[StoredPoint],
  canopy: Option[StoredPoint],
  landing: Option[StoredPoint],
) derives Encoder.AsObject, Decoder
