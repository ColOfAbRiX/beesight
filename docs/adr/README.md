# Architecture decisions

Thin status records of decisions that must outlive a page or be shared across
agents. Each record states the decision and links the architecture page that owns
the reasoning; policy detail belongs there, not here.

## Format

`NNNN-<kebab-title>.md` containing status, date, decision, reasoning link and
consequences. When a record and its linked page disagree, correct the page first.

## When to write one

Write an ADR when a decision is made, reversed or superseded and the reasoning
is architectural. Small local choices belong in the narrative page only.

## Index

- [ADR-0001](0001-pipeline-stage-prerequisites.md) — Pipeline stages resolve prerequisites automatically
- [ADR-0002](0002-metadata-caches-detection-only.md) — The metadata sidecar caches detection, not outputs
- [ADR-0003](0003-self-contained-offline-html-report.md) — The HTML report is one self-contained offline file
- [ADR-0004](0004-client-side-wind-correction.md) — Wind is fetched once and corrected client-side
- [ADR-0005](0005-module-direction-and-page-assets.md) — One-way module dependencies and a single page-asset source
- [ADR-0006](0006-optional-graalvm-native-image.md) — GraalVM native image is an optional packaging target
