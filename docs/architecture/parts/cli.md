# Command line and dispatch

Read this page before changing CLI options, command-to-stage resolution, input discovery or
dispatch.

## Purpose

The command line turns a user invocation into one concrete unit of work per input
file. It owns option parsing, command-to-stage resolution, input discovery and
path resolution, and hands each decoded file either to the stage pipeline or to
format conversion.

## Inputs

A command line of global options and one subcommand, where global options are
input path (file, directory or glob), optional output directory, file limit,
parallelism and a dry-run flag. Each subcommand accepts only its own options:
the cut margins for the commands that write the processed CSV, and detection
overrides as a HOCON file or string for the commands that run detection. Defaults
come from the built-in configuration resource; the detection and cut values can
be replaced per run, and they feed the configuration hash that invalidates the
metadata cache.

## Processing

Global options and the subcommand are parsed together into one configuration
value. The selected command fixes a set of stages; prerequisites are added and
ordered before anything is read, so a command always runs detection before the
stages that depend on it. The input path is interpreted as a single file, a
directory or a glob, expanded into a sorted list of matching CSV and ZIP files,
capped by the file limit when present.

For each input the header is inspected to choose the device format and the
matching decoder. The output path is derived from the input relation to the
input root: in place, the input name is kept and a suffix is added when that
would overwrite the input; under an explicit output directory, the input
directory name and relative layout are preserved. Before reading, all outputs
of a file share the stem of its processed CSV. When writing in place, inputs that
match artefacts the tool itself produces are excluded from discovery so re-runs
never analyse their own output.

## Outputs

For each input, either a converted FlySight CSV or a pipeline run. Progress and
per-file errors are written to standard output and standard error; the process
finishes with success once all files have been attempted.

## Failure modes

A file whose header matches no known format, or that cannot be read, produces an
error line on standard error and is skipped while the remaining files proceed. A
command line with a misplaced or unknown option is rejected by the parser. When
the configuration cannot be resolved, the command does not start. Whether an
input is a directory or a glob is decided from the filesystem and the presence
of glob characters; a path that matches nothing simply yields no inputs.

## Invariants

- Each subcommand accepts only the options it declares.
- A resolved stage plan always contains every transitive prerequisite before its
  dependants.
- The processed CSV never overwrites its own input; an in-place run adds a suffix
  instead, and a re-run excludes files it produced earlier.
- No output file is written in a dry run.
- Malformed or unknown input files cannot abort the batch.

## How to verify

- Run `sbt test`, or the CLI specs directly: `CliParsingSpec`, `CsvFileCutterSpec`, `EndToEndSpec`.
