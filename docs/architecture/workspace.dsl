// C4 model of beesight. Excluded: tests, the JMH benchmarks module and the Playwright harness —
// see docs/architecture/README.md for the coverage table and exclusion rules.
workspace "beesight" "CLI tool analysing skydiving flight data and generating an offline HTML report" {

  model {

    user = person "Skydiver / flight analyst" "Runs beesight from the command line and opens the generated HTML report in a browser, offline"

    openMeteo = softwareSystem "Open-Meteo Historical Forecast API" "Winds aloft archive: pressure-level wind speed, direction and geopotential height for a position and UTC day" "External system"
    esri = softwareSystem "Esri ArcGIS World Imagery" "Satellite map tiles and place labels served by ArcGIS Online; unavailable when the report is opened offline" "External system"
    graalvm = softwareSystem "GraalVM native-image" "Build-time native executable builder for the optional beesight binary" "External system"

    beesight = softwareSystem "beesight" "Analyses FlySight, Airlog One and Dekunu flight data: stage detection, flight metrics, swoop analysis, trimmed CSV and an offline HTML report" {

      // -----------------------------------------------------------------------------------------------
      // Containers
      // -----------------------------------------------------------------------------------------------

      cli = container "beesight CLI" "Command-line batch processor: discovers flight files, runs the command's pipeline stages, writes the outputs and maintains the metadata cache. Ships as a JVM application and an optional GraalVM native executable" "Scala 3, cats-effect, FS2, decline, circe" {

        group "Application" {
          cliApp = component "CLI entry and dispatch" "Main.scala, FlightFileRunner.scala: parse the command line, discover inputs, dispatch each file to conversion or the stage pipeline" "Scala 3, cats-effect, decline"
          config = component "Configuration and effect context" "config/Config.scala, config/Command.scala, config/GlobalOptions.scala, config/ConfigTypes.scala, config/DataCutterConfig.scala, config/BeesightConfigCli.scala, package.scala (IOConfig), cliutils/package.scala, cliutils/ParallelTraversals.scala, reference.conf: CLI options, command selection, stage-set resolution, ReaderT effect context, parallel traversal and detection/cut configuration defaults" "Scala 3, decline, PureConfig, HOCON"
          input = component "Input discovery and CSV reading" "input/FileOps.scala, input/CsvFileReader.scala: discover CSV/ZIP files by glob, skip known outputs, apply the process limit, read headers and CSV rows" "Scala 3, FS2, fs2-data-csv"
          model = component "Paths and wind model" "model/WorkingPaths.scala, model/Wind.scala: output and metadata path resolution, wind profile and air data types" "Scala 3"
          pipeline = component "Stage pipeline" "pipeline/Stage.scala, pipeline/StagesRunner.scala, pipeline/JumpEventsStage.scala, pipeline/MetricsStage.scala, pipeline/SwoopStage.scala, pipeline/WindStage.scala: resolve command stages with prerequisites and orchestrate detection, metrics, swoop, cutting and wind per file" "Scala 3, cats-effect, FS2"
          wind = component "Wind lookup" "wind/OpenMeteoWind.scala, wind/OpenMeteoJson.scala: request pressure-level winds from the Open-Meteo archive for the first position and UTC day, pick the closest hour" "Scala 3, java.net.http, circe"
          outputs = component "Output writers" "output/StageOutputs.scala, output/CsvFileCutter.scala, output/OutputCsvWriter.scala, output/MetricsCsvWriter.scala, output/SwoopReportWriter.scala, output/SummaryOutput.scala, output/FileConverter.scala: trim rows to the jump, write the processed CSV, metrics CSV, swoop JSON and FlySight conversion, print the stage summary" "Scala 3, FS2, fs2-data-csv, circe"
          reportBuilder = component "Report builder" "output/explorer/Generator.scala, output/explorer/HtmlBuilder.scala, output/explorer/PlotOptions.scala, output/explorer/PlotSeries.scala, output/explorer/PlotStyle.scala, output/explorer/ReportState.scala, output/explorer/SwoopPlots.scala, output/explorer/InfoPayload.scala, output/explorer/MapPayload.scala, output/explorer/OptionEncoder.scala, output/explorer/PageJson.scala: build the ECharts/Leaflet options and gzipped payloads, inline the page template, scripts, styles and data" "Scala 3, circe"
        }

        group "Metadata cache" {
          metadata = component "Metadata cache" "metadata/MetadataFile.scala, metadata/MetadataFileJson.scala, metadata/MetadataFileStore.scala, metadata/ConfigHash.scala, metadata/StoredConversions.scala, metadata/StoredCutSummary.scala, metadata/StoredFlightEvents.scala, metadata/StoredPoint.scala, metadata/StoredSpeedAtAltitude.scala, metadata/StoredSwoopData.scala: load/save the .meta sidecar, validate version and configuration hash, convert detected events and cut summary to and from JSON" "Scala 3, circe"
        }

        group "Formats library (beesight-formats)" {
          formats = component "Format adapters" "beesight-formats/src/main/scala/com/colofabrix/scala/beesight/formats/FormatDetector.scala, FileFormat.scala, CsvFieldSpec.scala, derivation/package.scala, convert/FlySightConverter.scala, devices/FlysightPoint.scala, devices/AirlogPoint.scala, devices/DekunuPoint.scala, devices/GenericPoint.scala: detect the input format from the header, decode each device's rows, convert to the FlySight CSV format" "Scala 3, fs2-data-csv"
        }

        group "Detection library (beesight-detection)" {
          detectionApi = component "Detection library facade" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/Beesight.scala: library entry point composing jump-event detection, flight metrics and swoop analysis for external clients" "Scala 3, FS2"
          detectionModel = component "Detection domain model" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/model/EventPoint.scala, EventType.scala, FlightEvents.scala, FlightMetric.scala, FlightPhase.scala, GeoVector.scala, IndexedPoint.scala, SpeedAtAltitude.scala, SwoopData.scala, TurnDirection.scala: the event, metric and swoop types shared by detection and outputs" "Scala 3"
          detectionConfig = component "Detection configuration" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/config/BeesightConfig.scala, JumpEventsConfig.scala, MetricsConfig.scala, SwoopConfig.scala, config/package.scala: typed thresholds and windows, refined unit types, the top-level detection configuration" "Scala 3, PureConfig, iron"
          pointReaders = component "Point reader typeclasses" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/readers/PointReader.scala, GpsReader.scala, FlysightReader.scala: typeclass accessors that expose time, altitude, speed and GPS fields on any device point" "Scala 3"
          jumpEvents = component "Jump-event detection" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/jumpevents/JumpEventsDetector.scala, SpeedClipper.scala, StagesHandler.scala, handlers/TakeoffHandler.scala, handlers/FreefallHandler.scala, handlers/CanopyHandler.scala, handlers/LandingHandler.scala, handlers/EventHandler.scala, model/DetectorState.scala, model/JumpEventsConfigActions.scala: stateful detection of takeoff, freefall exit, canopy and landing" "Scala 3, FS2"
          metrics = component "Flight metrics" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/metrics/FlightMetricsCalculator.scala, MetricsConstants.scala, computations/PerPointMetrics.scala, computations/WindowedMetrics.scala, computations/Aerodynamics.scala, computations/GpsMetrics.scala, computations/MetricsGround.scala: per-point speeds, course, glide ratio, lift and drag, dive, turn rate, acceleration, energy and accuracy" "Scala 3, FS2"
          swoop = component "Swoop analysis" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/swoop/SwoopAnalyser.scala, computations/SwoopPatternEntry.scala, computations/SwoopDivePoint.scala, computations/SwoopTopOfTurn.scala, computations/SwoopBottomOfTurn.scala, computations/SwoopRolloutStart.scala, computations/SwoopStop.scala, computations/SwoopGround.scala, computations/SwoopMetrics.scala, model/PointSeries.scala: detect the swoop landmarks and compute peak speeds, rotation and turn duration" "Scala 3, FS2"
          math = component "Math and windowing" "beesight-detection/src/main/scala/com/colofabrix/scala/beesight/detection/math/FoldableOps.scala, Heading.scala, Interpolation.scala, Median.scala, StatsAlgorithms.scala, StatsOps.scala, collections/NonEmptyWindow.scala, utils/IndexedStateUtils.scala, utils/StreamAccumulators.scala, utils/package.scala: foldable statistics, median, interpolation, heading, sliding windows and indexed stream accumulators" "Scala 3, FS2"
        }

        // ---------------------------------------------------------------------------------------------
        // Application wiring
        // ---------------------------------------------------------------------------------------------

        cliApp -> config "parses options and reads the selected command"
        cliApp -> input "discovers matching input files"
        cliApp -> formats "detects the input format and decodes device rows"
        cliApp -> pointReaders "uses point readers for typed access to device fields"
        cliApp -> model "builds the working paths of each input"
        cliApp -> pipeline "runs the stage pipeline for each input"
        cliApp -> outputs "converts inputs to the FlySight CSV format"

        config -> detectionConfig "holds the detection and cut configuration selected on the command line"
        config -> pipeline "checks the resolved stage set"

        input -> config "uses the effect context and process limit"
        input -> model "parses the input glob and skips known outputs"

        model -> config "reads the global input and output options"

        pipeline -> config "reads the selected command and its configuration"
        pipeline -> metadata "loads and saves the metadata cache"
        pipeline -> detectionConfig "reads thresholds and windows"
        pipeline -> detectionModel "passes FlightEvents, FlightMetric and SwoopData between stages"
        pipeline -> pointReaders "accesses device point fields"
        pipeline -> jumpEvents "runs jump-event detection"
        pipeline -> metrics "computes per-point flight metrics"
        pipeline -> swoop "runs swoop analysis"
        pipeline -> wind "looks up winds aloft"
        pipeline -> outputs "hands retained rows and stage results to the output writers"
        pipeline -> input "reads input CSV rows"
        pipeline -> model "resolves output paths and passes wind profiles"

        wind -> model "returns a wind profile keyed by pressure level"

        metadata -> config "hashes the configuration and reads the effect context"
        metadata -> model "stores the wind profile and resolves the metadata path"
        metadata -> pipeline "converts the detection stage's results"
        metadata -> outputs "uses the cut result type"
        metadata -> detectionModel "converts stored events and swoop data to and from detection types"
        metadata -> detectionConfig "converts stored altitude, angle and speed units"

        outputs -> config "reads the selected stages, cut margins and dry-run flag"
        outputs -> detectionModel "formats FlightMetric, FlightEvents and SwoopData for CSV and JSON"
        outputs -> pipeline "checks the resolved stages"
        outputs -> model "resolves output paths and reads the wind profile"
        outputs -> reportBuilder "streams retained rows into the report builder"
        outputs -> metadata "uses stored conversions for the swoop report JSON"
        outputs -> formats "converts device points to FlySight CSV rows"
        outputs -> input "reads input rows for conversion"
        outputs -> pointReaders "accesses device point fields"

        reportBuilder -> config "reads stage selection, air data mass and planform area, ground and slope settings"
        reportBuilder -> detectionModel "builds chart series from FlightMetric, FlightEvents and SwoopData"
        reportBuilder -> model "uses the wind profile and air data"
        reportBuilder -> pipeline "checks the Charts stage"
        reportBuilder -> pointReaders "reads time, altitude, speed and position from device points"

        formats -> detectionModel "builds device points on the detection model types"
        formats -> pointReaders "implements the reader typeclasses for each device point"

        detectionApi -> detectionConfig "is created from the detection configuration"
        detectionApi -> jumpEvents "detects flight events"
        detectionApi -> metrics "computes per-point flight metrics"
        detectionApi -> swoop "runs swoop analysis"
        detectionApi -> detectionModel "emits EnrichedPoint values"
        detectionApi -> pointReaders "reads point fields"

        detectionModel -> detectionConfig "uses the refined angle, altitude and speed unit types"
        detectionModel -> pointReaders "exposes point-derived values"
        detectionModel -> math "uses heading and foldable math"

        pointReaders -> detectionModel "builds GeoVector values"

        jumpEvents -> detectionConfig "reads jump-event thresholds and windows"
        jumpEvents -> detectionModel "emits EventPoint and FlightEvents values"
        jumpEvents -> pointReaders "reads point fields"
        jumpEvents -> math "uses sliding windows, statistics and stream accumulators"

        metrics -> detectionConfig "reads metrics thresholds and air data"
        metrics -> detectionModel "emits FlightMetric values"
        metrics -> pointReaders "reads point fields"
        metrics -> math "uses heading, statistics and windowed accumulators"

        swoop -> detectionConfig "reads swoop thresholds and windows"
        swoop -> detectionModel "emits SwoopData and EventPoint values"
        swoop -> pointReaders "reads point fields"
        swoop -> math "uses heading and point series statistics"

        math -> detectionModel "reads GeoVector headings"

        // ---------------------------------------------------------------------------------------------
        // Container-level edges (stores, generated report, externals)
        // ---------------------------------------------------------------------------------------------

        cli -> openMeteo "queries pressure-level winds for the first GPS fix and UTC day" "HTTPS, Open-Meteo API"
        cli -> graalvm "is built into a native executable by" "GraalVM native-image"
        wind -> openMeteo "fetches pressure-level wind speed, direction and geopotential height" "HTTPS, java.net.http, circe"
      }

      // -----------------------------------------------------------------------------------------------
      // Generated flight report page (runs in the user's browser, offline)
      // -----------------------------------------------------------------------------------------------

      reportPage = container "Flight report page" "Self-contained offline HTML page: Timeline, Maps, Swoop, Wind, Aerodynamics, Data and Settings tabs; vanilla JS modules with inlined ECharts and Leaflet and inlined data payloads" "Vanilla JavaScript, ECharts, Leaflet, HTML, CSS" {
        reportCore = component "Shared page core" "beesight-explorer/src/chart/js/core/chart-kit.js, labels.js, report-tabs.js, units.js, js/layout/sections.js, timeline-lock.js: shared chart kit, marker labels, unit conversion, tab switching, section layout and timeline lock" "Vanilla JavaScript"
        reportAssets = component "Templates, styles and vendor libraries" "beesight-explorer/src/chart/templates/flight-view.html, map.html, no-map.html, swoop-plots.html, swoop-table.html, swoop-empty.html, styles/core/base.css, card.css, layout.css, pills.css, styles/data/data.css, styles/map/map.css, styles/polar/polar.css, styles/scoring/scoring.css, styles/stats/settings.css, stats.css, styles/swoop/swoop.css, styles/timeline/chart.css, timeline.css, styles/wind/range-picker.css, wind.css, vendor/echarts.min.js, vendor/leaflet.js, vendor/leaflet.css, assets/logo.svg: page template fragments, stylesheets, vendored chart and map libraries, logo" "HTML, CSS, JavaScript"
        reportTimeline = component "Timeline and measure tools" "beesight-explorer/src/chart/js/timeline/chart-init.js, measure.js, tooltips.js: timeline traces, zoom and brush modes, stage markers, measure tool and tooltips" "Vanilla JavaScript, ECharts"
        reportData = component "Numeric data table" "beesight-explorer/src/chart/js/data/data-table.js, info.js: full-resolution series table, units-aware columns and the summary/info tables" "Vanilla JavaScript"
        reportMap = component "Track map" "beesight-explorer/src/chart/js/map/map-init.js: Leaflet satellite map, stage-coloured track, event pins, fit buttons and map overlays" "Vanilla JavaScript, Leaflet"
        reportSwoop = component "Swoop plots" "beesight-explorer/src/chart/js/swoop/swoop-plots.js: eight swoop plots, path views in the landing frame, zoom and measure modes" "Vanilla JavaScript, ECharts"
        reportWind = component "Wind correction" "beesight-explorer/src/chart/js/wind/wind.js, wind-math.js, wind-fit.js, wind-chip.js, range-picker.js, altitude-strip.js: uniform/by-altitude wind inputs, hodograph and altitude fit, online archive fetch, air-vector correction of every velocity-derived measure" "Vanilla JavaScript, ECharts, fetch"
        reportPolar = component "Aerodynamics and polar" "beesight-explorer/src/chart/js/polar/polar.js, polar-fit.js: drag and speed polar, calibration, operating points, stage and altitude-band windowing" "Vanilla JavaScript, ECharts"
        reportScoring = component "Scoring overlay" "beesight-explorer/src/chart/js/scoring/scoring.js: distance and speed scoring overlays and scores" "Vanilla JavaScript"

        reportCore -> reportAssets "runs in the page template with the inlined stylesheets, logo and vendored libraries"
        reportCore -> reportTimeline "switches to the Timeline tab and shares the chart window"
        reportCore -> reportData "switches to the Data tab"
        reportCore -> reportMap "switches to the Maps tab"
        reportCore -> reportSwoop "switches to the Swoop tab"
        reportCore -> reportWind "switches to the Wind tab"
        reportCore -> reportPolar "switches to the Aerodynamics tab"
        reportCore -> reportScoring "switches to the scoring overlay"

        reportTimeline -> reportCore "reads shared units, labels, chart values and the timeline lock"
        reportTimeline -> reportAssets "draws the timeline with the inlined ECharts library"
        reportTimeline -> reportSwoop "syncs the swoop brush mode"
        reportTimeline -> reportScoring "paints the scoring overlay on the chart"

        reportData -> reportCore "reads shared units and chart helpers"
        reportMap -> reportCore "reads shared labels, sections and window helpers"
        reportMap -> reportAssets "draws the map with the inlined Leaflet library"
        reportSwoop -> reportCore "reads shared units, chart helpers and measure tools"
        reportWind -> reportCore "reads shared units and the timeline lock"
        reportWind -> reportTimeline "applies the fitted air-vector correction to the timeline charts"
        reportWind -> reportSwoop "re-renders the swoop plots with corrected air data"
        reportWind -> reportData "refreshes the data table with corrected values"
        reportWind -> openMeteo "fetches the wind profile from the archive when the page carries none" "HTTPS, fetch"
        reportPolar -> reportCore "reads shared units, chart values and the range picker"
        reportPolar -> reportWind "reads the active wind correction"
        reportPolar -> reportTimeline "highlights the selected samples on the timeline"
        reportScoring -> reportCore "reads shared units, positions and chart values"
        reportMap -> esri "requests satellite imagery and place-label tiles when online" "HTTPS, Leaflet tile layer"
      }

      // -----------------------------------------------------------------------------------------------
      // Data stores
      // -----------------------------------------------------------------------------------------------

      flightData = container "Flight data files" "Input CSV or ZIP logs recorded by FlySight, Airlog One and Dekunu devices, discovered by file, directory or glob" "Filesystem (CSV, ZIP)" {
        tags "Database"
      }
      metadataStore = container "Metadata files" "<input file name>.meta sidecar per input: beesight version, configuration hash, detected events, cut summary, wind profile, jumper mass and planform area" "JSON over filesystem" {
        tags "Database"
      }
      outputsStore = container "Output files" "Processed CSV with detected phases, FlySight CSV, metrics CSV and swoop JSON, written next to the input or under --output/<input directory name>/" "Filesystem (CSV, JSON)" {
        tags "Database"
      }

      cli -> flightData "reads input CSV and ZIP flight logs" "filesystem, fs2-data-csv"
      cli -> metadataStore "loads and saves the per-file metadata cache" "JSON, filesystem"
      cli -> outputsStore "writes processed CSV, FlySight CSV, metrics CSV and swoop JSON" "filesystem"
      cli -> reportPage "writes the self-contained HTML report it generates" "inlined JS, CSS, data"
      input -> flightData "reads input CSV and ZIP files" "fs2-data-csv, filesystem"
      metadata -> metadataStore "reads and writes the .meta sidecar" "JSON, filesystem"
      outputs -> outputsStore "writes processed CSV, FlySight CSV, metrics CSV and swoop JSON" "filesystem, fs2-data-csv, circe"
      reportBuilder -> reportPage "inlines the page template, scripts, styles and gzipped payloads" "classpath resources, JSON, gzip+base64"

      reportPage -> esri "requests satellite and label tiles when online" "HTTPS, Leaflet tile layer"
      reportPage -> openMeteo "fetches winds when the page carries no stored profile" "HTTPS, fetch"
    }

    // -------------------------------------------------------------------------------------------------
    // System context relationships
    // -------------------------------------------------------------------------------------------------

    user -> cli "runs commands with input paths and options" "CLI"
    user -> reportPage "opens the generated HTML report offline in a browser" "browser, local file"

    // -------------------------------------------------------------------------------------------------
    // Deployment
    // -------------------------------------------------------------------------------------------------

    local = deploymentEnvironment "Local user machine" {
      deploymentNode "User workstation" "Machine where the user runs beesight and keeps the flight files" "Linux, macOS or Windows; JDK or native executable" {
        containerInstance cli "beesight CLI (JVM application or GraalVM native executable)" "Scala 3, JDK or native image"
        containerInstance flightData "Flight data files" "Local filesystem"
        containerInstance metadataStore "Metadata files" "Local filesystem"
        containerInstance outputsStore "Output files" "Local filesystem"
      }
      deploymentNode "Browser" "Opens the generated HTML report from disk with no network" "Modern browser, offline file" {
        containerInstance reportPage "Flight report page" "Inlined JS, CSS and data; ECharts, Leaflet"
      }
    }
  }

  // ---------------------------------------------------------------------------------------------------
  // Views
  // ---------------------------------------------------------------------------------------------------

  views {

    systemContext beesight {
      include *
      autolayout lr
      title "beesight — system context"
    }

    container beesight {
      include *
      autolayout lr
      title "beesight — containers"
    }

    component cli {
      include *
      autolayout lr
      title "beesight CLI — components"
    }

    component reportPage {
      include *
      autolayout lr
      title "Flight report page — components"
    }

    // One dynamic view per runtime flow.
    dynamic cli flowAnalyse {
      title "beesight analyse — full flight analysis"
      cliApp -> config "parses global options and the analyse command"
      cliApp -> input "discovers CSV/ZIP inputs"
      cliApp -> formats "detects the input format and decodes device points"
      cliApp -> model "builds the working paths"
      cliApp -> pipeline "runs the stage pipeline"
      pipeline -> metadata "loads the cached detection results"
      pipeline -> input "reads input CSV rows"
      pipeline -> jumpEvents "detects takeoff, freefall, canopy and landing"
      pipeline -> metrics "computes per-point flight metrics"
      pipeline -> swoop "analyses the swoop landing"
      pipeline -> wind "looks up winds aloft"
      wind -> openMeteo "queries the archive for the first GPS fix and UTC day"
      pipeline -> outputs "trims the rows and writes the outputs"
      outputs -> reportBuilder "streams retained rows into the report builder"
      reportBuilder -> reportPage "inlines page assets and gzipped payloads into the report"
      outputs -> detectionModel "formats metrics and swoop data"
      outputs -> outputsStore "writes processed CSV, metrics CSV and swoop JSON"
      metadata -> metadataStore "saves events, cut summary and wind into the .meta sidecar"
      config -> detectionConfig "supplies the thresholds and windows"
    }

    dynamic cli flowEvents {
      title "beesight jumpevents — detection and trimmed CSV"
      cliApp -> config "parses options and the jumpevents command"
      cliApp -> input "discovers CSV/ZIP inputs"
      cliApp -> formats "detects format and decodes device points"
      cliApp -> pipeline "runs the stage pipeline"
      pipeline -> metadata "loads the cached detection when the configuration hash matches"
      pipeline -> input "reads input CSV rows"
      pipeline -> jumpEvents "detects takeoff, freefall, canopy and landing"
      pipeline -> outputs "cuts the rows and prints the stage summary"
      outputs -> outputsStore "writes the processed CSV"
      metadata -> metadataStore "saves the detected events and cut summary"
    }

    dynamic cli flowCut {
      title "beesight cut — trimmed CSV only"
      cliApp -> input "discovers CSV/ZIP inputs"
      cliApp -> pipeline "runs the stage pipeline"
      pipeline -> metadata "loads the cached detection when the configuration hash matches"
      pipeline -> input "reads input CSV rows"
      pipeline -> jumpEvents "detects takeoff, freefall, canopy and landing when the cache is stale"
      pipeline -> outputs "cuts the rows to the jump"
      outputs -> outputsStore "writes the processed CSV"
      metadata -> metadataStore "saves the detected events and cut summary"
    }

    dynamic cli flowMetrics {
      title "beesight metrics — per-point metrics CSV"
      cliApp -> input "discovers CSV/ZIP inputs"
      cliApp -> pipeline "runs the stage pipeline"
      pipeline -> metadata "loads the cached detection when the configuration hash matches"
      pipeline -> input "reads input CSV rows"
      pipeline -> jumpEvents "detects the stages when the cache is stale"
      pipeline -> metrics "computes per-point flight metrics"
      pipeline -> outputs "routes the metrics to the CSV writer"
      outputs -> outputsStore "writes the metrics CSV"
      metadata -> metadataStore "saves the detected events and cut summary"
    }

    dynamic cli flowSwoop {
      title "beesight swoop — swoop report"
      cliApp -> input "discovers CSV/ZIP inputs"
      cliApp -> pipeline "runs the stage pipeline"
      pipeline -> metadata "loads the cached detection when the configuration hash matches"
      pipeline -> input "reads input CSV rows"
      pipeline -> jumpEvents "detects the stages when the cache is stale"
      pipeline -> swoop "analyses the swoop landing"
      pipeline -> outputs "routes the swoop data to the JSON writer"
      outputs -> outputsStore "writes the swoop JSON"
      metadata -> metadataStore "saves the detected events and cut summary"
    }

    dynamic cli flowCharts {
      title "beesight charts — HTML report"
      cliApp -> input "discovers CSV/ZIP inputs"
      cliApp -> pipeline "runs the stage pipeline"
      pipeline -> metadata "loads the cached detection when the configuration hash matches"
      pipeline -> input "reads input CSV rows"
      pipeline -> jumpEvents "detects the stages when the cache is stale"
      pipeline -> metrics "computes the metrics shown in the report"
      pipeline -> swoop "analyses the swoop shown in the report"
      pipeline -> outputs "hands rows and results to the output writers"
      outputs -> reportBuilder "streams retained rows into the report builder"
      reportBuilder -> reportPage "inlines page assets and gzipped payloads into the report"
      metadata -> metadataStore "saves the detected events and cut summary"
    }

    dynamic cli flowConvert {
      title "beesight convert — FlySight CSV"
      cliApp -> input "discovers CSV/ZIP inputs"
      cliApp -> formats "detects the input format and decodes device points"
      cliApp -> outputs "converts the rows to the FlySight CSV format"
      outputs -> formats "converts device points to FlySight rows"
      outputs -> input "reads the input rows"
      outputs -> outputsStore "writes the FlySight CSV"
    }

    dynamic reportPage openReport {
      title "Open the offline report — page modules"
      reportCore -> reportTimeline "builds the timeline tab chart"
      reportTimeline -> reportCore "reads shared units and the timeline lock"
      reportMap -> reportCore "builds the track map"
      reportMap -> esri "loads satellite tiles when online"
      reportWind -> openMeteo "fetches winds when the page carries none"
      reportWind -> reportTimeline "applies the air-vector correction"
      reportPolar -> reportWind "reads the active wind correction"
      reportData -> reportCore "renders the units-aware data table"
    }

    deployment * local {
      include *
      autolayout lr
      title "beesight — deployment (local user machine)"
    }

    styles {
      element "Element" {
        background #ffffff
        color #000000
      }
      element "Person" {
        shape Person
        background #08427b
        color #ffffff
      }
      element "Software System" {
        background #1168bd
        color #ffffff
      }
      element "Container" {
        background #438dd5
        color #ffffff
      }
      element "Component" {
        background #85bbf0
        color #000000
      }
      element "Database" {
        shape Cylinder
        background #438dd5
        color #ffffff
      }
      relationship "Relationship" {
        color #707070
      }
    }
  }
}
