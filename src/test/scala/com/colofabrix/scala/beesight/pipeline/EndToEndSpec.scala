package com.colofabrix.scala.beesight.pipeline

import cats.effect.unsafe.implicits.global
import com.colofabrix.scala.beesight.FlightFileRunner
import com.colofabrix.scala.beesight.config.{ Command, Config }
import com.colofabrix.scala.beesight.detection.config.Speed
import com.colofabrix.scala.beesight.metadata.{ MetadataFile, MetadataFileJson, StoredSwoopData }
import io.circe.{ Json, parser }
import java.io.ByteArrayInputStream
import java.nio.charset.StandardCharsets
import java.nio.file.{ Files, Path, Paths }
import java.util.Base64
import java.util.zip.GZIPInputStream
import org.scalatest.freespec.AnyFreeSpec
import org.scalatest.matchers.should.Matchers
import scala.jdk.CollectionConverters.*

class EndToEndSpec extends AnyFreeSpec with Matchers {

  private val sampleZip = Paths.get("beesight-formats", "src", "test", "resources", "flysight_sample.zip")

  // The suite never calls the online wind archive; the pipeline's lookup is switched off for the test JVM.
  System.setProperty("beesight.wind", "off")

  private def withWorkspace(name: String)(f: (Path, Path, Path) => Unit): Unit =
    val dir       = Files.createTempDirectory(s"beesight-e2e-$name")
    val inputDir  = Files.createDirectories(dir.resolve("in"))
    val outputDir = dir.resolve("out")
    val inputFile = Files.copy(sampleZip, inputDir.resolve(sampleZip.getFileName))
    try {
      f(inputFile, inputDir, outputDir)
    } finally {
      Files
        .walk(dir)
        .iterator()
        .asScala
        .toList
        .reverse
        .foreach(Files.deleteIfExists)
      ()
    }

  private def configFor(inputDir: Path, outputDir: Path, command: Command, config: Config = Config.default): Config =
    config.copy(
      global = config.global.copy(input = inputDir, output = Some(outputDir)),
      command = command,
    )

  private def run(
    inputFile: Path,
    inputDir: Path,
    outputDir: Path,
    command: Command,
    config: Config = Config.default,
  ): Unit =
    FlightFileRunner
      .processFile(inputFile)
      .run(configFor(inputDir, outputDir, command, config))
      .unsafeRunSync()

  private def metadataFileOf(inputFile: Path): Path =
    inputFile.resolveSibling(s"${inputFile.getFileName}.meta")

  private def readMetadataFile(inputFile: Path): Option[MetadataFile] =
    for
      content      <- Option(Files.readString(metadataFileOf(inputFile))).filter(_.nonEmpty)
      metadataFile <- MetadataFileJson.decode(content).toOption
    yield metadataFile

  /** The air data object embedded in the generated page, the wind, jumper mass and planform area handover to the report. */
  private def pageOf(html: String): Option[Json] =
    val marker = "    var airData = "
    val start  = html.indexOf(marker)
    if start < 0 then None
    else
      val from = start + marker.length
      val to   = html.indexOf(';', from)
      parser.parse(html.slice(from, to)).toOption

  "running analyse" - {

    "produces every output file and the metadata file" in withWorkspace("analyse") { (inputFile, inputDir, outputDir) =>
      val expectedMetadataFile = metadataFileOf(inputFile)

      run(inputFile, inputDir, outputDir, Command.Analyse)

      Files.isRegularFile(outputDir.resolve("in").resolve("flysight_sample.csv")) shouldBe true
      Files.isRegularFile(outputDir.resolve("in").resolve("flysight_sample.metrics.csv")) shouldBe true
      Files.isRegularFile(outputDir.resolve("in").resolve("flysight_sample.swoop.json")) shouldBe true
      Files.isRegularFile(outputDir.resolve("in").resolve("flysight_sample.html")) shouldBe true
      Files.isRegularFile(expectedMetadataFile) shouldBe true

      val html = Files.readString(outputDir.resolve("in").resolve("flysight_sample.html"))
      html should include("var optionGz = ")

      val metrics = Files.readString(outputDir.resolve("in").resolve("flysight_sample.metrics.csv"))
      metrics.linesIterator.next() should startWith("time,altitude,vertical_speed,")

      val swoop =
        parser.decode[io.circe.Json](
          Files.readString(outputDir.resolve("in").resolve("flysight_sample.swoop.json")),
        )

      swoop.isRight shouldBe true

      val metadataFile = readMetadataFile(inputFile)
      metadataFile.map(_.jumpevents.isDefined) shouldBe Some(true)
      metadataFile.map(_.cut.isDefined) shouldBe Some(true)
      metadataFile.flatMap(_.wind) shouldBe None
      metadataFile.flatMap(_.jumperMass) shouldBe Some(90.0)
      metadataFile.flatMap(_.planformArea) shouldBe Some(2.0)

      val page = pageOf(html)
      page.flatMap(_.hcursor.downField("jumperMass").as[Double].toOption) shouldBe Some(90.0)
      page.flatMap(_.hcursor.downField("planformArea").as[Double].toOption) shouldBe Some(2.0)
      page.flatMap(_.hcursor.downField("wind").focus) shouldBe None
    }

    "takes the swoop ground from the landing point detected for the flight" in withWorkspace("swoop-ground") { (inputFile, inputDir, outputDir) =>
      run(inputFile, inputDir, outputDir, Command.Analyse)

      val landingAltitude =
        readMetadataFile(inputFile)
          .flatMap(_.jumpevents)
          .flatMap(_.landing)
          .map(_.altitude)

      val swoopGround =
        parser
          .decode[StoredSwoopData](Files.readString(outputDir.resolve("in").resolve("flysight_sample.swoop.json")))
          .toOption
          .map(_.ground)

      swoopGround shouldBe landingAltitude
    }

    "writes nothing on a dry run" in withWorkspace("dryrun") { (inputFile, inputDir, outputDir) =>
      val dryRun = Config.default.copy(global = Config.default.global.copy(dryRun = true))

      run(inputFile, inputDir, outputDir, Command.Analyse, dryRun)

      val written =
        Option
          .when(Files.isDirectory(outputDir)) {
            Files
              .walk(outputDir)
              .iterator()
              .asScala
              .toList
          }
          .getOrElse(Nil)

      written.filter(p => Files.isRegularFile(p)) shouldBe empty
      Files.exists(metadataFileOf(inputFile)) shouldBe false
    }

  }

  "running commands in a chain" - {

    "reuses the cached analysis when nothing changed" in withWorkspace("reuse") { (inputFile, inputDir, outputDir) =>
      run(inputFile, inputDir, outputDir, Command.Analyse)
      val metadataFileBefore = Files.readString(metadataFileOf(inputFile))

      run(inputFile, inputDir, outputDir, Command.Swoop)

      val metadataFileAfter = Files.readString(metadataFileOf(inputFile))

      metadataFileAfter shouldBe metadataFileBefore
    }

    "invalidates the detection section when the detection configuration changes" in withWorkspace("stale-config") { (inputFile, inputDir, outputDir) =>
      run(inputFile, inputDir, outputDir, Command.Analyse)
      val metadataFileBefore = readMetadataFile(inputFile)
      val oldHash            = metadataFileBefore.map(_.configHash)

      val base      = Config.default
      val tunedBase = base.detectionConfig.jumpevents
      val tunedConfig =
        base.copy(
          detectionConfig = base
            .detectionConfig
            .copy(
              jumpevents = tunedBase.copy(canopy = tunedBase.canopy.copy(verticalSpeedThreshold = Speed(12.0))),
            ),
        )

      run(inputFile, inputDir, outputDir, Command.Metrics, tunedConfig)

      val metadataFileAfter = readMetadataFile(inputFile)
      val newHash           = metadataFileAfter.map(_.configHash)

      newHash should not be oldHash
      metadataFileAfter.flatMap(_.jumpevents) shouldBe defined
    }

  }

  "running the chart on a trimmed jump" - {
    List("trimmed_16-33-08.CSV", "trimmed_13-35-01.CSV").foreach { fixture =>
      s"plots the dive of $fixture to its own landing altitude" in withCsv(fixture) {
        (inputFile, inputDir, outputDir) =>
          run(inputFile, inputDir, outputDir, Command.Analyse)

          val metadata   = readMetadataFile(inputFile)
          val landingAlt = metadata.flatMap(_.jumpevents).flatMap(_.landing).map(_.altitude)
          val cutOffset  = metadata.flatMap(_.cut).map(_.firstRetainedIndex)
          val html       = Files.readString(outputDir.resolve("in").resolve(chartNameOf(inputFile)))
          val option     = chartOptionOf(html)
          val markerAlt  = landingMarkerAltitudeOf(option)
          val profileTail = lastAltitudeOf(option)

          cutOffset.exists(offset => offset > 0) shouldBe true
          landingAlt shouldBe defined
          val expected = landingAlt.getOrElse(0.0)
          markerAlt.exists(value => math.abs(value - expected) <= 5.0) shouldBe true
          profileTail.exists(value => math.abs(value - expected) <= 5.0) shouldBe true
          html should include("var swoopGz = \"")
          html should include("id=\"swoop-plots\"")
      }
    }
  }

  private def withCsv(fixture: String)(f: (Path, Path, Path) => Unit): Unit =
    val source    = Paths.get("src", "test", "resources", fixture)
    val dir       = Files.createTempDirectory(s"beesight-csv-$fixture")
    val inputDir  = Files.createDirectories(dir.resolve("in"))
    val outputDir = dir.resolve("out")
    val inputFile = Files.copy(source, inputDir.resolve(source.getFileName))
    try {
      f(inputFile, inputDir, outputDir)
    } finally {
      Files
        .walk(dir)
        .iterator()
        .asScala
        .toList
        .reverse
        .foreach(Files.deleteIfExists)
      ()
    }

  private def chartNameOf(inputFile: Path): String =
    inputFile.getFileName.toString.stripSuffix(".CSV") + ".html"

  private def chartOptionOf(html: String): Json =
    val encoded =
      "var optionGz = \"([^\"]+)\"".r
        .findFirstMatchIn(html)
        .map(_.group(1))
        .getOrElse(fail("the page carries no chart payload"))
    val compressed = new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder.decode(encoded)))
    val decoded    = new String(compressed.readAllBytes(), StandardCharsets.UTF_8)
    parser.decode[Json](decoded).fold(fail("the chart payload is not valid JSON", _), identity)

  private def landingMarkerAltitudeOf(option: Json): Option[Double] =
    option
      .hcursor
      .downField("series")
      .as[List[Json]]
      .getOrElse(Nil)
      .flatMap(_.hcursor.downField("data").as[List[Json]].getOrElse(Nil))
      .filter(_.isObject)
      .filter(_.hcursor.get[String]("name").contains("Landing"))
      .flatMap(_.hcursor.downField("value").as[List[Double]].toOption)
      .headOption
      .flatMap(_.lift(1))

  private def lastAltitudeOf(option: Json): Option[Double] =
    option
      .hcursor
      .downField("series")
      .as[List[Json]]
      .getOrElse(Nil)
      .find(_.hcursor.get[String]("name").contains("Altitude (m)"))
      .flatMap(_.hcursor.downField("data").as[List[Json]].toOption)
      .flatMap(_.filter(_.isArray).lastOption)
      .flatMap(_.asArray.flatMap(_.lift(1)))
      .flatMap(_.asNumber)
      .map(_.toDouble)

}
