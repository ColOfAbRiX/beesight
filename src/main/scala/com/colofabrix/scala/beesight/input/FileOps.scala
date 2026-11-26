package com.colofabrix.scala.beesight.input

import cats.effect.*
import com.colofabrix.scala.beesight.*
import com.colofabrix.scala.beesight.model.WorkingPaths
import java.nio.file.*
import scala.jdk.CollectionConverters.*

/**
 * File system operations for discovering input files and creating output directories.
 */
private[beesight] object FileOps {

  /**
   * Discovers all CSV and ZIP files matching the configured input path, applying the process limit if set.
   */
  def discoverCsvFiles(): IOConfig[List[Path]] =
    IOConfig
      .ask
      .flatMap { config =>
        val (baseDir, glob) = WorkingPaths.parseInputAsGlob(config.global.input)
        val matcher         = FileSystems.getDefault.getPathMatcher(s"glob:${glob.toLowerCase}")
        val inputIsFile     = Files.isRegularFile(config.global.input.toAbsolutePath.normalize)
        val skipOwnOutputs  = WorkingPaths.writesInPlace(config) && !inputIsFile

        IOConfig
          .blocking {
            Files
              .walk(baseDir)
              .iterator()
              .asScala
              .filter(Files.isRegularFile(_))
              .filter { p =>
                val rel = baseDir.relativize(p)
                matcher.matches(Paths.get(rel.toString.toLowerCase))
              }
              .filterNot(p => skipOwnOutputs && WorkingPaths.isKnownOutput(p))
              .toList
              .sorted
          }
          .map { files =>
            config
              .global
              .processLimit
              .fold(files)(limit => files.take(limit.value))
          }
      }

  /**
   * Creates the parent directory of the processed CSV
   */
  def createOutputDirectory(paths: WorkingPaths): IOConfig[Unit] =
    IOConfig
      .blocking {
        Files.createDirectories(paths.outputFile.getParent)
      }
      .map(_ => ())

}
