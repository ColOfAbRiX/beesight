package com.colofabrix.scala.beesight.metadata

import com.colofabrix.scala.beesight.detection.model.*
import com.colofabrix.scala.beesight.model.{ WindLevel, WindProfile }
import com.colofabrix.scala.beesight.metadata.StoredConversions.*
import io.circe.Json
import io.circe.syntax.*
import java.time.Instant
import org.scalacheck.Arbitrary
import org.scalatest.freespec.AnyFreeSpec
import org.scalatest.matchers.should.Matchers
import org.scalatestplus.scalacheck.ScalaCheckPropertyChecks

class MetadataFileSpec extends AnyFreeSpec with Matchers with ScalaCheckPropertyChecks {

  private given Arbitrary[Instant] =
    Arbitrary(org.scalacheck.Gen.chooseNum(0L, 4102444800000L).map(Instant.ofEpochMilli))

  private given Arbitrary[StoredPoint] =
    Arbitrary {
      for
        index    <- org.scalacheck.Gen.chooseNum(0L, Long.MaxValue)
        time     <- Arbitrary.arbitrary[Instant]
        altitude <- org.scalacheck.Gen.chooseNum(-10000.0, 10000.0)
        north    <- org.scalacheck.Gen.chooseNum(-10000.0, 10000.0)
        east     <- org.scalacheck.Gen.chooseNum(-10000.0, 10000.0)
        vertical <- org.scalacheck.Gen.chooseNum(-10000.0, 10000.0)
      yield
        StoredPoint(index, time, altitude, north, east, vertical)
    }

  private given Arbitrary[StoredFlightEvents] =
    Arbitrary {
      for
        takeoff  <- org.scalacheck.Gen.option(Arbitrary.arbitrary[StoredPoint])
        freefall <- org.scalacheck.Gen.option(Arbitrary.arbitrary[StoredPoint])
        canopy   <- org.scalacheck.Gen.option(Arbitrary.arbitrary[StoredPoint])
        landing  <- org.scalacheck.Gen.option(Arbitrary.arbitrary[StoredPoint])
      yield
        StoredFlightEvents(takeoff, freefall, canopy, landing)
    }

  private given Arbitrary[StoredCutSummary] =
    Arbitrary {
      for
        applied <- Arbitrary.arbitrary[Boolean]
        total   <- org.scalacheck.Gen.chooseNum(0L, Long.MaxValue)
        kept    <- org.scalacheck.Gen.chooseNum(0L, Long.MaxValue)
        first   <- org.scalacheck.Gen.chooseNum(0L, Long.MaxValue)
        last    <- org.scalacheck.Gen.chooseNum(0L, Long.MaxValue)
      yield
        StoredCutSummary(applied, total, kept, first, last)
    }

  private given Arbitrary[MetadataFile] =
    Arbitrary {
      for
        version    <- org.scalacheck.Gen.identifier
        configHash <- org.scalacheck.Gen.identifier
        jumpevents <- org.scalacheck.Gen.option(Arbitrary.arbitrary[StoredFlightEvents])
        cut        <- org.scalacheck.Gen.option(Arbitrary.arbitrary[StoredCutSummary])
        levels <- org.scalacheck.Gen.listOf(
                    for
                      altitude  <- org.scalacheck.Gen.chooseNum(0.0, 6000.0)
                      speed     <- org.scalacheck.Gen.chooseNum(0.0, 60.0)
                      direction <- org.scalacheck.Gen.chooseNum(0.0, 359.9)
                    yield WindLevel(altitude, speed, direction),
                  )
        wind <- org.scalacheck.Gen.option(WindProfile(levels))
        jumperMass   <- org.scalacheck.Gen.option(org.scalacheck.Gen.chooseNum(40.0, 150.0))
        planformArea <- org.scalacheck.Gen.option(org.scalacheck.Gen.chooseNum(1.0, 3.0))
      yield
        MetadataFile(version, ConfigHash.of(configHash), jumpevents, cut, wind, jumperMass, planformArea)
    }

  private val at    = Instant.parse("2026-01-15T10:00:00Z")
  private val point = EventPoint(7, 1200.5, at, GeoVector(1.5, -2.5, 40.0))
  private val events =
    FlightEvents(
      takeoff = Some(point),
      freefall = Some(point.copy(index = 8)),
      canopy = Some(point.copy(index = 9)),
      landing = Some(point.copy(index = 10)),
    )
  private val cutSummary = StoredCutSummary(true, 5000, 2000, 1000, 2999)
  private val windProfile =
    WindProfile(List(WindLevel(500.0, 8.0, 270.0), WindLevel(3000.0, 14.5, 315.0)))
  private val metadataFile =
    MetadataFile(
      "1.0.0",
      configHash = ConfigHash.of("hash-a"),
      jumpevents = Some(events.toStored),
      cut = Some(cutSummary),
      wind = Some(windProfile),
      jumperMass = Some(90.0),
      planformArea = Some(2.0),
    )

  "MetadataFile JSON codecs" - {

    "round-trip any metadata file losslessly" in {
      forAll { (file: MetadataFile) =>
        val actual = MetadataFileJson.decode(MetadataFileJson.encodeToString(file))

        actual shouldBe Right(file)
      }
    }

    "ignore unknown fields when decoding" in {
      val json = MetadataFileJson.encodeJson(metadataFile).deepMerge(Json.obj("futureField" := Json.fromInt(1)))

      val actual = MetadataFileJson.decode(json.noSpaces)

      actual shouldBe Right(metadataFile)
    }

    "decode files with obsolete sections as empty" in {
      val obsolete =
        Json.obj(
          "beesightVersion" := "1.0.0",
          "sections"        := Json.obj("jumpevents" := Json.obj(), "metrics" := Json.obj()),
        )

      val actual = MetadataFileJson.decode(obsolete.noSpaces)

      actual.isLeft shouldBe true
    }

    "leave the wind fields out when the flight carries no wind data" in {
      val encoded = MetadataFileJson.encodeJson(MetadataFile.forInput("1.0.0"))

      List("wind", "jumperMass", "planformArea").foreach(field => encoded.hcursor.downField(field).focus shouldBe None)
    }

    "round-trip the stored wind, jumper mass and planform area" in {
      val actual = MetadataFileJson.decode(MetadataFileJson.encodeToString(metadataFile))

      actual shouldBe Right(metadataFile)
    }

  }

  "MetadataFile" - {

    "fresh detection requires a matching config hash" in {
      val stale = metadataFile.configHash === ConfigHash.of("wrong")
      val fresh = metadataFile.configHash === ConfigHash.of("hash-a")

      stale shouldBe false
      fresh shouldBe true
    }

  }

  "ConfigHash" - {

    "matches the known SHA-256 digest" in {
      val expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"

      val actual = ConfigHash.sha256("abc")

      actual.value shouldBe expected
    }

  }

}
