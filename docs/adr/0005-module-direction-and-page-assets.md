# ADR-0005: One-way module dependencies and a single page-asset source

- **Status:** accepted
- **Date:** 2026-12-30
- **Decision:** The detection library depends on neither the CLI nor the page; the formats library and the CLI both build on detection's types and reader interfaces; the page's markup, styles and scripts live under `beesight-explorer/src` and reach the CLI only as unmanaged classpath resources.
- **Reasoning:** [Architecture overview](../architecture/overview.md#the-shape-of-the-code)
- **Consequences:** Detection stays a pure, re-runnable library; page UI work stays in its own package beside its browser checks, mounted into the build as resources.
