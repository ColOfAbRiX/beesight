# ADR-0002: The metadata sidecar caches detection, not outputs

- **Status:** accepted
- **Date:** 2026-12-30
- **Decision:** The per-input metadata file caches only the jump-event detection results, cut summary, wind profile and mass/planform-area settings, plus the version and configuration hash; metrics, swoop analysis and report outputs are never cached.
- **Reasoning:** [Pipeline, metadata cache and outputs](../architecture/parts/pipeline.md#processing)
- **Consequences:** Re-runs skip expensive detection while configuration is unchanged, a stale or corrupt sidecar degrades to an empty cache, and the sidecar never duplicates data already written to output files.
