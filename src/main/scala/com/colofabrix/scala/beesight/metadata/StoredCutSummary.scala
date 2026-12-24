package com.colofabrix.scala.beesight.metadata

import io.circe.{ Decoder, Encoder }

/**
 * Summary of a cut operation applied to the input file.
 */
final case class StoredCutSummary(
  applied: Boolean,
  totalPoints: Long,
  retainedPoints: Long,
  firstRetainedIndex: Long,
  lastRetainedIndex: Long,
) derives Encoder.AsObject, Decoder
