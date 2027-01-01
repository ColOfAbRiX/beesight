# Pipeline, metadata cache and outputs

Read this page before changing pipeline stages, the metadata cache or output writers.

## Purpose

This part sequences the analysis stages for a single decoded input and decides
what to write. It keeps expensive detection results in a sidecar cache,
recomputes everything that depends only on the data and configuration, and
routes the results to the files the selected command asks for.

## Inputs

Decoded points for one input file, its resolved working paths, the selected
command with its configuration, and any metadata sidecar found next to the
input.

## Processing

The stage declaration names each stage and its prerequisites; resolving a
command expands the wanted set into an ordered plan. A run loads the metadata
sidecar first, treating a missing, unreadable or version-mismatched file as an
empty cache. It then reads the input rows.

Jump-event detection either reuses the cached events when the stored
configuration hash matches the current one, rebuilding the per-sample event view
from the stored points and indices, or runs the detector and records the new
events with the current hash. Metrics and swoop analysis run only for commands
whose resolved plan needs them and are always computed fresh. The cutter keeps
the configured number of samples before takeoff and after landing; if the kept
fraction would be smaller than the configured minimum it keeps the whole file
and says so in its summary. Wind lookup reuses a profile stored in the sidecar
or asks the archive for one.

The output writers then emit only the artefacts the resolved plan implies. The
processed CSV is written when the plan includes a stage that produces it,
metrics CSV when metrics are requested, swoop JSON when swoop is requested, the
HTML report when charts are requested, and a stage summary is printed for the
events command. The report generator receives the same stream of retained rows
alongside the metrics, swoop data, wind profile and air data. Finally the
metadata sidecar is saved with the detected events, cut summary, wind profile
and the mass and planform area in effect.

## Outputs

The processed CSV with detected phases, the FlySight CSV, the metrics CSV with
its fixed column contract, the swoop JSON report, the HTML report, a console
stage summary and the metadata sidecar. Outputs go next to the input or under
the configured output directory, following the path rules of the command line.

## Failure modes

A sidecar that is corrupt, of another version or of another configuration is
ignored and rebuilt. A swoop report exists only when analysis produced one. A
failed wind lookup yields no profile and does not fail the run. Any error raised
while processing a file is caught by the dispatcher and reported without
stopping the batch. In a dry run every writer, the report and the metadata save
are skipped.

## Invariants

- The metadata cache holds only detection results, the cut summary, the wind
  profile and the mass and planform area; it never duplicates metrics, swoop or
  report outputs.
- Cached detection is reused only while the metadata version and configuration
  hash match; metrics, swoop and the report are always recomputed.
- The cut retains whole rows with their events and reports whether it applied.
- Only outputs implied by the resolved stages are written, and nothing is written
  in a dry run.
- The sidecar is the last write of a run, so an interrupted run leaves the
  previous cache usable.

## How to verify

- Run `sbt test`; `MetadataFileStoreSpec`, `ResolvedStagesSpec` and `EndToEndSpec` cover the
  cache, the stage plan and the end-to-end path.
