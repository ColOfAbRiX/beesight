# The offline flight report

Read this page before changing the report builder, page template, styles or JavaScript modules.

## Purpose

The report turns one analysed flight into a single HTML file the user can open
offline in any browser. It combines a chart timeline, a track map, swoop plots,
wind correction, aerodynamics, a numeric data table and page-wide settings, with
every library, style, script and data payload inlined so the file has no runtime
dependencies.

## Inputs

For the report builder: the stream of retained samples with their current flight
events, the per-point metrics computed for the whole file, the optional swoop
analysis, the optional wind profile, the device position of each sample, the
air data (jumper mass, planform area, slope half-window) and the ground
elevation. For the page itself: the inlined templates, stylesheets, vendored
libraries, JavaScript modules and data payloads.

## Processing

The builder accumulates sample times, altitudes, vertical speeds, latitudes and
longitudes and keeps the latest stage markers. It aligns the metrics to the
charted time span, then serialises payloads for the track map, swoop plots, info
tables, chart options, chart defaults, wind site, sample positions and air data.
Large payloads are gzipped and base64-encoded to keep the file compact.

The page template, fragments, stylesheet, vendored ECharts and Leaflet, logo and
every script are loaded from classpath resources. Scala fills the placeholders
and never renders markup; the script and stylesheet sources live beside their
browser checks under `beesight-explorer/src` and are mounted as resources of the
CLI build. The assembled page is written as the HTML report.

In the browser, shared modules provide the chart kit, marker labels, unit
conversion, tab switching, section layout and a lock that keeps the timeline,
map, swoop and wind windows aligned. Timeline modules draw the traces, event
marks, zoom/pan, measure tool and tooltips; the data tab mirrors every series at
full sample resolution; the map draws the stage-coloured track over satellite
tiles when online; swoop plots render the landing frame and eight plots; the
wind tab collects uniform or by-altitude winds, fits a wind model from a chosen
range and applies the correction; the aerodynamics tab plots drag and speed
polars with operating points; scoring adds distance and speed overlays. Wind
correction, where applied, recomputes all velocity-derived quantities from the
air vector while positions, distances and the map stay on ground GPS data.

## Outputs

One self-contained HTML file per charted flight, written next to the processed
CSV or in the configured output directory. It can open from local storage with
no network access; only map tiles and, when no stored profile is present, the
wind archive are fetched online when available.

## Failure modes

A flight without GPS positions omits the map fragment and the Leaflet library.
A flight without a swoop renders the empty swoop state and disables the related
view; a flight without metrics disables the polar view. A missing classpath
resource fails report generation with an explicit error. Network availability
never blocks the report: map tiles and online winds degrade to absent data.

## Invariants

- The generated page is a single offline file; every script, style, library and
  data payload it needs is inlined at generation time.
- Scala never renders markup: templates and scripts are the single source and
  are inlined as resources.
- Wind correction is display-only and stays in the page; the produced CSV and
  JSON remain ground data.
- One unit selection is shared by every readout, and chart event markers are
  positioned by their timestamp relative to the chart start, never by indexing
  the retained sample vector.
- A page generated from a fresh build must be regenerated after any page or
  asset change; no hand-edited export is committed.

## How to verify

- Run the page's browser suite: `npm test` under `beesight-explorer` — it generates the flight
  view and runs Playwright with network access blocked.
