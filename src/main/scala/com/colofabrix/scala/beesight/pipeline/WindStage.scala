package com.colofabrix.scala.beesight.pipeline

import com.colofabrix.scala.beesight.detection.readers.*
import com.colofabrix.scala.beesight.model.WindProfile
import com.colofabrix.scala.beesight.wind.OpenMeteoWind
import com.colofabrix.scala.beesight.IOConfig
import java.time.Instant

/**
 * Looks up the winds aloft for a flight: reuses the wind already stored in the metadata file, otherwise asks the online
 * archive for the first position and instant of the track. Every failure yields no wind at all.
 */
object WindStage {

  private final case class ReferencePoint(
    latitude: Double,
    longitude: Double,
    instant: Instant,
  )

  def run[A: FlysightReader](points: Vector[A], cached: Option[WindProfile]): IOConfig[Option[WindProfile]] =
    cached match
      case Some(profile) =>
        IOConfig.pure(Some(profile))
      case None =>
        referencePoint(points) match
          case Some(reference) if lookupEnabled =>
            OpenMeteoWind.fetch(reference.latitude, reference.longitude, reference.instant).to[IOConfig]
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

  private def referencePoint[A: FlysightReader](points: Vector[A]): Option[ReferencePoint] =
    val reader = FlysightReader[A]

    points
      .find { point =>
        reader.lat(point) != 0.0 && reader.lon(point) != 0.0
      }
      .map { point =>
        val latitude = reader.lat(point)
        val longitude = reader.lon(point)
        val instant = PointReader[A].time(point)
        ReferencePoint(latitude, longitude, instant)
      }

}
