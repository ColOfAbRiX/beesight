package com.colofabrix.scala.beesight.pipeline

import com.colofabrix.scala.beesight.detection.readers.*
import com.colofabrix.scala.beesight.model.WindProfile
import com.colofabrix.scala.beesight.wind.OpenMeteoWind
import com.colofabrix.scala.beesight.IOConfig

/**
 * Looks up the winds aloft for a flight: reuses the wind already stored in the metadata file, otherwise asks the online
 * archive for the first position and instant of the track. Every failure yields no wind at all.
 */
object WindStage {

  def run[A: FlysightReader](points: Vector[A], cached: Option[WindProfile]): IOConfig[Option[WindProfile]] =
    cached match
      case Some(profile) =>
        IOConfig.pure(Some(profile))
      case None =>
        referencePoint(points) match
          case Some((latitude, longitude, instant)) if lookupEnabled =>
            OpenMeteoWind.fetch(latitude, longitude, instant).to[IOConfig]
          case _ =>
            IOConfig.pure(None)

  /**
   * Tests switch the lookup off with `-Dbeesight.wind=off` so the suite never reaches the network.
   */
  private def lookupEnabled: Boolean =
    val setting =
      sys
        .props
        .get("beesight.wind")
    !setting.contains("off")

  private def referencePoint[A: FlysightReader](points: Vector[A]): Option[(Double, Double, java.time.Instant)] =
    val reader = FlysightReader[A]
    points
      .find { point => 
        reader.lat(point) != 0.0 && reader.lon(point) != 0.0
      }
      .map { point => 
        (reader.lat(point), reader.lon(point), PointReader[A].time(point))
      }

}
