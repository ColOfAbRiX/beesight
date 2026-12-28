# Beesight

**Beesight** is a command-line tool that analyses skydiving flight data recorded by
[FlySight](https://flysight.ca/), [Airlog One](https://airlog.one/) and [Dekunu](https://dekunu.tech/) devices.
It detects the key flight stages of a jump — takeoff, freefall exit, canopy deployment and landing — computes
per-point flight metrics, analyses swoop landings, and produces trimmed CSV files, per-point metrics exports,
swoop reports and an interactive HTML report that opens in any browser, fully offline.

## Features

- **Seven commands** — `jumpevents`, `analyse`, `metrics`, `swoop`, `charts`, `convert`, `cut`, arranged as a
  pipeline: the command you run automatically performs the detection it depends on, and `analyse` runs
  everything
- **Automatic stage detection** — takeoff, freefall, canopy and landing detected from the telemetry, with a
  summary of the detected points printed by `jumpevents` and `analyse`
- **Per-point flight metrics** — vertical, horizontal and total speed, course and course rate, glide ratio,
  lift and drag coefficients, dive angle and rate, turn rate, accelerations, energy, and GPS accuracy fields
- **Swoop landing analysis** — pattern entry, dive point, turn initiation, rollout start, bottom of turn,
  stop, peak vertical/total/horizontal speeds with their altitude, degrees of rotation, turn direction and
  turn duration
- **Interactive HTML report** — a single self-contained file with the flight chart, a satellite track map,
  swoop plots, a numeric data table and page-wide settings (see [The HTML Report](#the-html-report))
- **Metadata cache** — detection results are cached per file and reused only while the configuration that
  produced them is unchanged, so repeated or chained commands skip recomputation
- **Multi-format support** — FlySight, Airlog One and Dekunu data, plain or zipped, with the format detected
  from the file header and conversion to the FlySight CSV format
- **Batch processing** — a file, a directory or a glob as input, with a file limit, configurable concurrency
  and a dry-run mode that writes nothing
- **Native binary** — optional GraalVM native image build for fast startup

## Screenshots

A jump analysed with `analyse`, opened from the generated HTML file:

![Stats tab](docs/screenshots/stats.png)
*Stats — vital stats, detected flight stages and swoop summary*

![Timeline tab](docs/screenshots/timeline.png)
*Timeline — traces, detected markers and stages over elapsed time*

![Maps tab](docs/screenshots/maps.png)
*Maps — the track coloured by flight stage, with event pins*

![Swoop tab](docs/screenshots/swoop.png)
*Swoop — the eight plots and the analysis table*

![Wind tab](docs/screenshots/wind.png)
*Wind — wind correction: uniform or by altitude, with hodograph and altitude fit range*

![Aerodynamics tab](docs/screenshots/aerodynamics.png)
*Aerodynamics — drag and speed polar, operating points and coefficient model*

![Data tab](docs/screenshots/data.png)
*Data — every charted series as a table at full sample resolution*

![Settings tab](docs/screenshots/settings.png)
*Settings — points toggles, timeline lock and units of measure*

## Installation

### Prerequisites

- **JDK 21+** (plus [GraalVM](https://www.graalvm.org/) if you want the native binary)
- **sbt 2.x**

### Run from source

```bash
# Compile
sbt compile

# Show the help
sbt "run --help"

# Run the tool with the same arguments as the beesight executable
sbt "run --input /path/to/data analyse"
```

### Native binary

```bash
sbt beesight/nativeImage
```

The executable is built as `native/beesight` and the build log prints its full path
(`building …/beesight/native/beesight`). `GRAALVM_HOME` must point at a GraalVM installation with a
`native-image` tool.

## Usage

The command line is structured as `beesight <global options> <command> <command options>`: global options go
before the command, and each command accepts only its own options — an option given to a command that does
not take it is an error.

### Commands

When no subcommand is given, `jumpevents` runs.

| Command      | What it does                                                          |
|--------------|-----------------------------------------------------------------------|
| `jumpevents` | Detect the jump events and write the processed CSV (default command)  |
| `analyse`    | Run the full analysis: jump events, metrics, swoop and charts         |
| `metrics`    | Export the flight metrics of each file as CSV                         |
| `swoop`      | Produce the swoop landing analysis report                             |
| `charts`     | Generate the interactive HTML report                                  |
| `convert`    | Convert the input files to FlySight CSV format                        |
| `cut`        | Write only the processed CSV trimmed around the detected jump         |

Every command except `convert` runs the jump-events detection, reusing the cached result while the
configuration is unchanged.

### Global Options

Global options apply to every command and go before the command name.

| Option          | Short | Description                                     | Default         |
|-----------------|-------|-------------------------------------------------|-----------------|
| `--input`       | `-i`  | Input path (file or directory, glob patterns)   | `.`             |
| `--output`      | `-o`  | Output directory for the produced files         | Next to the input |
| `--limit`       | `-l`  | Maximum number of files to process              | No limit        |
| `--parallelism` |       | Number of files processed concurrently          | `1`             |
| `--dry-run`     | `-n`  | Run without writing any output file             | Off             |

### Command Options

Cut options are accepted by `jumpevents`, `analyse` and `cut` — the commands that write the processed CSV.

| Option                  | Description                                             | Default |
|-------------------------|---------------------------------------------------------|---------|
| `--keep-before-takeoff` | Number of points to keep before a detected takeoff      | `500`   |
| `--keep-after-landing`  | Number of points to keep after a detected landing       | `500`   |
| `--min-retain-points`   | Minimum fraction of points to retain (0.0-1.0); below it the file is kept uncut | `0.1` |

Detection options are accepted by `jumpevents`, `analyse`, `cut`, `metrics` and `swoop`: they override the
detection configuration (thresholds and window sizes) with a HOCON file or HOCON string, falling back to the
built-in defaults.

| Option                      | Description                                          |
|-----------------------------|------------------------------------------------------|
| `--detection-config-path`   | Path to a HOCON file overriding the detection config  |
| `--detection-config-string` | HOCON string overriding the detection config          |

`charts` and `convert` take no options.

### Examples

```bash
# Full analysis of a whole directory
beesight --input /path/to/data analyse

# Only the swoop report of a single jump
beesight --input '/path/to/Jump 1234.zip' swoop

# Convert every CSV in a directory to the FlySight format
beesight --input '/path/to/data/*.csv' convert

# Trimmed CSV with tuned cut margins
beesight --input /path/to/data cut --keep-before-takeoff 200 --min-retain-points 0.3
```

## Output Files

Without `--output`, every output is written next to its input file. The processed CSV keeps the input name,
with an `_output` suffix when that name would overwrite the input itself (`jump.CSV` becomes
`jump_output.CSV`, `jump.zip` becomes `jump.csv`); the other outputs take the processed CSV name without its
extension (`jump_output.html`, `jump_output.metrics.csv`, …). With `--output <dir>`, the outputs are written
under `<dir>/<input directory name>/`, keeping their relative layout. Files that a previous in-place run
produced are skipped when the folder is scanned again, so they are never analysed as inputs.

| Output            | File                     | Produced by                    |
|-------------------|--------------------------|--------------------------------|
| Processed CSV     | `<name>`                 | `jumpevents`, `cut`, `analyse` |
| FlySight CSV      | `<stem>.flysight.csv`    | `convert`                      |
| Metrics CSV       | `<stem>.metrics.csv`     | `metrics`, `analyse`           |
| Swoop report      | `<stem>.swoop.json`      | `swoop`, `analyse`             |
| HTML report       | `<stem>.html`            | `charts`, `analyse`            |
| Metadata file     | `<input file name>.meta` | every command except `convert` |

`<name>` is the processed CSV file name and `<stem>` the same name without its extension. A `jump_1002.zip`
input therefore produces `jump_1002.csv`, `jump_1002.metrics.csv`, `jump_1002.swoop.json` and
`jump_1002.html`, while its metadata file keeps the full input name, `jump_1002.zip.meta`. No file is written
in `--dry-run` mode.

### The Metadata File

Each metadata file caches the detection results of its input file: the jump-event points and the cut summary,
together with the hash of the configuration that produced them. A section is reused only when its
configuration is unchanged; stale or corrupt files degrade to an empty cache and are rebuilt. The metrics,
swoop and chart outputs are always recomputed from the input, so the metadata file never duplicates the
output files.

## The HTML Report

The report is one self-contained page — no network access is needed — with a tab per view:

- **Timeline** — the flight profile over elapsed time. A legend toggles each trace: altitude,
  vertical/horizontal/total speed, course and course rate, glide ratio, lift and drag coefficients, dive
  angle and rate, turn rate, horizontal and vertical acceleration and total energy. Altitude and vertical
  speed are shown on load; the remaining traces are switched on from the legend.
  Detected points — takeoff, exit, canopy, landing and the swoop points — are marked on the plot and can be
  hidden from Settings. The toolbar offers Zoom (Z) and Measure (M) mouse modes, Set Exit time (X), Set
  Ground (N) and a tooltip toggle; a stages table lists the detected stages. Zooming and panning rescales
  every y-axis to the visible window.
- **Maps** — for flights with GPS: a satellite map with the track coloured by flight stage, pins for the
  detected events and the swoop pass, fit buttons for the whole flight, the flight area and the swoop area,
  and colour-only checkboxes for the stage and swoop overlays.
- **Swoop** — a swoop statistics table plus eight plots in this order: Overhead, Front view, Side view, Dive
  Speed, Swoop Speed, Dive Angle, Turn Rate, Heading. The three path views are drawn in the landing frame,
  with distances and altitude measured from the landing point, and redraw for the selected sample window;
  every swoop plot supports Zoom (Z) and Measure (M) modes and can be expanded.
- **Wind** — wind correction for the flight: `None`, `Uniform wind` or `Wind by altitude` (one row per 1,000 ft),
  applied by one toggle and shown by a red pill on the Timeline, Swoop and Data tabs. Online winds come from the
  profile stored at processing time first and the archive only when the page carries none. The tool card plots the
  altitude profile and a velocity hodograph: pick a range by dragging or by stage, and the drift model is fitted,
  stored in the chosen mode (clamped to the nearest measured value above and below) and waits for Apply. The
  correction rebuilds every velocity-derived measure from the air vector — speeds, course, course rate, glide ratio,
  dive angle and rate, turn rate, accelerations, energy and the lift/drag coefficients — while recorded positions
  and distances stay on the ground.
- **Aerodynamics** — the glide polar of the flight in two views: the drag polar plots lift coefficient against drag
  coefficient with the fitted curve and its tangent from the origin, and the speed polar plots sink rate against
  horizontal speed with the same curve, the best-glide tangent and, with a wind correction applied, the wind tangent.
  A stage picker and an altitude band brushed on the time strip choose the window, a steady-samples filter keeps only
  the settled part of the flight, and four operating points — best glide, min sink, max speed and into wind — are
  marked on the chart and tabulated with their speeds, sink rates, glide ratios and gains.
- **Data** — the numeric twin of the chart: every charted series as columns at full sample resolution, with
  the jump and swoop rows highlighted and the units following Settings.
- **Settings** — the page-wide controls: show/hide jump points, show/hide swoop points, and the height unit
  (m/ft) and speed unit (m/s, km/h, mph) selects, honoured by every surface of the page.

## Supported Data Formats

| Format         | File types     | Description                                          |
|----------------|----------------|------------------------------------------------------|
| **FlySight**   | `.csv`, `.zip` | [FlySight GPS](https://flysight.ca/) data with velocity |
| **Airlog One** | `.csv`, `.zip` | [Airlog One](https://airlog.one/) altimeter data     |
| **Dekunu**     | `.csv`, `.zip` | [Dekunu](https://dekunu.tech/) altimeter data        |

Input discovery accepts single files, directories and glob patterns (`*.csv`, `*.zip`). The format is
detected from the header columns, and zip archives are unarchived transparently.

## License

Beesight is released under the MIT license. See [LICENSE](LICENSE) for details.

## Author

[Fabrizio Colonna](mailto:colofabrix@tin.it)

## Documentation

- [Detection Algorithm](detection_algorithm.md) — detailed description of how the flight stage detection works
