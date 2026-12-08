package com.colofabrix.scala.beesight.metadata

import com.colofabrix.scala.beesight.model.WindProfile
import io.circe.{ Decoder, Encoder }

/**
 * Metadata file `<base>.csv.meta`
 */
final case class MetadataFile(
  beesightVersion: String,
  configHash: ConfigHash,
  jumpevents: Option[StoredFlightEvents],
  cut: Option[StoredCutSummary],
  wind: Option[WindProfile],
  jumperMass: Option[Double],
  planformArea: Option[Double],
) derives Encoder.AsObject, Decoder

object MetadataFile {

  def forInput(version: String): MetadataFile =
    MetadataFile(version, ConfigHash.of(""), None, None, None, None, None)

}
