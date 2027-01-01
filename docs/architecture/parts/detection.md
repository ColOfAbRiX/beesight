# Formats, detection and analysis

Read this page before changing format adapters, detection, metrics or swoop analysis.

## Purpose

This part turns a stream of device rows into the facts about a jump that
everything else consumes: which stages happened and where, what the air did at
each sample, and what the swoop landing looked like. It lives in two library
modules with a one-way dependency on each other and no knowledge of files, the
command line or the report page.

## Inputs

A stream of points from one device — FlySight, Airlog One, Dekunu or the generic
CSV shape — in the order recorded, plus a typed configuration of thresholds,
window sizes, air data and the optional detected ground level. Device rows are
accessed through reader interfaces that expose time, altitude, speed, position
and derived quantities, so the same analyses run over every supported format.

## Processing

Format detection compares the header columns with the required columns of each
known device and picks the best match. Decoding maps the device columns onto the
shared point types, which implement the reader interfaces; conversion rewrites a
decoded point as a FlySight row.

Detection then runs in four passes of the same stateful machine. It first clips
implausible accelerations, then applies smoothing, backtracking and validation
windows to each stage handler in turn: takeoff looks for a sustained descent
within an altitude cap; freefall for a sustained vertical-speed crossing;
canopy for the deceleration after freefall; landing for stability and low speed
near the ground. Each confirmed event carries the row index, time, altitude and
speed vector of the sample that triggered it.

Per-point metrics run over windows sized by configuration. Per-sample speeds,
course, glide ratio, dive angle and rate, turn rate, accelerations and total
energy are combined with windowed slope fits and aerodynamic coefficients derived
from air density, jumper mass and planform area. Ground level is resolved from
the landing point when configuration does not fix it, and GPS accuracy fields
pass through as reported. Aerial accuracy and energy values are optional when
the source row lacks them.

Swoop analysis takes the detected landing, builds a local point series in the
landing frame and locates the pattern entry, dive point, top of turn, bottom of
turn, rollout start and stop. It then derives peak vertical, total and horizontal
speeds with their altitude, degrees of rotation, turn direction and turn
duration, discarding turn drift caused by wind at the window ends.

The shared math layer provides foldable statistics, a median, interpolation,
heading maths, a non-empty sliding window and indexed stream accumulators used by
the three analyses above.

## Outputs

The detected stages as event points and a per-sample event view, one metric
record per input sample, and an optional swoop record. Format adapters also
produce FlySight CSV rows.

## Failure modes

Missing optional fields become absent values rather than defaults. When no
landing is detected, ground elevation falls back to the configured value. An
empty stream yields empty events and metrics; a flight with no swoop yields no
swoop record. Format detection can fail to match any known header, which the
caller reports per file.

## Invariants

- Detection, metrics and swoop analysis are pure functions of the point stream
  and the configuration; they read no files, make no network calls and use no
  metadata cache.
- Events and per-sample views agree on the row index and time of each sample, so
  metrics and cuts can be aligned to the same recording.
- Every device format is read through the same interfaces; adding a format does
  not change the analyses.
- Math helpers preserve input order and do not mutate their inputs.

## How to verify

- Run `sbt test`, or the module suites directly: `sbt "beesightDetection/test"` and
  `sbt "beesightFormats/test"`.
- `JumpEventDetectorSpec`, `FlightMetricsCalculatorSpec` and `FormatDetectorSpec` cover the main
  paths.
