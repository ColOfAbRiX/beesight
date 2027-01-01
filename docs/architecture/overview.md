# beesight — architecture overview

## What the product does

Beesight turns raw skydiving flight logs recorded by FlySight, Airlog One and
Dekunu devices into an analysed jump. A single command can detect the flight
stages — takeoff, freefall exit, canopy deployment and landing — compute
per-point flight metrics, identify the landmarks of a swoop landing, trim the
log to the jump, fetch the winds aloft, and assemble an interactive report that
opens as one self-contained HTML file without a network connection.

The user runs the tool from a terminal over a single file, a directory or a
glob of CSV and ZIP inputs. Each command declares the smallest set of pipeline
stages it needs, so a detection that was already computed for the same
configuration is reused while outputs that depend only on the recorded data are
recomputed. Every output lands next to its input unless an explicit output
directory is given, and a dry run writes nothing.

## The shape of the code

The repository builds one deployable program from three Scala 3 modules and one
frontend asset tree:

- the root CLI owns the command line, input discovery, the stage pipeline, the
  output writers, the wind lookup and the report assembler — see
  [parts/cli.md](parts/cli.md), [parts/pipeline.md](parts/pipeline.md) and
  [parts/report.md](parts/report.md);
- the detection library owns stage detection, per-point metrics, swoop analysis
  and the shared math — see [parts/detection.md](parts/detection.md);
- the formats library owns device-format detection, decoding and conversion to
  the FlySight CSV format;
- `beesight-explorer/src` supplies the page template, styles, vanilla JavaScript
  modules and vendored chart/map libraries that are inlined into every report.
  Scala fills placeholders and data payloads but never renders HTML; see
  [parts/report.md](parts/report.md);
- [parts/wind.md](parts/wind.md) covers the winds-aloft lookup and
  [parts/operations.md](parts/operations.md) covers configuration, failure
  handling, caching, concurrency and packaging.

The dependencies run one way: formats and the CLI both use detection's types and
reader interfaces; detection knows nothing of the CLI, files or the page.

Before changing a part, read its page first: it lists what a change must preserve
and how to verify it.

## Data flow

### A run from the command line

A command line is parsed into global options plus exactly one subcommand. The
subcommand fixes a set of pipeline stages, and any prerequisite stage it needs is
added automatically in canonical order. Input discovery expands the input into
files, skipping artefacts produced by an earlier in-place run and applying the
optional file limit. For each file the header determines the device format; the
decoded points are then either converted to the FlySight CSV format or passed to
the stage pipeline.

### Detection and the metadata cache

Points are read as a stream and fed through jump-event detection, which clips
speed spikes, smooths and validates windows and reports takeoff, freefall,
canopy and landing as event points with their row index and time. The detected
events and a summary of the cut are stored in a metadata sidecar beside the
input, together with a hash of the configuration that produced them. A later run
whose configuration hash still matches reuses the stored events and rebuilds the
per-point view from them without re-running the detector; a missing, stale or
corrupt sidecar is treated as an empty cache and rebuilt. Metrics and swoop
analyses are never cached — they are recomputed from the input on every run.

### The stage pipeline and outputs

The pipeline runs the stages the command resolved, reusing cached detection when
valid. The cut retains the rows around the jump according to the configured
margins unless the retained fraction falls below the configured minimum, in
which case the whole file is kept. Output writers emit only what the resolved
stages ask for and only when the run is not a dry run: processed CSV with
detected phases, metrics CSV under its fixed column contract, swoop JSON, the
FlySight conversion, the console stage summary and the HTML report. A per-file
failure is reported to standard error and does not stop the remaining files.

### Wind lookup

When the metadata sidecar already holds a wind profile, it is reused. Otherwise
the first GPS fix of the track and its UTC day are used to ask the Open-Meteo
historical archive for pressure-level winds from the surface up to about 5.8 km;
the hour closest to the jump is chosen and the levels are ordered from the
lowest up. Any network, timeout or parsing failure yields no wind silently, and
the pipeline continues without it. The profile is stored in the metadata sidecar
and carried into the generated report.

### The offline report

The report builder accumulates the retained samples, aligns the metrics computed
for the whole file to the charted time window and serialises map, swoop, chart
option, wind-site and position payloads. The template, fragments, stylesheet,
vendored ECharts and Leaflet and the page scripts are loaded from classpath
resources and inlined with gzipped, base64-encoded data into one HTML file. In
the browser the page exposes Timeline, Maps, Swoop, Wind, Aerodynamics, Data and
Settings tabs. Wind correction is display-only: it rebuilds every
velocity-derived measure from the air vector while recorded positions and
distances stay on the ground data. The page shows satellite map tiles only when
online; everything else works from the inlined file.

### Format conversion

Conversion reads the decoded device rows, maps them onto the FlySight CSV shape
and writes the converted file. It uses neither the metadata cache nor the stage
pipeline.

## Cross-cutting behaviour

Configuration resolution is centralised: global options and the selected
subcommand are parsed once into a single configuration value that is carried
through the effect stack as a reader context, so every stage sees the same
effective settings. Detection and cut defaults come from `reference.conf` and
can be overridden for a run with a HOCON file or string; only the commands that
run detection or write the processed CSV accept those overrides, and an option
given to a command that does not take it is rejected.

Caching is per input file and keyed by the metadata version and the
configuration hash. Concurrency and batch size are explicit options: inputs are
processed with a bounded traversal and the default worker count is one. Dry-run
suppresses every file write, including the metadata save. The product is
packaged as a JVM application by default and as an optional GraalVM native
executable; native-image configuration resources are declared so the classpath
page assets and defaults remain reachable in the native binary.

## What must remain true

- The metadata file caches only detection results, the cut summary, the wind
  profile and the mass/planform-area settings; it never duplicates data already
  written to the output files.
- Metrics, swoop analysis and the report are recomputed from the input and the
  current configuration on every run; a stale cache never changes their values.
- A command produces only the outputs its resolved stages request, and a dry run
  produces none.
- The generated report is a single self-contained file that works with no
  network; the only network reads are optional map tiles and, when the page
  carries no stored profile, the wind archive.
- The layers stay one-way: device formats and the CLI build on detection and its
  reader interfaces, while detection depends on neither the CLI nor the page.
- Unit settings are one shared page state honoured by every report surface, and
  chart markers are placed by timestamp relative to the chart start, never by
  indexing the retained vector.
