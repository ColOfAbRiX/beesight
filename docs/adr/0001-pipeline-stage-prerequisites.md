# ADR-0001: Pipeline stages resolve prerequisites automatically

- **Status:** accepted
- **Date:** 2026-12-30
- **Decision:** Each command declares the stages it wants; the stage model adds every transitive prerequisite and orders execution canonically before any work starts.
- **Reasoning:** [Pipeline, metadata cache and outputs](../architecture/parts/pipeline.md) and [Command line and dispatch](../architecture/parts/cli.md)
- **Consequences:** Commands need not repeat prerequisite ordering, and a new stage only declares what it depends on; the resolved plan is what writers and reporting check against.
