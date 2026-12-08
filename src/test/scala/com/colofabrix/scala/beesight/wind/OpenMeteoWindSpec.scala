package com.colofabrix.scala.beesight.wind

import com.colofabrix.scala.beesight.model.WindLevel
import java.time.Instant
import org.scalatest.freespec.AnyFreeSpec
import org.scalatest.matchers.should.Matchers

class OpenMeteoWindSpec extends AnyFreeSpec with Matchers {

  private val instant = Instant.parse("2022-06-12T15:20:00Z")

  private val archiveResponse =
    """{
      |  "hourly": {
      |    "time": ["2022-06-12T14:00", "2022-06-12T15:00", "2022-06-12T16:00"],
      |    "wind_speed_1000hPa": [12.0, 15.6, 13.0],
      |    "wind_direction_1000hPa": [300.0, 337.0, 320.0],
      |    "geopotential_height_1000hPa": [180.0, 182.0, 184.0],
      |    "wind_speed_500hPa": [30.0, 38.1, 31.0],
      |    "wind_direction_500hPa": [290.0, 298.0, 295.0],
      |    "geopotential_height_500hPa": [5840.0, 5847.0, 5850.0]
      |  }
      |}""".stripMargin

  "parsing the archive response" - {

    "takes the wind of the hour closest to the jump, ordered from the lowest level up" in {
      val expected = List(WindLevel(182.0, 15.6, 337.0), WindLevel(5847.0, 38.1, 298.0))

      val actual = OpenMeteoWind.parse(archiveResponse, instant).map(_.levels)

      actual shouldBe Some(expected)
    }

    "skips a pressure level the archive did not answer for" in {
      val partial = archiveResponse.replace("\"wind_speed_500hPa\": [30.0, 38.1, 31.0],", "")

      val actual = OpenMeteoWind.parse(partial, instant).map(_.levels.map(_.altitude))

      actual shouldBe Some(List(182.0))
    }

    "returns nothing when the response carries no usable hour" in {
      val actual = OpenMeteoWind.parse("""{"hourly": {"time": []}}""", instant)

      actual shouldBe None
    }

  }

  "building the archive request" - {

    "asks for every pressure level of the jump day in metres per second and GMT" in {
      val expectedFragments = List(
        "https://historical-forecast-api.open-meteo.com/v1/forecast",
        "latitude=46.1000",
        "longitude=7.2000",
        "start_date=2022-06-12",
        "end_date=2022-06-12",
        "wind_speed_1000hPa",
        "wind_direction_500hPa",
        "geopotential_height_850hPa",
        "wind_speed_unit=ms",
        "timezone=GMT",
        "models=gfs_seamless",
      )

      val actual = OpenMeteoWind.url(46.1, 7.2, instant, "gfs_seamless")

      expectedFragments.foreach(fragment => actual should include(fragment))
    }

  }

}
