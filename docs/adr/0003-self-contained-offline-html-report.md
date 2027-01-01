# ADR-0003: The HTML report is one self-contained offline file

- **Status:** accepted
- **Date:** 2026-12-30
- **Decision:** Each report is a single HTML file with the template, styles, scripts, vendored ECharts and Leaflet, and the gzipped data payloads inlined at generation time.
- **Reasoning:** [The offline flight report](../architecture/parts/report.md)
- **Consequences:** The report opens with no network; page sources live in `beesight-explorer/src` as the single source of truth and are inlined as classpath resources, while Scala never renders markup.
