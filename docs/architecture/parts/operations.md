# Build, configuration and operations

Read this page before changing the build, configuration resolution, packaging or cross-cutting
rules.

## Purpose

This part covers how the program is built and packaged, where its configuration
comes from, and the cross-cutting rules for failures, caches and concurrency
that every part follows.

## Inputs

The sbt build definition and its plugins: the root CLI aggregates the formats
and detection library modules and the benchmark module, depends on the first two
for compilation and tests, and mounts `beesight-explorer/src` as an unmanaged
resource directory so the page assets travel with the application. The native
image task declares the main class, a resource pattern covering the defaults and
the chart resources, and native-image configuration files under
`META-INF/native-image` (`jni-config.json`, `proxy-config.json`,
`reflect-config.json`, `resource-config.json`, `serialization-config.json`).
Runtime inputs are the CLI options and the HOCON defaults in `reference.conf`.

## Processing

The JVM application is assembled from the three modules and run with sbt or
packaged into an executable; the optional native image build compiles the same
main class ahead of time and keeps the configuration and chart resources
reachable through the declared resource pattern. Detection and cut configuration
is resolved from CLI options as HOCON overrides on top of `reference.conf`, then
folded into one configuration value carried through an effect reader; the
configuration hash of that effective value keys the metadata cache.

Batch processing traverses inputs with a configurable worker count and an
optional file limit. Each file is processed as a self-contained unit; a failure
is caught at that boundary and written to standard error without aborting the
other files, and the process ends with success after all units are attempted. A
dry-run flag suppresses every file write. The generated report is written only
when its stage is selected. Automated tests cover the pure analysis, parsing,
metadata, wind and end-to-end paths, and the page has its own browser suite that
blocks all network access and checks the offline behaviour.

## Outputs

Either a runnable set of classes on the JVM, an optional GraalVM native
executable, or the test and browser-test reports produced by the build. At run
time the only outputs are the files described in the pipeline part, progress and
error lines on the standard streams, and optional HTTPS traffic to the weather
archive, the map tile server and, from the page, the wind archive.

## Failure modes

Configuration that cannot be parsed stops the run before any file is touched. A
single unreadable or unknown flight file is reported and skipped. A corrupt or
stale metadata file degrades to an empty cache. Network failures for wind or map
tiles degrade to missing data rather than an error. A missing resource in the
native image or JVM classpath produces an explicit failure at generation time.

## Invariants

- The build stays machine-agnostic: modules, resources and the native-image
  configuration are declared in the build files, never in environment-specific
  scripts.
- The configuration hash covers the effective detection configuration, so any
  change to thresholds or windows invalidates cached detection from the first
  run that uses it.
- Tests never reach the network; wind lookup and browser requests are disabled
  in the suites or blocked by the harness.
- No output file is written by a dry run, and no agent scratch file belongs in
  the committed tree.

## How to verify

- Run `sbt test` for the JVM suites; the page suite is `npm test` under `beesight-explorer`.
- `sbt nativeImage` builds the GraalVM executable; `sbt nativeImageMetadata` rewrites the
  native-image metadata.
